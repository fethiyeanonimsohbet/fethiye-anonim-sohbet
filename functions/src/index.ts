import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import * as logger from 'firebase-functions/logger';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

const FIRESTORE_DATABASE_ID =
  'ai-studio-fethiyeanonimsoh-b699e453-71ab-4577-a5df-cfd40f014b89';
const ADMIN_UID = 'v21ZV26ofah06zKqFlyaJPcwCo63';
const ADMIN_DISPLAY_USERNAME = 'YÖNETİCİ';
const MESSAGE_CHANNEL_ID = 'fethiye_new_messages';
const ANON_ALIAS_REGEX = /^fethiyeanon[0-9]{4,8}$/;

const adminApp = getApps().length > 0 ? getApps()[0] : initializeApp();
const db = getFirestore(adminApp, FIRESTORE_DATABASE_ID);
const messaging = getMessaging(adminApp);

interface ChatAnonIdentity {
  alias?: string;
}

interface ChatRecord {
  participantIds?: string[];
  participantUsernames?: string[];
  starterUserId?: string;
  status?: string;
  blockedByUserIds?: string[];
  isAnonymousChat?: boolean;
  revealState?: string;
  profileRevealedBy?: Record<string, boolean>;
  participantAnonIdentities?: Record<string, ChatAnonIdentity>;
  starterAnonAlias?: string;
}

interface MessageRecord {
  chatId?: string;
  senderId?: string;
  type?: string;
  content?: string;
  photoMode?: string;
  createdAt?: string;
  status?: string;
  readAt?: string;
}

interface UserPrivateRecord {
  deletionInProgress?: boolean;
  isFrozen?: boolean;
  blockedUserIds?: string[];
  hiddenChatIds?: string[];
  lastReadTimes?: Record<string, string>;
}

interface FcmTokenRecord {
  token?: string;
  platform?: string;
}

function isValidAnonymousAlias(value?: string | null): boolean {
  return Boolean(value && ANON_ALIAS_REGEX.test(value));
}

function isUserAnonymousToViewer(
  chat: ChatRecord,
  targetUid: string,
  viewerUid: string
): boolean {
  if (!targetUid || !viewerUid) return false;
  if (targetUid === viewerUid) return false;
  if (targetUid === ADMIN_UID || viewerUid === ADMIN_UID) return false;
  if (chat.isAnonymousChat !== true) return false;
  if (!chat.starterUserId || targetUid !== chat.starterUserId) return false;
  if (chat.profileRevealedBy?.[targetUid] === true) return false;
  if (chat.revealState === 'revealed') return false;
  return true;
}

function formatSafeNotificationPreview(msg: MessageRecord): string {
  const rawType = (msg.type || '').toLowerCase();
  const rawContent = typeof msg.content === 'string' ? msg.content : '';

  if (rawType === 'photo') {
    return msg.photoMode === 'once' ? '🔒 Tek seferlik fotoğraf' : '📷 Fotoğraf';
  }

  if (
    rawType === 'audio' ||
    rawType === 'voice' ||
    rawContent.startsWith('data:audio/')
  ) {
    return '🎤 Sesli mesaj';
  }

  const trimmed = rawContent.trim();
  if (!trimmed || trimmed.startsWith('data:')) {
    return 'Yeni bir mesajınız var';
  }

  return trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed;
}

async function resolveSenderNotificationTitle(
  chat: ChatRecord,
  senderId: string,
  recipientUid: string
): Promise<string> {
  if (senderId === ADMIN_UID) {
    return `@${ADMIN_DISPLAY_USERNAME}`;
  }

  if (isUserAnonymousToViewer(chat, senderId, recipientUid)) {
    const mapAlias = chat.participantAnonIdentities?.[senderId]?.alias;
    if (mapAlias && isValidAnonymousAlias(mapAlias)) {
      return `@${mapAlias}`;
    }

    if (
      senderId === chat.starterUserId &&
      chat.starterAnonAlias &&
      isValidAnonymousAlias(chat.starterAnonAlias)
    ) {
      return `@${chat.starterAnonAlias}`;
    }

    if (Array.isArray(chat.participantIds) && Array.isArray(chat.participantUsernames)) {
      const idx = chat.participantIds.indexOf(senderId);
      const listAlias = idx >= 0 ? chat.participantUsernames[idx] : undefined;
      if (listAlias && isValidAnonymousAlias(listAlias)) {
        return `@${listAlias}`;
      }
    }

    return '@fethiyeanon';
  }

  if (
    chat.isAnonymousChat !== true &&
    Array.isArray(chat.participantIds) &&
    Array.isArray(chat.participantUsernames)
  ) {
    const idx = chat.participantIds.indexOf(senderId);
    const rawFromChat = idx >= 0 ? chat.participantUsernames[idx] : undefined;
    if (
      typeof rawFromChat === 'string' &&
      rawFromChat.length > 0 &&
      !rawFromChat.includes('@') &&
      !isValidAnonymousAlias(rawFromChat)
    ) {
      return `@${rawFromChat.replace(/^@+/, '').trim()}`;
    }
  }

  try {
    const senderSnap = await db.collection('users').doc(senderId).get();
    if (senderSnap.exists) {
      const username = senderSnap.data()?.username;
      if (typeof username === 'string') {
        const clean = username.replace(/^@+/, '').trim();
        if (clean && !clean.includes('@')) {
          return `@${clean}`;
        }
      }
    }
  } catch (err) {
    logger.warn('Gönderen kullanıcı adı okunamadı, anonim başlık kullanılıyor', {
      senderId,
      err,
    });
  }

  return 'Anonim Mesaj';
}

export const sendChatMessagePushNotification = onDocumentCreated(
  {
    document: 'chats/{chatId}/messages/{messageId}',
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const { chatId, messageId } = event.params;
    const message = snap.data() as MessageRecord;
    const senderId = typeof message.senderId === 'string' ? message.senderId.trim() : '';

    if (!senderId) return;
    if (message.status === 'read' || Boolean(message.readAt)) return;

    const chatSnap = await db.collection('chats').doc(chatId).get();
    if (!chatSnap.exists) return;

    const chat = chatSnap.data() as ChatRecord;
    if (chat.status === 'closed') return;
    if (Array.isArray(chat.blockedByUserIds) && chat.blockedByUserIds.length > 0) {
      return;
    }

    const participantIds = Array.isArray(chat.participantIds)
      ? chat.participantIds
      : [];
    if (participantIds.length !== 2 || !participantIds.includes(senderId)) {
      return;
    }

    const recipientUid = participantIds.find((id) => id !== senderId);
    if (!recipientUid) return;

    const [recipientPrivSnap, recipientUserSnap, tokensSnap] = await Promise.all([
      db.collection('user_private').doc(recipientUid).get(),
      db.collection('users').doc(recipientUid).get(),
      db.collection('user_private').doc(recipientUid).collection('fcmTokens').get(),
    ]);

    if (tokensSnap.empty) return;

    if (recipientUserSnap.exists && recipientUserSnap.data()?.isBanned === true) {
      return;
    }

    if (recipientPrivSnap.exists) {
      const priv = recipientPrivSnap.data() as UserPrivateRecord;
      if (priv.deletionInProgress === true || priv.isFrozen === true) {
        return;
      }
      if (Array.isArray(priv.blockedUserIds) && priv.blockedUserIds.includes(senderId)) {
        return;
      }
      if (Array.isArray(priv.hiddenChatIds) && priv.hiddenChatIds.includes(chatId)) {
        return;
      }
      const lastRead = priv.lastReadTimes?.[chatId];
      if (lastRead && message.createdAt && message.createdAt <= lastRead) {
        return;
      }
    }

    const tokenDocRefs = new Map<string, FirebaseFirestore.DocumentReference>();
    for (const docSnap of tokensSnap.docs) {
      const data = docSnap.data() as FcmTokenRecord;
      const token = typeof data.token === 'string' ? data.token.trim() : '';
      if (token.length >= 20) {
        tokenDocRefs.set(token, docSnap.ref);
      }
    }

    const targetTokens = Array.from(tokenDocRefs.keys());
    if (targetTokens.length === 0) return;

    const [title, body] = await Promise.all([
      resolveSenderNotificationTitle(chat, senderId, recipientUid),
      Promise.resolve(formatSafeNotificationPreview(message)),
    ]);

    const response = await messaging.sendEachForMulticast({
      tokens: targetTokens,
      notification: {
        title,
        body,
      },
      data: {
        chatId,
        messageId,
        type: 'chat_message',
      },
      android: {
        priority: 'high',
        collapseKey: chatId,
        notification: {
          channelId: MESSAGE_CHANNEL_ID,
          tag: chatId,
          sound: 'default',
        },
      },
    });

    if (response.failureCount > 0) {
      const cleanupBatch = db.batch();
      let hasDeletes = false;

      response.responses.forEach((sendResult, index) => {
        if (sendResult.success) return;
        const errorCode = sendResult.error?.code;
        if (
          errorCode === 'messaging/registration-token-not-registered' ||
          errorCode === 'messaging/invalid-registration-token'
        ) {
          const invalidToken = targetTokens[index];
          const ref = invalidToken ? tokenDocRefs.get(invalidToken) : undefined;
          if (ref) {
            cleanupBatch.delete(ref);
            hasDeletes = true;
          }
        } else {
          logger.warn('FCM push gönderimi kısmi hata aldı', {
            chatId,
            recipientUid,
            errorCode,
            message: sendResult.error?.message,
          });
        }
      });

      if (hasDeletes) {
        await cleanupBatch.commit();
      }
    }
  }
);
