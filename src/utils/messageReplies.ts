import { Message, MessageReplyRef, MessageType, PhotoViewMode } from '../types';

export const SWIPE_REPLY_LOCK_DISTANCE_PX = 12;
export const SWIPE_REPLY_TRIGGER_THRESHOLD_PX = 46;
export const SWIPE_REPLY_MAX_OFFSET_PX = 68;
export const MAX_REPLY_PREVIEW_LENGTH = 120;

const VALID_MESSAGE_TYPES: readonly MessageType[] = ['text', 'photo', 'audio', 'system'];
const VALID_PHOTO_MODES: readonly PhotoViewMode[] = ['keep', 'once'];

export const getReplyPreviewText = (msg: Pick<Message, 'type' | 'content' | 'photoMode'>): string => {
  const rawType = (msg.type as string) || 'text';
  const rawContent = typeof msg.content === 'string' ? msg.content : '';

  if (rawType === 'photo') {
    return msg.photoMode === 'once' ? '🔒 Tek seferlik fotoğraf' : '📷 Fotoğraf';
  }

  if (rawType === 'audio' || rawType === 'voice' || rawContent.startsWith('data:audio/')) {
    return '🎤 Sesli mesaj';
  }

  const singleLine = rawContent.replace(/\s+/g, ' ').trim();
  if (!singleLine || singleLine.startsWith('data:')) {
    return 'Mesaj';
  }

  if (singleLine.length <= MAX_REPLY_PREVIEW_LENGTH) {
    return singleLine;
  }

  return `${singleLine.slice(0, MAX_REPLY_PREVIEW_LENGTH - 3).trimEnd()}...`;
};

export const buildMessageReplyRef = (msg: Message): MessageReplyRef => {
  const detectedType: MessageType =
    msg.type === 'photo'
      ? 'photo'
      : msg.type === 'audio' ||
        (msg.type as string) === 'voice' ||
        (typeof msg.content === 'string' && msg.content.startsWith('data:audio/'))
      ? 'audio'
      : msg.type === 'system'
      ? 'system'
      : 'text';

  const ref: MessageReplyRef = {
    messageId: msg.id,
    senderId: msg.senderId,
    type: detectedType,
    previewText: getReplyPreviewText({
      type: detectedType,
      content: msg.content,
      photoMode: msg.photoMode,
    }),
  };

  if (detectedType === 'photo' && (msg.photoMode === 'keep' || msg.photoMode === 'once')) {
    ref.photoMode = msg.photoMode;
  }

  return ref;
};

export const parseMessageReplyRef = (raw: unknown): MessageReplyRef | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const candidate = raw as Record<string, unknown>;
  const messageId = typeof candidate.messageId === 'string' ? candidate.messageId.trim() : '';
  const senderId = typeof candidate.senderId === 'string' ? candidate.senderId.trim() : '';
  const rawType = candidate.type;
  const rawPreview = typeof candidate.previewText === 'string' ? candidate.previewText.trim() : '';

  if (!messageId || !senderId || typeof rawType !== 'string') {
    return undefined;
  }

  if (!(VALID_MESSAGE_TYPES as readonly string[]).includes(rawType)) {
    return undefined;
  }

  const msgType = rawType as MessageType;
  const parsed: MessageReplyRef = {
    messageId,
    senderId,
    type: msgType,
    previewText:
      rawPreview.length > 0
        ? rawPreview.slice(0, 160)
        : getReplyPreviewText({ type: msgType, content: '', photoMode: candidate.photoMode as PhotoViewMode | undefined }),
  };

  if (
    msgType === 'photo' &&
    typeof candidate.photoMode === 'string' &&
    (VALID_PHOTO_MODES as readonly string[]).includes(candidate.photoMode)
  ) {
    parsed.photoMode = candidate.photoMode as PhotoViewMode;
  }

  return parsed;
};

export const resolveReplySenderLabel = (params: {
  senderId: string;
  currentUid?: string | null;
  partnerId?: string | null;
  partnerHeaderAtName?: string;
  partnerUsername?: string;
  isPartnerAnonymous?: boolean;
  partnerAnonAlias?: string;
  isPartnerDeleted?: boolean;
  isPartnerAdmin?: boolean;
}): string => {
  const {
    senderId,
    currentUid,
    partnerId,
    partnerHeaderAtName,
    partnerUsername,
    isPartnerAnonymous,
    partnerAnonAlias,
    isPartnerDeleted,
    isPartnerAdmin,
  } = params;

  if (currentUid && senderId === currentUid) {
    return 'Sen';
  }

  if (partnerId && senderId === partnerId) {
    if (isPartnerDeleted) {
      return 'Silinmiş Hesap';
    }
    if (isPartnerAdmin) {
      return '@YÖNETİCİ';
    }
    if (isPartnerAnonymous) {
      const safeAlias =
        partnerAnonAlias && partnerAnonAlias.trim() ? partnerAnonAlias.trim() : 'fethiyeanon';
      return `@${safeAlias}`;
    }
    if (partnerHeaderAtName && partnerHeaderAtName.trim()) {
      return partnerHeaderAtName.trim();
    }
    if (partnerUsername && partnerUsername.trim()) {
      return `@${partnerUsername.trim().replace(/^@+/, '')}`;
    }
    return 'Katılımcı';
  }

  return 'Katılımcı';
};

export const computeSwipeReplyOffset = (dx: number): number => {
  if (dx <= 0) return 0;
  if (dx <= SWIPE_REPLY_TRIGGER_THRESHOLD_PX) {
    return dx;
  }
  const extra = dx - SWIPE_REPLY_TRIGGER_THRESHOLD_PX;
  return Math.min(SWIPE_REPLY_MAX_OFFSET_PX, SWIPE_REPLY_TRIGGER_THRESHOLD_PX + extra * 0.35);
};
