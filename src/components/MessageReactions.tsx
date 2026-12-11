import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, Trash2, Plus } from 'lucide-react';
import {
  ALL_MESSAGE_REACTION_EMOJIS,
  MESSAGE_REACTION_EMOJIS,
  Message,
  MessageReactionEmoji,
} from '../types';
import {
  ReactorListItem,
  getReactionPreviewLabel,
  groupMessageReactions,
} from '../utils/messageReactions';

export interface ReactionAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

interface MessageReactionChipsProps {
  message: Message;
  currentUid?: string | null;
  isMe: boolean;
  onSelectGroup: (message: Message, emoji: MessageReactionEmoji) => void;
}

export const MessageReactionChips: React.FC<MessageReactionChipsProps> = ({
  message,
  currentUid,
  isMe,
  onSelectGroup,
}) => {
  const groups = groupMessageReactions(message.reactions, currentUid);
  if (groups.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1 mt-1 ${
        isMe ? 'justify-end mr-1' : 'justify-start ml-10'
      }`}
    >
      {groups.map((group) => (
        <button
          key={group.emoji}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectGroup(message, group.emoji);
          }}
          aria-label={`${group.emoji} tepkisi (${group.count})`}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border shadow-sm transition-all active:scale-95 cursor-pointer select-none ${
            group.includesMe
              ? 'bg-teal-50/95 dark:bg-teal-900/75 text-teal-800 dark:text-teal-100 border-teal-300 dark:border-teal-500/70'
              : 'bg-white/95 dark:bg-slate-800/95 text-[#0b2545] dark:text-slate-100 border-white/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/90'
          }`}
        >
          <span className="text-[13px] leading-none">{group.emoji}</span>
          {group.count > 1 && (
            <span className="text-[10.5px] leading-none font-extrabold">
              {group.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
};

interface MessageReactionPickerModalProps {
  message: Message | null;
  anchorRect: ReactionAnchorRect | null;
  isMe: boolean;
  currentUid?: string | null;
  isUpdating?: boolean;
  onSelectEmoji: (message: Message, emoji: MessageReactionEmoji) => void;
  onClose: () => void;
}

export const MessageReactionPickerModal: React.FC<MessageReactionPickerModalProps> = ({
  message,
  anchorRect,
  isMe,
  currentUid,
  isUpdating = false,
  onSelectEmoji,
  onClose,
}) => {
  const backdropPointerDownRef = useRef(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);

  useEffect(() => {
    backdropPointerDownRef.current = false;
    setShowMoreEmojis(false);
    if (!message) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  useLayoutEffect(() => {
    const el = barRef.current;
    if (!message || !el) return;

    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const barRect = el.getBoundingClientRect();
      const barW = barRect.width || (showMoreEmojis ? 284 : 296);
      const barH = barRect.height || (showMoreEmojis ? 190 : 48);
      const margin = 8;
      const topSafe = 60;
      const bottomSafe = 12;

      let left: number;
      if (anchorRect) {
        left = isMe ? anchorRect.right - barW : anchorRect.left;
      } else {
        left = (vw - barW) / 2;
      }
      left = Math.max(margin, Math.min(left, vw - barW - margin));

      let top: number;
      if (anchorRect) {
        const aboveTop = anchorRect.top - barH - 8;
        const belowTop = anchorRect.bottom + 8;
        if (aboveTop >= topSafe) {
          top = aboveTop;
        } else if (belowTop + barH <= vh - bottomSafe) {
          top = belowTop;
        } else {
          top = Math.max(topSafe, Math.min(aboveTop, vh - barH - bottomSafe));
        }
      } else {
        top = Math.max(topSafe, Math.min((vh - barH) / 2, vh - barH - bottomSafe));
      }

      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
      el.style.opacity = '1';
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [message, anchorRect, isMe, showMoreEmojis]);

  if (!message) return null;

  const myActiveEmoji =
    currentUid && message.reactions?.[currentUid]?.emoji
      ? message.reactions[currentUid].emoji
      : null;

  const emojiList = showMoreEmojis
    ? ALL_MESSAGE_REACTION_EMOJIS
    : MESSAGE_REACTION_EMOJIS;

  return (
    <div
      className="fixed inset-0 z-50 bg-transparent"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropPointerDownRef.current) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      role="dialog"
      aria-modal="false"
      aria-label="Emoji tepkisi"
    >
      <div
        ref={barRef}
        onClick={(e) => e.stopPropagation()}
        className={`fixed left-2 top-16 opacity-0 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 shadow-[0_8px_28px_rgba(15,23,42,0.18)] transition-transform duration-150 ${
          showMoreEmojis
            ? 'rounded-2xl p-2 grid grid-cols-6 gap-1 max-w-[calc(100vw-16px)]'
            : 'rounded-full px-1.5 py-1 inline-flex items-center gap-0.5 max-w-[calc(100vw-16px)]'
        }`}
      >
        {emojiList.map((emoji) => {
          const isSelected = myActiveEmoji === emoji;
          return (
            <button
              key={emoji}
              type="button"
              disabled={isUpdating}
              onClick={() => onSelectEmoji(message, emoji)}
              aria-label={emoji}
              aria-pressed={isSelected}
              className={`w-9 h-9 rounded-full flex items-center justify-center text-[22px] transition-transform active:scale-90 cursor-pointer disabled:opacity-50 ${
                isSelected
                  ? 'bg-teal-100/90 dark:bg-teal-500/25 ring-1 ring-teal-500/70'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-700/80'
              }`}
            >
              <span className="leading-none select-none">{emoji}</span>
            </button>
          );
        })}

        {!showMoreEmojis && (
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => setShowMoreEmojis(true)}
            aria-label="Daha fazla emoji"
            className="w-8 h-8 ml-0.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>
    </div>
  );
};

interface MessageReactionDetailsModalProps {
  message: Message | null;
  focusedEmoji: MessageReactionEmoji | null;
  reactors: ReactorListItem[];
  canModifyReaction: boolean;
  isUpdating?: boolean;
  onRemoveMyReaction: (message: Message, emoji: MessageReactionEmoji) => void;
  onClose: () => void;
}

export const MessageReactionDetailsModal: React.FC<MessageReactionDetailsModalProps> = ({
  message,
  focusedEmoji,
  reactors,
  canModifyReaction,
  isUpdating = false,
  onRemoveMyReaction,
  onClose,
}) => {
  useEffect(() => {
    if (!message) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-slate-900/55 dark:bg-black/70 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Mesaj tepkileri"
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-3xl p-4 max-w-xs w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-3 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            {focusedEmoji && (
              <span className="text-xl leading-none select-none">{focusedEmoji}</span>
            )}
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                Tepki Verenler
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {getReactionPreviewLabel(message)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {reactors.length === 0 ? (
          <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-3">
            Bu mesajda henüz tepki yok.
          </p>
        ) : (
          <div className="space-y-2">
            {reactors.map((item) => (
              <div
                key={`${item.uid}_${item.emoji}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg leading-none select-none">{item.emoji}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {item.displayLabel}
                    </div>
                  </div>
                </div>
                {item.isSelf && canModifyReaction && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onRemoveMyReaction(message, item.emoji)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Kaldır</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
