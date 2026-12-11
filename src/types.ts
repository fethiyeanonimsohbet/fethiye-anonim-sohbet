export type FethiyeDistrict = 
  | 'Ölüdeniz'
  | 'Çalış Plajı'
  | 'Fethiye Merkez'
  | 'Hisarönü'
  | 'Kayaköy'
  | 'Göcek'
  | 'Ovacık'
  | 'Saklıkent'
  | 'Üzümlü'
  | 'Karaçulha'
  | 'Çamköy';

export const FETHIYE_DISTRICTS: FethiyeDistrict[] = [
  'Ölüdeniz',
  'Çalış Plajı',
  'Fethiye Merkez',
  'Hisarönü',
  'Kayaköy',
  'Göcek',
  'Ovacık',
  'Saklıkent',
  'Üzümlü',
  'Karaçulha',
  'Çamköy',
];

export const AVATAR_COLORS = [
  { name: 'Turkuaz Ölüdeniz', bg: 'bg-teal-500', text: 'text-white', hex: '#0d9488' },
  { name: 'Babadağ Mavisi', bg: 'bg-sky-600', text: 'text-white', hex: '#0284c7' },
  { name: 'Kelebek Moru', bg: 'bg-purple-600', text: 'text-white', hex: '#9333ea' },
  { name: 'Likya Yeşili', bg: 'bg-emerald-600', text: 'text-white', hex: '#059669' },
  { name: 'Çalış Günbatımı', bg: 'bg-amber-500', text: 'text-white', hex: '#f59e0b' },
  { name: 'Kızıltepe Mercan', bg: 'bg-rose-500', text: 'text-white', hex: '#f43f5e' },
  { name: 'Gece İskele', bg: 'bg-indigo-600', text: 'text-white', hex: '#4f46e5' },
  { name: 'Kayaköy Grisi', bg: 'bg-slate-600', text: 'text-white', hex: '#475569' },
];

export const AVATAR_ICONS = [
  'Waves',
  'Palmtree',
  'Compass',
  'Wind',
  'Sun',
  'Mountain',
  'Anchor',
  'Fish',
  'Sparkles',
  'Shield',
  'Flame',
  'Ghost',
];

export interface UserProfile {
  uid: string;
  username: string; // e.g. "fethiyeli48"
  displayName: string; // Anonim pseudonym e.g. "Babadağ Rüzgarı"
  email?: string; // Firebase Authentication email
  fethiyeDistrict?: FethiyeDistrict;
  avatarColor: string;
  avatarIcon: string;
  photoUrl?: string; // Custom profile photo URL or base64 data URL
  bio: string;
  isGhostMode: boolean; // hide online status
  isBanned?: boolean;
  createdAt: string;
  lastSeen?: string;
  isOnline?: boolean;
  followersCount?: number;
  showInDiscover?: boolean;
  ageConfirmedAt?: string;
}

export interface Follow {
  id: string; // `${followerUid}_${targetUid}`
  followerUid: string;
  targetUid: string;
  createdAt: string;
}

export interface UserStats {
  userId: string;
  followersCount: number;
  showFollowersCount: boolean;
  updatedAt: string;
}

export interface BlockedUserMetaItem {
  isAnonymous: boolean;
  displayLabel: string;
  avatarColor: string;
  avatarIcon: string;
  chatId: string;
  blockedAt: string;
}

export const CURRENT_TERMS_VERSION = '2026-11-29-v1';

export const ISO_TIMESTAMP_REGEX =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/;

export interface UserPrivate {
  uid: string;
  email: string;
  blockedUserIds: string[];
  blockedUserMeta?: Record<string, BlockedUserMetaItem>;
  hiddenChatIds?: string[];
  lastReadTimes?: Record<string, string>; // chatId -> last read ISO timestamp
  showReadReceipts?: boolean;
  isFrozen?: boolean;
  frozenAt?: string;
  frozenPrevShowInDiscover?: boolean;
  frozenPrevGhostMode?: boolean;
  reactivatedAt?: string;
  deletionInProgress?: boolean;
  deletionStartedAt?: string;
  deletionReason?: AccountDeletionReason;
  deletionDetails?: string;
  deletionFeedbackSaved?: boolean;
  anonymousAlias?: string;
  anonymousAvatarColor?: string;
  anonymousAvatarIcon?: string;
  termsAcceptedVersion?: string;
  termsAcceptedAt?: string;
  updatedAt: string;
}

export const hasAcceptedCurrentTerms = (priv?: Partial<UserPrivate> | null): boolean => {
  if (!priv) return false;
  return (
    priv.termsAcceptedVersion === CURRENT_TERMS_VERSION &&
    typeof priv.termsAcceptedAt === 'string' &&
    priv.termsAcceptedAt.length >= 20 &&
    priv.termsAcceptedAt.length <= 40 &&
    ISO_TIMESTAMP_REGEX.test(priv.termsAcceptedAt)
  );
};

export interface ChatParticipantAnonIdentity {
  alias: string;
  avatarColor: string;
  avatarIcon: string;
  createdAt: string;
}

export type ProfileRevealRequestStatus = 'pending' | 'accepted' | 'rejected';

export interface ProfileRevealRequest {
  requesterUid: string;
  targetUid: string;
  status: ProfileRevealRequestStatus;
  createdAt: string;
  respondedAt?: string;
}

export interface Chat {
  id: string;
  participantIds: string[];
  participantUsernames?: string[];
  starterUserId: string; // User who initiated the chat
  hasRecipientReplied: boolean; // Crucial: unlocks photo sharing only after recipient replies!
  lastMessage: string;
  lastMessageTime: string;
  lastSenderId: string;
  lastMessageId?: string;
  createdAt: string;
  status: 'active' | 'closed' | 'blocked';
  blockedByUserIds?: string[];
  isAnonymousChat?: boolean;
  anonIdentityMode?: 'per_chat_v2' | 'starter_only';
  participantAnonIdentities?: Record<string, ChatParticipantAnonIdentity>;
  profileRevealedBy?: Record<string, boolean>;
  profileRevealAt?: Record<string, string>;
  profileRequests?: Record<string, ProfileRevealRequest>;
  starterAnonAlias?: string;
  starterAnonAvatarColor?: string;
  starterAnonAvatarIcon?: string;
  // Joined virtual field
  partnerProfile?: UserProfile;
  unreadCount?: number;
}

export type MessageType = 'text' | 'photo' | 'audio' | 'system';

export type PhotoViewMode = 'keep' | 'once';

export type PhotoSourceType = 'camera' | 'gallery';

export type OncePhotoState = 'unopened' | 'viewed';

export const MESSAGE_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export const EXTRA_REACTION_EMOJIS = [
  '🔥',
  '👏',
  '🎉',
  '😍',
  '🥰',
  '🤔',
  '🥳',
  '🤯',
  '🤩',
  '💯',
  '👌',
  '🤝',
  '😭',
  '😡',
  '💔',
  '✨',
  '🙈',
  '🫡',
] as const;

export const ALL_MESSAGE_REACTION_EMOJIS = [
  ...MESSAGE_REACTION_EMOJIS,
  ...EXTRA_REACTION_EMOJIS,
] as const;

export type MessageReactionEmoji = (typeof ALL_MESSAGE_REACTION_EMOJIS)[number];

export interface MessageReactionEntry {
  emoji: MessageReactionEmoji;
  updatedAt: string;
}

export interface MessageReplyRef {
  messageId: string;
  senderId: string;
  type: MessageType;
  previewText: string;
  photoMode?: PhotoViewMode;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  type: MessageType;
  content: string; // text, audio data URL, or keep-mode photo data URL (empty for once-mode photos)
  audioDuration?: number; // seconds
  photoMode?: PhotoViewMode;
  photoSource?: PhotoSourceType;
  onceState?: OncePhotoState;
  openedAt?: string;
  openedBy?: string;
  createdAt: string;
  status?: 'sent' | 'delivered' | 'read';
  readAt?: string;
  hiddenForSender?: boolean;
  hiddenForSenderAt?: string;
  reactions?: Record<string, MessageReactionEntry>;
  replyTo?: MessageReplyRef;
}

export interface OncePhotoPayload {
  messageId: string;
  chatId: string;
  senderId: string;
  imageData: string;
  createdAt: string;
}

export interface MatchQueueEntry {
  userId: string;
  username: string;
  district: string;
  createdAt: string;
}

export type ReportReason =
  | 'Taciz / Rahatsız Edici Davranış'
  | 'Uygunsuz / Müstehcen Fotoğraf'
  | 'Spam / Reklam / Dolandırıcılık'
  | 'Tehdit / Nefret Söylemi'
  | 'Kişisel Bilgi İhlali'
  | 'Diğer';

export const REPORT_REASONS: ReportReason[] = [
  'Taciz / Rahatsız Edici Davranış',
  'Uygunsuz / Müstehcen Fotoğraf',
  'Spam / Reklam / Dolandırıcılık',
  'Tehdit / Nefret Söylemi',
  'Kişisel Bilgi İhlali',
  'Diğer',
];

export interface ReportItem {
  id: string;
  reporterId: string;
  reportedUserId: string;
  reportedUsername: string;
  chatId: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
  status: 'pending' | 'reviewed' | 'dismissed' | 'action_taken';
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  authorId: string;
  createdAt: string;
}

export interface AnnouncementRead {
  announcementId: string;
  userId: string;
  readAt: string;
}

export type NotificationType = 'admin_notice';

export interface NotificationItem {
  id: string;
  recipientUid: string;
  senderUid: string;
  title: string;
  body: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
  isDismissed?: boolean;
  dismissedAt?: string;
}

export const ACCOUNT_DELETION_REASONS = [
  'Artık kullanmıyorum',
  'İstediğim deneyimi bulamadım',
  'Gizlilik endişelerim var',
  'Teknik sorunlar yaşıyorum',
  'Başka bir hesap kullanacağım',
  'Diğer',
] as const;

export type AccountDeletionReason = (typeof ACCOUNT_DELETION_REASONS)[number];

export type BanAppealStatus = 'pending' | 'accepted' | 'rejected';

export const MIN_BAN_APPEAL_REASON_LENGTH = 10;
export const MAX_BAN_APPEAL_REASON_LENGTH = 1000;
export const MAX_ADMIN_APPEAL_NOTE_LENGTH = 500;

export interface BanAppealItem {
  id: string;
  userId: string;
  username: string;
  reason: string;
  status: BanAppealStatus;
  createdAt: string;
  updatedAt: string;
  adminNote?: string;
  decidedBy?: string;
  decidedAt?: string;
}

/**
 * Yasaklı Kullanıcı Adları Listesi ve Doğrulama
 * admin, administrator, yönetici, moderator, moderatör, mod, staff, support, system, owner
 */
export const FORBIDDEN_USERNAMES = [
  'admin',
  'administrator',
  'yönetici',
  'yonetici',
  'moderator',
  'moderatör',
  'mod',
  'staff',
  'support',
  'system',
  'owner',
] as const;

export const isForbiddenUsername = (rawUsername: string): { forbidden: boolean; reason?: string } => {
  if (!rawUsername) return { forbidden: false };

  let normalized = rawUsername
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR');

  // Türkçe karakter eşleştirmesi
  normalized = normalized
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');

  // Benzer harf/rakam taklitleri (leetspeak: 0->o, 1/!/|->i, @/4->a, 3->e, 5/$->s)
  const leetNormalized = normalized
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[@4]/g, 'a')
    .replace(/3/g, 'e')
    .replace(/[$5]/g, 's');

  const stripped = normalized.replace(/[^a-z0-9]/g, '');
  const leetStripped = leetNormalized.replace(/[^a-z0-9]/g, '');

  const forbiddenBases = [
    'admin',
    'administrator',
    'yonetici',
    'moderator',
    'mod',
    'staff',
    'support',
    'system',
    'owner',
  ];

  // Tam eşleşme kontrolü (aradaki alt çizgi, tire veya boşluklar kaldırıldığında)
  for (const base of forbiddenBases) {
    if (stripped === base || leetStripped === base) {
      return {
        forbidden: true,
        reason: `"${rawUsername}" sistem ve yönetim için ayrılmış bir kullanıcı adıdır. Lütfen başka bir ad seçin.`,
      };
    }
  }

  // Belirteçli (token) eşleşme: mod_1, admin_fethiye, official_support vb.
  for (const base of forbiddenBases) {
    if (base === 'mod') {
      const modRegex = /(^|_|-)(mod)(_|-|$|[0-9]+)/;
      if (modRegex.test(normalized) || modRegex.test(leetNormalized)) {
        return {
          forbidden: true,
          reason: `"${rawUsername}" yönetici unvanı içerdiği için seçilemez.`,
        };
      }
    } else {
      const wordRegex = new RegExp(`(^|_|-)(${base})(_|-|$|[0-9]+)`);
      if (wordRegex.test(normalized) || wordRegex.test(leetNormalized) || stripped.includes(base) || leetStripped.includes(base)) {
        return {
          forbidden: true,
          reason: `"${rawUsername}" sistem veya yetkili unvanı içerdiği için kullanılamaz.`,
        };
      }
    }
  }

  // Anonim sohbet takma ad öneki rezervasyonu ("fethiyeanon" veya rakam taklitleri)
  if (stripped.startsWith('fethiyeanon') || leetStripped.startsWith('fethiyeanon')) {
    return {
      forbidden: true,
      reason: '"fethiyeanon" öneki anonim sohbet takma adları için ayrılmıştır. Lütfen başka bir kullanıcı adı seçin.',
    };
  }

  return { forbidden: false };
};

/**
 * Kullanıcının Çevrimiçi Durumunu Hesaplar
 * - Hayalet modu açıksa her zaman Çevrimdışı (false)
 * - Son 2.5 dakika (150 saniye) içinde aktif sinyal (lastSeen) gönderilmişse Çevrimiçi (true)
 * - Aksi halde Çevrimdışı (false)
 */
export const isUserOnline = (user?: Partial<UserProfile> | null): boolean => {
  if (!user) return false;
  if (user.isGhostMode) return false; // Hayalet Modu: Diğer kullanıcılara asla çevrimiçi gösterilmez

  if (!user.lastSeen) {
    return Boolean(user.isOnline);
  }

  try {
    const lastSeenTime = new Date(user.lastSeen).getTime();
    if (isNaN(lastSeenTime) || lastSeenTime <= 0) return false;
    const diff = Date.now() - lastSeenTime;
    // 150 saniye (2.5 dakika) eşiği
    return diff >= 0 && diff < 150000;
  } catch {
    return false;
  }
};
