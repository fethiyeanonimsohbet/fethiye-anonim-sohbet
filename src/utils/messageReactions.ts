import {
  ALL_MESSAGE_REACTION_EMOJIS,
  Message,
  MessageReactionEmoji,
  MessageReactionEntry,
} from '../types';

export interface GroupedMessageReaction {
  emoji: MessageReactionEmoji;
  count: number;
  userIds: string[];
  includesMe: boolean;
}

export interface ReactorListItem {
  uid: string;
  emoji: MessageReactionEmoji;
  updatedAt: string;
  displayLabel: string;
  isSelf: boolean;
}

export const isMessageReactionEmoji = (value: unknown): value is MessageReactionEmoji => {
  return (
    typeof value === 'string' &&
    (ALL_MESSAGE_REACTION_EMOJIS as readonly string[]).includes(value)
  );
};

export const parseMessageReactions = (
  raw: unknown
): Record<string, MessageReactionEntry> | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const parsed: Record<string, MessageReactionEntry> = {};
  let hasAny = false;

  for (const [uid, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!uid || typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const candidate = entry as { emoji?: unknown; updatedAt?: unknown };
    if (!isMessageReactionEmoji(candidate.emoji)) {
      continue;
    }
    const updatedAt =
      typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim()
        ? candidate.updatedAt
        : '';
    parsed[uid] = {
      emoji: candidate.emoji,
      updatedAt,
    };
    hasAny = true;
  }

  return hasAny ? parsed : undefined;
};

export const applyReactionToggle = (
  currentReactions: Record<string, MessageReactionEntry> | undefined,
  uid: string,
  emoji: MessageReactionEmoji,
  nowIso: string = new Date().toISOString()
): {
  nextReactions: Record<string, MessageReactionEntry> | undefined;
  action: 'added' | 'replaced' | 'removed';
} => {
  const safeCurrent = currentReactions ? { ...currentReactions } : {};
  const existing = safeCurrent[uid];

  if (existing && existing.emoji === emoji) {
    delete safeCurrent[uid];
    const remainingKeys = Object.keys(safeCurrent);
    return {
      nextReactions: remainingKeys.length > 0 ? safeCurrent : undefined,
      action: 'removed',
    };
  }

  safeCurrent[uid] = {
    emoji,
    updatedAt: nowIso,
  };

  return {
    nextReactions: safeCurrent,
    action: existing ? 'replaced' : 'added',
  };
};

export const groupMessageReactions = (
  reactions: Record<string, MessageReactionEntry> | undefined,
  currentUid?: string | null
): GroupedMessageReaction[] => {
  if (!reactions) return [];

  const buckets = new Map<MessageReactionEmoji, string[]>();

  for (const [uid, entry] of Object.entries(reactions)) {
    if (!uid || !entry || !isMessageReactionEmoji(entry.emoji)) continue;
    const list = buckets.get(entry.emoji) || [];
    list.push(uid);
    buckets.set(entry.emoji, list);
  }

  const groups: GroupedMessageReaction[] = [];
  for (const emoji of ALL_MESSAGE_REACTION_EMOJIS) {
    const userIds = buckets.get(emoji);
    if (!userIds || userIds.length === 0) continue;
    groups.push({
      emoji,
      count: userIds.length,
      userIds,
      includesMe: Boolean(currentUid && userIds.includes(currentUid)),
    });
  }

  return groups;
};

export const getReactionPreviewLabel = (msg: Message): string => {
  if (msg.type === 'photo') {
    return msg.photoMode === 'once' ? 'Tek seferlik fotoğraf' : 'Fotoğraf';
  }
  if (msg.type === 'audio' || (msg.type as string) === 'voice') {
    return 'Sesli mesaj';
  }
  const trimmed = (msg.content || '').trim();
  if (!trimmed) return 'Mesaj';
  return trimmed.length > 52 ? `${trimmed.slice(0, 52)}...` : trimmed;
};

export const resolveReactorDisplayLabel = (params: {
  reactorUid: string;
  currentUid?: string | null;
  partnerId?: string | null;
  partnerHeaderAtName?: string;
  partnerUsername?: string;
  isPartnerAnonymous?: boolean;
  partnerAnonAlias?: string;
  isPartnerDeleted?: boolean;
  isPartnerAdmin?: boolean;
}): { displayLabel: string; isSelf: boolean } => {
  const {
    reactorUid,
    currentUid,
    partnerId,
    partnerHeaderAtName,
    partnerUsername,
    isPartnerAnonymous,
    partnerAnonAlias,
    isPartnerDeleted,
    isPartnerAdmin,
  } = params;

  if (currentUid && reactorUid === currentUid) {
    return { displayLabel: 'Sen', isSelf: true };
  }

  if (partnerId && reactorUid === partnerId) {
    if (isPartnerDeleted) {
      return { displayLabel: 'Silinmiş Hesap', isSelf: false };
    }
    if (isPartnerAdmin) {
      return { displayLabel: '@YÖNETİCİ', isSelf: false };
    }
    if (isPartnerAnonymous) {
      const safeAlias =
        partnerAnonAlias && partnerAnonAlias.trim() ? partnerAnonAlias.trim() : 'fethiyeanon';
      return { displayLabel: `@${safeAlias}`, isSelf: false };
    }
    if (partnerHeaderAtName && partnerHeaderAtName.trim()) {
      return { displayLabel: partnerHeaderAtName.trim(), isSelf: false };
    }
    if (partnerUsername && partnerUsername.trim()) {
      return { displayLabel: `@${partnerUsername.trim()}`, isSelf: false };
    }
    return { displayLabel: 'Katılımcı', isSelf: false };
  }

  return { displayLabel: 'Katılımcı', isSelf: false };
};

export const buildReactorList = (params: {
  reactions: Record<string, MessageReactionEntry> | undefined;
  filterEmoji?: MessageReactionEmoji | null;
  currentUid?: string | null;
  partnerId?: string | null;
  partnerHeaderAtName?: string;
  partnerUsername?: string;
  isPartnerAnonymous?: boolean;
  partnerAnonAlias?: string;
  isPartnerDeleted?: boolean;
  isPartnerAdmin?: boolean;
}): ReactorListItem[] => {
  const { reactions, filterEmoji, ...identityParams } = params;
  if (!reactions) return [];

  const items: ReactorListItem[] = [];
  for (const [uid, entry] of Object.entries(reactions)) {
    if (!uid || !entry || !isMessageReactionEmoji(entry.emoji)) continue;
    if (filterEmoji && entry.emoji !== filterEmoji) continue;
    const resolved = resolveReactorDisplayLabel({
      ...identityParams,
      reactorUid: uid,
    });
    items.push({
      uid,
      emoji: entry.emoji,
      updatedAt: entry.updatedAt || '',
      displayLabel: resolved.displayLabel,
      isSelf: resolved.isSelf,
    });
  }

  items.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return a.displayLabel.localeCompare(b.displayLabel, 'tr-TR');
  });

  return items;
};
