import { doc, runTransaction, setDoc } from 'firebase/firestore';
import { ADMIN_UID, auth, db } from '../firebase';
import {
  AVATAR_COLORS,
  AVATAR_ICONS,
  Chat,
  ChatParticipantAnonIdentity,
  UserPrivate,
} from '../types';

export const ANON_ALIAS_PREFIX = 'fethiyeanon';
export const ANON_ALIAS_REGEX = /^fethiyeanon[0-9]{4,8}$/;
const MAX_ALIAS_CLAIM_ATTEMPTS = 8;
const MAX_PERMISSION_COLLISION_RETRIES = 4;

class NonRetryableAliasError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableAliasError';
  }
}

function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) {
    throw new Error('Geçersiz rastgele sayı aralığı.');
  }

  const cryptoApi =
    typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error(
      'Bu cihazda veya tarayıcıda güvenli rastgele sayı üretimi (Web Crypto API) desteklenmiyor.'
    );
  }

  // Rejection sampling ile modulo sapmasını sıfırla
  const range = 0x100000000; // 2^32
  const limit = range - (range % maxExclusive);
  const buffer = new Uint32Array(1);

  while (true) {
    cryptoApi.getRandomValues(buffer);
    const value = buffer[0];
    if (value < limit) {
      return value % maxExclusive;
    }
  }
}

export function generateCandidateAnonymousAlias(): string {
  const num = randomInt(100000000); // 00000000 - 99999999 (100M slots)
  return `${ANON_ALIAS_PREFIX}${num.toString().padStart(8, '0')}`;
}

export function pickRandomAnonymousAvatar(): {
  anonymousAvatarColor: string;
  anonymousAvatarIcon: string;
} {
  const color = AVATAR_COLORS[randomInt(AVATAR_COLORS.length)]?.name || 'Turkuaz Ölüdeniz';
  const icon = AVATAR_ICONS[randomInt(AVATAR_ICONS.length)] || 'Ghost';
  return {
    anonymousAvatarColor: color,
    anonymousAvatarIcon: icon,
  };
}

export function isValidAnonymousAlias(value?: string | null): value is string {
  return Boolean(value && ANON_ALIAS_REGEX.test(value));
}

export interface ClaimAnonymousAliasResult {
  anonymousAlias: string;
  anonymousAvatarColor: string;
  anonymousAvatarIcon: string;
  createdNew: boolean;
}

/**
 * Kullanıcıya bir kez benzersiz bir `fethiyeanonXXXXXXXX` takma adı ve bağımsız anonim avatar atar.
 * Başka kullanıcılara ait `/anonymous_aliases/{alias}` belgelerini okumadan, Firestore `runTransaction`
 * ve sunucu tarafı `allow create` (`!exists(...)`) / `allow update: if false` kuralları ile atomik
 * olarak benzersizlik sağlar. Halihazırda atanmış bir takma ad varsa asla üzerine yazmaz.
 */
export async function claimUniqueAnonymousAlias(
  uid: string,
  options?: {
    seedPrivateData?: Partial<UserPrivate>;
  }
): Promise<ClaimAnonymousAliasResult> {
  if (!uid) {
    throw new Error('Anonim takma ad oluşturmak için geçerli kullanıcı kimliği gerekli.');
  }

  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Anonim takma ad yalnızca oturum sahibi kullanıcı için oluşturulabilir.');
  }

  const privRef = doc(db, 'user_private', uid);
  let permissionCollisionRetries = 0;

  for (let attempt = 0; attempt < MAX_ALIAS_CLAIM_ATTEMPTS; attempt++) {
    const candidateAlias = generateCandidateAnonymousAlias();
    const { anonymousAvatarColor, anonymousAvatarIcon } = pickRandomAnonymousAvatar();
    const aliasRef = doc(db, 'anonymous_aliases', candidateAlias);
    let privReadCompleted = false;

    try {
      const result = await runTransaction(db, async (tx) => {
        privReadCompleted = false;
        const privSnap = await tx.get(privRef);
        privReadCompleted = true;
        const nowIso = new Date().toISOString();

        if (privSnap.exists()) {
          const existingPriv = privSnap.data() as Partial<UserPrivate>;
          if (existingPriv.deletionInProgress === true) {
            throw new NonRetryableAliasError(
              'Hesap silme işlemi devam ederken anonim kimlik oluşturulamaz.'
            );
          }
          if (isValidAnonymousAlias(existingPriv.anonymousAlias)) {
            return {
              anonymousAlias: existingPriv.anonymousAlias,
              anonymousAvatarColor: existingPriv.anonymousAvatarColor || 'Turkuaz Ölüdeniz',
              anonymousAvatarIcon: existingPriv.anonymousAvatarIcon || 'Ghost',
              createdNew: false,
            };
          }
        }

        tx.set(aliasRef, {
          alias: candidateAlias,
          uid,
          createdAt: nowIso,
        });

        if (privSnap.exists()) {
          tx.update(privRef, {
            anonymousAlias: candidateAlias,
            anonymousAvatarColor,
            anonymousAvatarIcon,
            updatedAt: nowIso,
          });
        } else {
          const seed = options?.seedPrivateData;
          tx.set(privRef, {
            uid,
            email: seed?.email || '',
            blockedUserIds: Array.isArray(seed?.blockedUserIds) ? seed.blockedUserIds : [],
            hiddenChatIds: Array.isArray(seed?.hiddenChatIds) ? seed.hiddenChatIds : [],
            ...(seed?.lastReadTimes ? { lastReadTimes: seed.lastReadTimes } : {}),
            showReadReceipts: seed?.showReadReceipts ?? true,
            anonymousAlias: candidateAlias,
            anonymousAvatarColor,
            anonymousAvatarIcon,
            ...(seed?.termsAcceptedVersion
              ? { termsAcceptedVersion: seed.termsAcceptedVersion }
              : {}),
            ...(seed?.termsAcceptedAt
              ? { termsAcceptedAt: seed.termsAcceptedAt }
              : {}),
            updatedAt: nowIso,
          });
        }

        return {
          anonymousAlias: candidateAlias,
          anonymousAvatarColor,
          anonymousAvatarIcon,
          createdNew: true,
        };
      });

      return result;
    } catch (err: unknown) {
      if (err instanceof NonRetryableAliasError) {
        throw err;
      }

      const code = (err as { code?: string })?.code || '';

      if (code === 'permission-denied') {
        if (!privReadCompleted) {
          throw err;
        }
        if (permissionCollisionRetries < MAX_PERMISSION_COLLISION_RETRIES) {
          permissionCollisionRetries += 1;
          continue;
        }
        throw new Error(
          'Anonim takma ad güvenlik kuralları nedeniyle atanamadı. Lütfen tekrar deneyin.'
        );
      }

      if (code === 'aborted' || code === 'failed-precondition') {
        continue;
      }

      throw err;
    }
  }

  throw new Error('Benzersiz anonim takma ad üretilemedi. Lütfen tekrar deneyin.');
}

export function createChatAnonIdentityCandidate(createdAt?: string): ChatParticipantAnonIdentity {
  const { anonymousAvatarColor, anonymousAvatarIcon } = pickRandomAnonymousAvatar();
  return {
    alias: generateCandidateAnonymousAlias(),
    avatarColor: anonymousAvatarColor,
    avatarIcon: anonymousAvatarIcon,
    createdAt: createdAt || new Date().toISOString(),
  };
}

export function createPendingPairAnonIdentities(): {
  starterIdentity: ChatParticipantAnonIdentity;
  partnerIdentity: ChatParticipantAnonIdentity;
} {
  const nowIso = new Date().toISOString();
  const starterIdentity = createChatAnonIdentityCandidate(nowIso);
  let partnerIdentity = createChatAnonIdentityCandidate(nowIso);
  while (partnerIdentity.alias === starterIdentity.alias) {
    partnerIdentity = createChatAnonIdentityCandidate(nowIso);
  }
  return { starterIdentity, partnerIdentity };
}

export interface CreatePerChatAnonymousChatParams {
  chatId: string;
  starterUid: string;
  partnerUid: string;
  lastMessage: string;
  lastMessageTime: string;
  lastMessageId: string;
  createdAt: string;
  preferredStarterIdentity?: ChatParticipantAnonIdentity;
  preferredPartnerIdentity?: ChatParticipantAnonIdentity;
}

/**
 * Yeni bir sohbet oluşturulurken her iki katılımcı için o sohbete özel,
 * benzersiz ve sabit `fethiyeanonXXXXXXXX` kimliklerini doğrudan sohbet belgesi içinde oluşturur.
 */
export async function createPerChatAnonymousChat(
  params: CreatePerChatAnonymousChatParams
): Promise<Chat> {
  const {
    chatId,
    starterUid,
    partnerUid,
    lastMessage,
    lastMessageTime,
    lastMessageId,
    createdAt,
    preferredStarterIdentity,
    preferredPartnerIdentity,
  } = params;

  if (!auth.currentUser || auth.currentUser.uid !== starterUid) {
    throw new Error('Sohbet yalnızca oturum sahibi kullanıcı tarafından başlatılabilir.');
  }

  if (!chatId || !starterUid || !partnerUid || starterUid === partnerUid) {
    throw new Error('Geçersiz sohbet katılımcı bilgileri.');
  }

  const usePreferred =
    preferredStarterIdentity &&
    preferredPartnerIdentity &&
    isValidAnonymousAlias(preferredStarterIdentity.alias) &&
    isValidAnonymousAlias(preferredPartnerIdentity.alias) &&
    preferredStarterIdentity.alias !== preferredPartnerIdentity.alias;

  const generated = createPendingPairAnonIdentities();
  const starterIdentity: ChatParticipantAnonIdentity = usePreferred
    ? { ...preferredStarterIdentity!, createdAt }
    : { ...generated.starterIdentity, createdAt };
  const partnerIdentity: ChatParticipantAnonIdentity = usePreferred
    ? { ...preferredPartnerIdentity!, createdAt }
    : { ...generated.partnerIdentity, createdAt };

  const chatData: Chat = {
    id: chatId,
    participantIds: [starterUid, partnerUid],
    participantUsernames: [starterIdentity.alias, partnerIdentity.alias],
    starterUserId: starterUid,
    hasRecipientReplied: false,
    lastMessage,
    lastMessageTime,
    lastSenderId: starterUid,
    lastMessageId,
    createdAt,
    status: 'active',
    isAnonymousChat: true,
    anonIdentityMode: 'per_chat_v2',
    participantAnonIdentities: {
      [starterUid]: starterIdentity,
      [partnerUid]: partnerIdentity,
    },
    starterAnonAlias: starterIdentity.alias,
    starterAnonAvatarColor: starterIdentity.avatarColor,
    starterAnonAvatarIcon: starterIdentity.avatarIcon,
  };

  await setDoc(doc(db, 'chats', chatId), chatData);
  return chatData;
}

/**
 * Bir sohbette `targetUid` kullanıcısının `viewerUid` tarafından anonim görülüp
 * görülmeyeceğini belirler (Tek Taraflı Anonimlik).
 * - Kişi kendisini ve yönetici (`ADMIN_UID`) sohbetlerini asla anonim görmez.
 * - `isAnonymousChat !== true` olan eski sohbetler mevcut davranışını korur.
 * - Anonim sohbetlerde yalnızca sohbeti başlatan kişi (`starterUserId`) anonimdir;
 *   karşı tarafın (`targetUid !== starterUserId`) gerçek profili başlangıçtan itibaren görünür.
 * - `profileRevealedBy[targetUid] === true` veya `revealState === 'revealed'` ise
 *   sohbeti başlatan kişi bu sohbette gerçek profilini kalıcı olarak açmıştır -> `false`.
 */
export function isUserAnonymousToViewer(
  chat?: Partial<Chat> | null,
  targetUid?: string | null,
  viewerUid?: string | null
): boolean {
  if (!chat || !targetUid || !viewerUid) return false;
  if (targetUid === viewerUid) return false;
  if (targetUid === ADMIN_UID || viewerUid === ADMIN_UID) return false;
  if (chat.isAnonymousChat !== true) return false;
  if (!chat.starterUserId || targetUid !== chat.starterUserId) return false;

  if (chat.profileRevealedBy?.[targetUid] === true) {
    return false;
  }
  if ((chat as { revealState?: string }).revealState === 'revealed') {
    return false;
  }

  return true;
}

/**
 * Sohbette viewerUid'nin karşı tarafı (partner) anonim olarak görüp görmediğini döner.
 */
export function isPartnerAnonymousToViewer(
  chat?: Partial<Chat> | null,
  viewerUid?: string | null
): boolean {
  if (!chat || !viewerUid) return false;
  const partnerId = chat.participantIds?.find((id) => id !== viewerUid);
  if (!partnerId) return false;
  return isUserAnonymousToViewer(chat, partnerId, viewerUid);
}

/**
 * Geriye dönük uyumluluk alias'ı.
 */
export function isStarterAnonymousToViewer(
  chat?: Partial<Chat> | null,
  viewerUid?: string | null
): boolean {
  return isPartnerAnonymousToViewer(chat, viewerUid);
}

/**
 * Belirli bir katılımcının bu sohbete özel anonim kimlik bilgisini (alias + avatar) döner.
 */
export function getParticipantChatAnonIdentity(
  chat?: Partial<Chat> | null,
  participantUid?: string | null
): ChatParticipantAnonIdentity | null {
  if (!chat || !participantUid) return null;
  const fromMap = chat.participantAnonIdentities?.[participantUid];
  if (fromMap && isValidAnonymousAlias(fromMap.alias)) {
    return fromMap;
  }
  if (
    participantUid === chat.starterUserId &&
    isValidAnonymousAlias(chat.starterAnonAlias)
  ) {
    return {
      alias: chat.starterAnonAlias,
      avatarColor: chat.starterAnonAvatarColor || 'Turkuaz Ölüdeniz',
      avatarIcon: chat.starterAnonAvatarIcon || 'Ghost',
      createdAt: chat.createdAt || '',
    };
  }
  if (
    participantUid === chat.starterUserId &&
    Array.isArray(chat.participantIds) &&
    Array.isArray(chat.participantUsernames)
  ) {
    const idx = chat.participantIds.indexOf(participantUid);
    const fallbackAlias = idx >= 0 ? chat.participantUsernames[idx] : undefined;
    if (isValidAnonymousAlias(fallbackAlias)) {
      return {
        alias: fallbackAlias,
        avatarColor: chat.starterAnonAvatarColor || 'Turkuaz Ölüdeniz',
        avatarIcon: chat.starterAnonAvatarIcon || 'Ghost',
        createdAt: chat.createdAt || '',
      };
    }
  }
  return null;
}

/**
 * Sohbetin rol bazlı profil görünürlüğü özelliklerini (Gerçek Profilimi Aç / Profilini Görmek İstiyorum)
 * destekleyip desteklemediğini belirler.
 */
export function supportsMutualProfileVisibility(
  chat?: Partial<Chat> | null,
  viewerUid?: string | null,
  partnerUid?: string | null
): boolean {
  if (!viewerUid || !partnerUid) return false;
  if (viewerUid === ADMIN_UID || partnerUid === ADMIN_UID) return false;
  if (!chat) return true; // Yeni başlatılacak sohbet (pending)
  return chat.isAnonymousChat === true && Boolean(chat.starterUserId);
}
