import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  MoreVertical,
  Send,
  Image as ImageIcon,
  Mic,
  Lock,
  ShieldAlert,
  UserX,
  AlertCircle,
  EyeOff,
  Check,
  CheckCheck,
  Trash2,
  Camera,
  Flame,
  BookmarkCheck,
  Loader2,
  X,
  Eye,
  UserPlus,
  CheckCircle2,
  Clock,
  XCircle,
  ShieldCheck,
  Reply,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  writeBatch,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  updateDoc,
  deleteDoc,
  deleteField,
  arrayUnion,
  runTransaction,
} from 'firebase/firestore';
import { db, ADMIN_UID, getDisplayUsername, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
  Chat,
  ChatParticipantAnonIdentity,
  CURRENT_TERMS_VERSION,
  ISO_TIMESTAMP_REGEX,
  Message,
  MessageReactionEmoji,
  UserPrivate,
  UserProfile,
  PhotoViewMode,
  PhotoSourceType,
  OncePhotoState,
  hasAcceptedCurrentTerms,
  isUserOnline,
} from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { AudioRecorder } from '../components/AudioRecorder';
import { AudioPlayer } from '../components/AudioPlayer';
import {
  MessageReactionChips,
  MessageReactionDetailsModal,
  MessageReactionPickerModal,
  ReactionAnchorRect,
} from '../components/MessageReactions';
import {
  applyReactionToggle,
  buildReactorList,
  parseMessageReactions,
} from '../utils/messageReactions';
import {
  buildMessageReplyRef,
  computeSwipeReplyOffset,
  getReplyPreviewText,
  parseMessageReplyRef,
  resolveReplySenderLabel,
  SWIPE_REPLY_LOCK_DISTANCE_PX,
  SWIPE_REPLY_TRIGGER_THRESHOLD_PX,
} from '../utils/messageReplies';
import { PhotoViewerModal } from '../components/PhotoViewerModal';
import { ReportModal } from '../components/ReportModal';
import { PublicProfileModal } from '../components/PublicProfileModal';
import { HORIZONTAL_SCENERY_SRC } from '../components/Navbar';
import { compressImage } from '../utils/image';
import { playMessageSentSound, playMessageReceivedSound } from '../utils/sound';
import { acquireScreenSecurity, releaseScreenSecurity } from '../utils/screenSecurity';
import {
  createPendingPairAnonIdentities,
  createPerChatAnonymousChat,
  getParticipantChatAnonIdentity,
  isPartnerAnonymousToViewer,
  isUserAnonymousToViewer,
  isValidAnonymousAlias,
  supportsMutualProfileVisibility,
} from '../utils/anonymousIdentity';
import { RewardedAdActionType, runRewardedVideoAdForAction } from '../utils/admob';

interface ChatRoomViewProps {
  chatId: string;
  initialPartner?: UserProfile | null;
  isPending?: boolean;
  onBack: () => void;
}

interface DevProfileRequestsUpdateSnapshot {
  capturedAt: string;
  chatId: string;
  callerUid: string;
  otherUid: string | null;
  beforeMap: Record<string, unknown> | null;
  beforeExists: boolean;
  afterMap: Record<string, unknown> | null;
  afterCreated: boolean;
  afterKeys: string[];
  beforeRevealedBy: Record<string, unknown> | null;
  afterRevealedBy: Record<string, unknown> | null;
  beforeRevealAt: Record<string, unknown> | null;
  afterRevealAt: Record<string, unknown> | null;
  callerUidExistedBefore: boolean;
  callerUidPresentAfter: boolean;
  callerEntryDeepEqual: boolean;
  callerEntryPreserved: boolean;
  hasOnlyParticipantIds: boolean;
  unexpectedAfterKeys: string[];
  isProfileRequestEntryPreservedResult: boolean;
  preservedBranchReason: string;
}

const isPlainRecord = (val: unknown): val is Record<string, unknown> =>
  Boolean(val) && typeof val === 'object' && !Array.isArray(val);

const cloneRecordShallow = (val: unknown): Record<string, unknown> | null => {
  if (!isPlainRecord(val)) return null;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(val)) {
    const entry = val[key];
    copy[key] = isPlainRecord(entry) ? { ...entry } : entry;
  }
  return copy;
};

const areFirestoreValuesEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => areFirestoreValuesEqual(item, b[idx]));
  }
  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        areFirestoreValuesEqual(a[key], b[key])
    );
  }
  return false;
};

const evaluateProfileRequestsUpdateSnapshot = (params: {
  chatId: string;
  callerUid: string;
  otherUid: string | null;
  participantIds: unknown;
  existingProfileRequests: unknown;
  incomingProfileRequests: unknown;
  existingProfileRevealedBy: unknown;
  incomingProfileRevealedBy: unknown;
  existingProfileRevealAt: unknown;
  incomingProfileRevealAt: unknown;
}): DevProfileRequestsUpdateSnapshot => {
  const {
    chatId,
    callerUid,
    otherUid,
    participantIds,
    existingProfileRequests,
    incomingProfileRequests,
    existingProfileRevealedBy,
    incomingProfileRevealedBy,
    existingProfileRevealAt,
    incomingProfileRevealAt,
  } = params;
  const beforeMap = cloneRecordShallow(existingProfileRequests);
  const afterMap = cloneRecordShallow(incomingProfileRequests);
  const beforeRevealedBy = cloneRecordShallow(existingProfileRevealedBy);
  const afterRevealedBy = cloneRecordShallow(incomingProfileRevealedBy);
  const beforeRevealAt = cloneRecordShallow(existingProfileRevealAt);
  const afterRevealAt = cloneRecordShallow(incomingProfileRevealAt);
  const afterKeys = afterMap ? Object.keys(afterMap) : [];
  const validParticipantIds = Array.isArray(participantIds)
    ? participantIds.filter((id): id is string => typeof id === 'string')
    : [];
  const unexpectedAfterKeys = afterKeys.filter((k) => !validParticipantIds.includes(k));
  const hasOnlyParticipantIds = Boolean(
    afterMap && Array.isArray(participantIds) && unexpectedAfterKeys.length === 0
  );

  const callerUidExistedBefore = Boolean(
    beforeMap && Object.prototype.hasOwnProperty.call(beforeMap, callerUid)
  );
  const callerUidPresentAfter = Boolean(
    afterMap && Object.prototype.hasOwnProperty.call(afterMap, callerUid)
  );
  const callerEntryDeepEqual =
    callerUidExistedBefore && callerUidPresentAfter
      ? areFirestoreValuesEqual(beforeMap![callerUid], afterMap![callerUid])
      : false;

  const isProfileRequestEntryPreservedResult =
    (callerUidExistedBefore && callerUidPresentAfter && callerEntryDeepEqual) ||
    (!callerUidExistedBefore && !callerUidPresentAfter);

  const preservedBranchReason =
    callerUidExistedBefore && callerUidPresentAfter && callerEntryDeepEqual
      ? 'Mevcut kendi UID kaydı yeni haritada birebir korundu'
      : !callerUidExistedBefore && !callerUidPresentAfter
      ? 'Öncesinde de sonrasında da kendi UID kaydı yok (korundu sayılır)'
      : callerUidExistedBefore && !callerUidPresentAfter
      ? 'Önceki haritada kendi UID kaydı vardı ancak yeni haritada silindi'
      : !callerUidExistedBefore && callerUidPresentAfter
      ? 'Önceki haritada kendi UID kaydı yoktu ancak yeni haritaya eklendi'
      : 'Önceki ve yeni haritadaki kendi UID kaydı birebir eşleşmiyor';

  return {
    capturedAt: new Date().toISOString(),
    chatId,
    callerUid,
    otherUid,
    beforeMap,
    beforeExists: beforeMap !== null,
    afterMap,
    afterCreated: afterMap !== null,
    afterKeys,
    beforeRevealedBy,
    afterRevealedBy,
    beforeRevealAt,
    afterRevealAt,
    callerUidExistedBefore,
    callerUidPresentAfter,
    callerEntryDeepEqual,
    callerEntryPreserved: isProfileRequestEntryPreservedResult,
    hasOnlyParticipantIds,
    unexpectedAfterKeys,
    isProfileRequestEntryPreservedResult,
    preservedBranchReason,
  };
};

export const ChatRoomView: React.FC<ChatRoomViewProps> = ({
  chatId,
  initialPartner,
  isPending = false,
  onBack,
}) => {
  const {
    currentUser,
    profile,
    isAdmin,
    blockedUserIds,
    showReadReceipts,
    isPrivateDataLoaded,
    blockUser,
    unblockUser,
    hideChat,
    markChatAsRead,
  } = useAuth();

  const shouldPreparePendingAnonIdentities =
    Boolean(isPending) &&
    currentUser?.uid !== ADMIN_UID &&
    initialPartner?.uid !== ADMIN_UID;

  const [chat, setChat] = useState<Chat | null>(null);
  const [partner, setPartner] = useState<UserProfile | null>(initialPartner || null);
  const [pendingPairIdentities, setPendingPairIdentities] = useState<{
    starterIdentity: ChatParticipantAnonIdentity;
    partnerIdentity: ChatParticipantAnonIdentity;
  } | null>(() => (shouldPreparePendingAnonIdentities ? createPendingPairAnonIdentities() : null));
  const [isPartnerDeleted, setIsPartnerDeleted] = useState(false);
  const [isPendingChat, setIsPendingChat] = useState<boolean>(Boolean(isPending));
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [photoViewerState, setPhotoViewerState] = useState<{
    messageId?: string;
    src: string;
    isOneTime: boolean;
    photoSource?: PhotoSourceType;
  } | null>(null);
  const [showPhotoSourceMenu, setShowPhotoSourceMenu] = useState(false);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<{
    dataUrl: string;
    source: PhotoSourceType;
  } | null>(null);
  const [selectedPhotoMode, setSelectedPhotoMode] = useState<PhotoViewMode | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [openingOnceMessageId, setOpeningOnceMessageId] = useState<string | null>(null);
  const [messageMenuTarget, setMessageMenuTarget] = useState<Message | null>(null);
  const [confirmDeleteEveryoneTarget, setConfirmDeleteEveryoneTarget] = useState<Message | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [messageDeleteError, setMessageDeleteError] = useState<string | null>(null);
  const [reactionPickerState, setReactionPickerState] = useState<{
    messageId: string;
    anchorRect: ReactionAnchorRect;
    isMe: boolean;
  } | null>(null);
  const [reactionDetailsTarget, setReactionDetailsTarget] = useState<{
    messageId: string;
    emoji: MessageReactionEmoji;
  } | null>(null);
  const [updatingReactionMessageId, setUpdatingReactionMessageId] = useState<string | null>(null);
  const [replyTargetMessage, setReplyTargetMessage] = useState<Message | null>(null);
  const [highlightedReplyMessageId, setHighlightedReplyMessageId] = useState<string | null>(null);
  const [replyJumpNotice, setReplyJumpNotice] = useState<string | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showPartnerProfile, setShowPartnerProfile] = useState(false);
  const [photoLockWarning, setPhotoLockWarning] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const [deleteChatError, setDeleteChatError] = useState<string | null>(null);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [isTogglingBlock, setIsTogglingBlock] = useState(false);
  const [blockToggleError, setBlockToggleError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showRevealOwnConfirmModal, setShowRevealOwnConfirmModal] = useState(false);
  const [isSubmittingReveal, setIsSubmittingReveal] = useState(false);
  const [isSendingProfileRequest, setIsSendingProfileRequest] = useState(false);
  const [isRespondingRequest, setIsRespondingRequest] = useState(false);
  const [activeRewardedAction, setActiveRewardedAction] = useState<RewardedAdActionType | null>(null);
  const [visibilityActionError, setVisibilityActionError] = useState<string | null>(null);
  const [, setProfileResponseDiagnostics] = useState<Record<string, unknown> | null>(null);
  const [, setDevAcceptPayloadSnapshot] = useState<DevProfileRequestsUpdateSnapshot | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const isFirstLoadRef = useRef(true);
  const playedMessageIdsRef = useRef<Set<string>>(new Set());
  const showReadReceiptsRef = useRef<boolean>(showReadReceipts);
  const isPrivateDataLoadedRef = useRef<boolean>(isPrivateDataLoaded);
  const isChatClosedRef = useRef<boolean>(false);
  const isChatBlockedRef = useRef<boolean>(false);
  const latestChatRef = useRef<Chat | null>(null);
  const latestPartnerDocRef = useRef<UserProfile | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const inFlightMessageIdsRef = useRef<Set<string>>(new Set());
  const messageRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const swipeBubbleRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const swipeIconRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const swipeGestureRef = useRef<{
    message: Message;
    pointerId: number;
    startX: number;
    startY: number;
    engaged: boolean;
    currentOffset: number;
    bubbleEl: HTMLElement | null;
  } | null>(null);
  const swipeTriggeredRef = useRef<boolean>(false);
  const highlightTimeoutRef = useRef<number | null>(null);
  const replyJumpNoticeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
        highlightTimeoutRef.current = null;
      }
      if (replyJumpNoticeTimeoutRef.current !== null) {
        window.clearTimeout(replyJumpNoticeTimeoutRef.current);
        replyJumpNoticeTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    showReadReceiptsRef.current = showReadReceipts;
  }, [showReadReceipts]);

  useEffect(() => {
    isPrivateDataLoadedRef.current = isPrivateDataLoaded;
  }, [isPrivateDataLoaded]);

  useEffect(() => {
    isChatClosedRef.current = Boolean(chat?.status === 'closed' || isPartnerDeleted);
  }, [chat?.status, isPartnerDeleted]);



  // 0. Reset state on chatId, initialPartner or isPending change
  useEffect(() => {
    const preparePendingIdentities =
      Boolean(isPending) &&
      currentUser?.uid !== ADMIN_UID &&
      initialPartner?.uid !== ADMIN_UID;

    latestChatRef.current = null;
    latestPartnerDocRef.current = null;
    setChat(null);
    setPartner(initialPartner || null);
    setPendingPairIdentities(preparePendingIdentities ? createPendingPairAnonIdentities() : null);
    setIsPartnerDeleted(false);
    setIsPendingChat(Boolean(isPending));
    setMessages([]);
    setInputText('');
    setPhotoViewerState(null);
    setShowPhotoSourceMenu(false);
    setPendingPhotoPreview(null);
    setSelectedPhotoMode(null);
    setOpeningOnceMessageId(null);
    setMessageMenuTarget(null);
    setConfirmDeleteEveryoneTarget(null);
    setDeletingMessageId(null);
    setMessageDeleteError(null);
    setReactionPickerState(null);
    setReactionDetailsTarget(null);
    setUpdatingReactionMessageId(null);
    setReplyTargetMessage(null);
    setHighlightedReplyMessageId(null);
    setReplyJumpNotice(null);
    swipeGestureRef.current = null;
    swipeTriggeredRef.current = false;
    inFlightMessageIdsRef.current.clear();
    setSendError(null);
    setShowDeleteConfirm(false);
    setDeleteChatError(null);
    setShowBlockConfirm(false);
    setBlockToggleError(null);
    setShowPartnerProfile(false);
    setShowRevealOwnConfirmModal(false);
    setIsSubmittingReveal(false);
    setIsSendingProfileRequest(false);
    setIsRespondingRequest(false);
    setActiveRewardedAction(null);
    setVisibilityActionError(null);
    setProfileResponseDiagnostics(null);
    setDevAcceptPayloadSnapshot(null);
    isFirstLoadRef.current = true;
    playedMessageIdsRef.current.clear();

    // Mark chat as read immediately when opened
    if (chatId) {
      markChatAsRead(chatId);
    }
  }, [chatId, initialPartner, isPending, currentUser?.uid]);

  // Gönderen tarafından "Benden Sil" ile gizlenen mesajları yalnızca gönderenin ekranından çıkar
  const visibleMessages = messages.filter(
    (m) => !(m.hiddenForSender === true && m.senderId === currentUser?.uid)
  );

  // Yanıtlanan mesaj sohbetten kaldırıldıysa açık yanıt kartını kapat
  useEffect(() => {
    if (
      replyTargetMessage &&
      !visibleMessages.some((m) => m.id === replyTargetMessage.id)
    ) {
      setReplyTargetMessage(null);
    }
  }, [replyTargetMessage, visibleMessages]);

  // Açık tam ekran fotoğraf görüntüleyicide gösterilen mesaj silinirse/gizlenirse modalı otomatik kapat
  useEffect(() => {
    if (
      photoViewerState?.messageId &&
      !visibleMessages.some((m) => m.id === photoViewerState.messageId)
    ) {
      setPhotoViewerState(null);
    }
  }, [photoViewerState?.messageId, visibleMessages]);

  // Ekran görüntüsü ve ekran kaydı koruması (FLAG_SECURE):
  // Gönderim önizlemesi açıkken veya sohbette görüntülenen "Sohbette Tut" fotoğraf önizlemesi varken aktif edilir.
  const hasVisibleKeepPhotoInChat = visibleMessages.some(
    (m) => m.type === 'photo' && m.photoMode !== 'once' && Boolean(m.content)
  );
  const shouldProtectChatSurface = Boolean(pendingPhotoPreview) || hasVisibleKeepPhotoInChat;

  useEffect(() => {
    if (shouldProtectChatSurface) {
      acquireScreenSecurity('chat-room-photos');
    } else {
      releaseScreenSecurity('chat-room-photos');
    }
    return () => {
      releaseScreenSecurity('chat-room-photos');
    };
  }, [shouldProtectChatSurface]);

  // 1. Subscribe to Chat metadata and Partner presence
  useEffect(() => {
    if (!chatId || !currentUser?.uid) return;
    if (isPendingChat) return;

    let partnerUnsub: (() => void) | null = null;
    const chatDocRef = doc(db, 'chats', chatId);
    const unsubscribe = onSnapshot(
      chatDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const cData = { id: snap.id, ...snap.data() } as Chat;
        latestChatRef.current = cData;
        setChat(cData);
        setIsPendingChat(false);

        const isAnon = isPartnerAnonymousToViewer(cData, currentUser?.uid);
        if (latestPartnerDocRef.current) {
          setPartner(isAnon ? null : latestPartnerDocRef.current);
        } else if (isAnon) {
          setPartner(null);
        }

        // Real-time partner profile subscription (lastSeen, presence, reveal updates)
        const pId = cData.participantIds?.find((id) => id !== currentUser?.uid);
        if (pId && !partnerUnsub) {
          partnerUnsub = onSnapshot(
            doc(db, 'users', pId),
            (pSnap) => {
              if (pSnap.exists()) {
                const pData = pSnap.data() as UserProfile;
                latestPartnerDocRef.current = pData;
                const currentIsAnon = isPartnerAnonymousToViewer(
                  latestChatRef.current,
                  currentUser?.uid
                );
                setPartner(currentIsAnon ? null : pData);
                setIsPartnerDeleted(false);
              } else {
                latestPartnerDocRef.current = null;
                setPartner(null);
                setIsPartnerDeleted(true);
              }
            },
            (err) => console.warn('Partner profile snapshot error:', err)
          );
        }
      },
      (err) => {
        console.warn('Sohbet üst veri dinleyici uyarısı:', err);
      }
    );

    return () => {
      unsubscribe();
      partnerUnsub?.();
    };
  }, [chatId, currentUser?.uid, isPendingChat]);

  // 2. Subscribe to messages subcollection (Real-time Firestore stream)
  // CRITICAL: If chat document does not exist yet in Firestore (pending new chat),
  // do not attach messages query yet to prevent permission denial on non-existent parent document.
  // The moment the chat is active (not pending), attach onSnapshot immediately.
  useEffect(() => {
    if (!chatId || !currentUser?.uid) return;
    if (isPendingChat) return;

    const msgsRef = collection(db, 'chats', chatId, 'messages');

    // Parse Firestore documents safely and sort chronologically
    const processDocs = (docsList: Array<{ id: string; data: () => Record<string, unknown> }>) => {
      const list: Message[] = [];
      docsList.forEach((d) => {
        const data = d.data();
        const rawContent = (data.content as string) || (data.audioUrl as string) || '';
        const rawType = (data.type as string) || '';
        const detectedType =
          rawType === 'photo'
            ? 'photo'
            : rawType === 'audio' || rawType === 'voice' || rawContent.startsWith('data:audio/')
            ? 'audio'
            : 'text';

        const rawStatus = (data.status as string) || 'sent';
        const rawReadAt = (data.readAt as string) || undefined;
        const detectedStatus: 'sent' | 'delivered' | 'read' =
          rawReadAt || rawStatus === 'read' ? 'read' : rawStatus === 'delivered' ? 'delivered' : 'sent';

        const rawPhotoMode = data.photoMode as string | undefined;
        const parsedPhotoMode: PhotoViewMode | undefined =
          rawPhotoMode === 'once' || rawPhotoMode === 'keep' ? rawPhotoMode : undefined;

        const rawPhotoSource = data.photoSource as string | undefined;
        const parsedPhotoSource: PhotoSourceType | undefined =
          rawPhotoSource === 'camera' || rawPhotoSource === 'gallery' ? rawPhotoSource : undefined;

        const rawOnceState = data.onceState as string | undefined;
        const parsedOnceState: OncePhotoState | undefined =
          rawOnceState === 'unopened' || rawOnceState === 'viewed' ? rawOnceState : undefined;

        list.push({
          id: d.id,
          chatId: (data.chatId as string) || chatId,
          senderId: (data.senderId as string) || '',
          type: detectedType,
          content: rawContent,
          audioDuration: Number(data.audioDuration ?? data.duration ?? 0),
          photoMode: parsedPhotoMode,
          photoSource: parsedPhotoSource,
          onceState: parsedOnceState,
          openedAt: (data.openedAt as string) || undefined,
          openedBy: (data.openedBy as string) || undefined,
          createdAt: (data.createdAt as string) || new Date().toISOString(),
          status: detectedStatus,
          readAt: rawReadAt,
          hiddenForSender: data.hiddenForSender === true,
          hiddenForSenderAt: (data.hiddenForSenderAt as string) || undefined,
          reactions: parseMessageReactions(data.reactions),
          replyTo: parseMessageReplyRef(data.replyTo),
        } as Message);
      });

      // Sort by createdAt ascending
      list.sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return ta - tb;
      });

      // Sound handling:
      // On initial load, record all existing message IDs without playing sound.
      // On subsequent updates, play sound for new partner messages and track them to avoid duplicates.
      if (!isFirstLoadRef.current) {
        list.forEach((m) => {
          if (m.senderId !== currentUser?.uid && !playedMessageIdsRef.current.has(m.id)) {
            playMessageReceivedSound();
            playedMessageIdsRef.current.add(m.id);
          }
        });
      } else {
        list.forEach((m) => playedMessageIdsRef.current.add(m.id));
        isFirstLoadRef.current = false;
      }

      // Alıcı mesajları gördüğünde:
      // - "Mesaj Görüldü Bilgisi" AÇIKSA (ve özel tercihler yüklendiyse): okunmamış gelen mesajları 'read' ve readAt ile güncelle
      // - KAPALIYSA: okundu bilgisi gönderme; yalnızca 'sent' olanları 'delivered' yap (teslim edildi tikleri çalışmaya devam etsin)
      if (!isChatClosedRef.current && !isChatBlockedRef.current) {
        if (isPrivateDataLoadedRef.current && showReadReceiptsRef.current) {
          const unreadIncoming = list.filter(
            (m) => m.senderId !== currentUser?.uid && !m.readAt && m.status !== 'read'
          );
          if (unreadIncoming.length > 0) {
            const readTimestamp = new Date().toISOString();
            unreadIncoming.forEach((m) => {
              try {
                updateDoc(doc(db, 'chats', chatId, 'messages', m.id), {
                  status: 'read',
                  readAt: readTimestamp,
                }).catch(() => {});
              } catch {
                // Güvenlik kuralları veya ağ durumunda sessizce geç
              }
            });
          }
        } else {
          const sentIncoming = list.filter(
            (m) => m.senderId !== currentUser?.uid && m.status === 'sent'
          );
          if (sentIncoming.length > 0) {
            sentIncoming.forEach((m) => {
              try {
                updateDoc(doc(db, 'chats', chatId, 'messages', m.id), {
                  status: 'delivered',
                }).catch(() => {});
              } catch {
                // Güvenlik kuralları veya ağ durumunda sessizce geç
              }
            });
          }
        }
      }

      // Cleanly merge server snapshot with any unsaved optimistic messages
      setMessages((prev) => {
        const serverIds = new Set(list.map((m) => m.id));
        const localOnly = prev.filter(
          (m) => !serverIds.has(m.id) && m.chatId === chatId && m.senderId === currentUser?.uid
        );
        const combined = [...list, ...localOnly];
        combined.sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return ta - tb;
        });
        return combined;
      });

      // Sohbet açıkken gelen mesajları otomatik olarak okundu kabul et
      if (chatId) {
        markChatAsRead(chatId);
      }

      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    };

    const unsubscribe = onSnapshot(
      msgsRef,
      (snap) => {
        processDocs(snap.docs as unknown as Array<{ id: string; data: () => Record<string, unknown> }>);
      },
      async (err) => {
        console.warn('Mesajlar anlık dinlenirken uyarı, doğrudan getDocs deneniyor:', err);
        try {
          const fallbackSnap = await getDocs(msgsRef);
          processDocs(fallbackSnap.docs as unknown as Array<{ id: string; data: () => Record<string, unknown> }>);
        } catch (fallbackErr) {
          console.warn('Doğrudan getDocs da uyarı aldı:', fallbackErr);
        }
      }
    );

    return () => unsubscribe();
  }, [chatId, currentUser?.uid, isPendingChat]);

  const partnerId =
    partner?.uid ||
    chat?.participantIds?.find((id) => id !== currentUser?.uid) ||
    initialPartner?.uid;
  const isPartnerAdmin = Boolean(partnerId && partnerId === ADMIN_UID);
  const isCurrentUserAdmin = currentUser?.uid === ADMIN_UID;
  const isVerifiedAdmin = Boolean(isAdmin && currentUser?.uid === ADMIN_UID);
  const isAdminInitiatedChat = Boolean(
    currentUser?.uid &&
      !isCurrentUserAdmin &&
      chat?.starterUserId === ADMIN_UID &&
      partnerId === ADMIN_UID
  );

  const isCurrentUserStarter = isPendingChat
    ? !isCurrentUserAdmin && !isPartnerAdmin
    : Boolean(
        currentUser?.uid &&
          chat?.starterUserId &&
          chat.starterUserId === currentUser.uid &&
          !isCurrentUserAdmin &&
          !isPartnerAdmin
      );

  const isPartnerAnonymous = isPendingChat
    ? false
    : isPartnerAnonymousToViewer(chat, currentUser?.uid);

  const isAmIAnonymousToPartner =
    isPendingChat && !isCurrentUserAdmin && !isPartnerAdmin
      ? true
      : isUserAnonymousToViewer(chat, currentUser?.uid, partnerId);

  const myAnonIdentity =
    getParticipantChatAnonIdentity(chat, currentUser?.uid) ||
    pendingPairIdentities?.starterIdentity ||
    null;
  const partnerAnonIdentity =
    getParticipantChatAnonIdentity(chat, partnerId) ||
    pendingPairIdentities?.partnerIdentity ||
    null;

  const myAnonAlias = myAnonIdentity?.alias || 'fethiyeanon';
  const partnerAnonAlias =
    partnerAnonIdentity?.alias ||
    (isValidAnonymousAlias(chat?.starterAnonAlias) ? chat.starterAnonAlias : 'fethiyeanon');

  const isPartnerProfileLoading = Boolean(
    !isPendingChat &&
      !isPartnerDeleted &&
      !isAdminInitiatedChat &&
      !isPartnerAnonymous &&
      !partner
  );

  const partnerHeaderAtName = isPartnerDeleted
    ? 'Silinmiş Hesap'
    : isPartnerAnonymous
    ? `@${partnerAnonAlias}`
    : isPartnerProfileLoading
    ? ''
    : `@${getDisplayUsername(partnerId, partner?.username)}`;

  const myProfileRequest = currentUser?.uid ? chat?.profileRequests?.[currentUser.uid] : undefined;
  const incomingProfileRequest = partnerId ? chat?.profileRequests?.[partnerId] : undefined;

  const isPermanentAdminDelete = Boolean(
    chat &&
      !isPendingChat &&
      isVerifiedAdmin &&
      chat.starterUserId === ADMIN_UID &&
      Array.isArray(chat.participantIds) &&
      chat.participantIds.includes(ADMIN_UID)
  );
  const isBlockedByMe = Boolean(partnerId && blockedUserIds.includes(partnerId));
  const isBlockedByPartner = Boolean(
    partnerId && Array.isArray(chat?.blockedByUserIds) && chat.blockedByUserIds.includes(partnerId)
  );
  const isChatBlocked = isBlockedByMe || isBlockedByPartner;
  const isChatClosed = chat?.status === 'closed' || isPartnerDeleted;
  const isInputDisabled = isChatBlocked || isChatClosed || isAdminInitiatedChat;
  const canUseMutualProfileVisibility = Boolean(
    chat &&
      !isPendingChat &&
      !isChatClosed &&
      !isChatBlocked &&
      !isAdminInitiatedChat &&
      supportsMutualProfileVisibility(chat, currentUser?.uid, partnerId)
  );

  useEffect(() => {
    isChatBlockedRef.current = isChatBlocked;
  }, [isChatBlocked]);

  // Engelleme veya sohbet kapanması durumunda açık medya menüsü/önizleme/ses kaydını güvenli kapat
  useEffect(() => {
    if (isInputDisabled) {
      setShowPhotoSourceMenu(false);
      setPendingPhotoPreview(null);
      setSelectedPhotoMode(null);
      setIsRecordingAudio(false);
      setShowRevealOwnConfirmModal(false);
      setReactionPickerState(null);
      setReplyTargetMessage(null);
    }
  }, [isInputDisabled]);

  // Yönetici tarafından başlatılan sohbette açık menü veya profil modalı varsa kapat
  useEffect(() => {
    if (isAdminInitiatedChat) {
      setShowMenu(false);
      setShowPartnerProfile(false);
      setShowReportModal(false);
      setShowDeleteConfirm(false);
    }
  }, [isAdminInitiatedChat]);

  useEffect(() => {
    if (isPartnerAnonymous) {
      setShowPartnerProfile(false);
    }
  }, [isPartnerAnonymous]);

  // Geriye dönük uyumluluk: Eski sohbet belgesinde blockedByUserIds eksikse engelleyen taraf sohbeti açtığında senkronize et
  useEffect(() => {
    if (!currentUser?.uid || !chat?.id || chat.status === 'closed') return;
    if (!isBlockedByMe || isPartnerAdmin) return;
    const alreadySynced =
      Array.isArray(chat.blockedByUserIds) && chat.blockedByUserIds.includes(currentUser.uid);
    if (alreadySynced) return;
    updateDoc(doc(db, 'chats', chat.id), {
      blockedByUserIds: arrayUnion(currentUser.uid),
    }).catch(() => {});
  }, [currentUser?.uid, chat?.id, chat?.status, chat?.blockedByUserIds, isBlockedByMe]);

  // Özel tercihler yüklendiğinde veya kullanıcı "Mesaj Görüldü Bilgisi"ni açık konuma getirdiğinde bekleyen gelen mesajları okundu işaretle
  useEffect(() => {
    if (!chatId || !currentUser?.uid || isPendingChat || chat?.status === 'closed' || isPartnerDeleted || isChatBlocked) return;
    if (!isPrivateDataLoaded || !showReadReceipts) return;

    const unreadIncoming = messages.filter(
      (m) => m.senderId !== currentUser.uid && !m.readAt && m.status !== 'read'
    );
    if (unreadIncoming.length === 0) return;

    const readTimestamp = new Date().toISOString();
    unreadIncoming.forEach((m) => {
      try {
        updateDoc(doc(db, 'chats', chatId, 'messages', m.id), {
          status: 'read',
          readAt: readTimestamp,
        }).catch(() => {});
      } catch {
        // sessizce geç
      }
    });
  }, [isPrivateDataLoaded, showReadReceipts, chatId, currentUser?.uid, isPendingChat, chat?.status, isPartnerDeleted, isChatBlocked, messages]);

  // Crucial logic: Is photo sending unlocked?
  // "Fotoğraf gönderme özelliği, karşı taraf ilk mesajına cevap verdikten sonra açılsın."
  const isPhotoUnlocked = (() => {
    if (!chat) return false;
    // If chat already recorded hasRecipientReplied: true
    if (chat.hasRecipientReplied) return true;
    // Check if recipient has sent any message
    const hasRecipientSentMessage = messages.some((m) => m.senderId !== chat.starterUserId);
    return hasRecipientSentMessage;
  })();

  interface PhotoSendOptions {
    mode: PhotoViewMode;
    source: PhotoSourceType;
    imageData: string;
  }

  const handleSendMessage = async (
    type: 'text' | 'photo' | 'audio',
    content: string,
    audioDuration?: number,
    photoOptions?: PhotoSendOptions
  ) => {
    if (!currentUser || !chatId) return;
    if (!chat && !partnerId) return;
    if (isInputDisabled || isAdminInitiatedChat) return;

    const nowIso = new Date().toISOString();
    const messageRef = doc(collection(db, 'chats', chatId, 'messages'));
    const messageId = messageRef.id;
    const isOncePhoto = type === 'photo' && photoOptions?.mode === 'once';
    const isKeepPhoto = type === 'photo' && photoOptions?.mode !== 'once';

    const activeReplySource = replyTargetMessage;
    const activeReplyRef = activeReplySource
      ? buildMessageReplyRef(activeReplySource)
      : undefined;

    // 1. ANINDA GÖRÜNTÜLE: İstemci tarafında gecikmesiz anlık ekleme (Optimistic update)
    const optimisticMsg: Message = {
      id: messageId,
      chatId,
      senderId: currentUser.uid,
      type,
      content: isOncePhoto ? '' : content,
      audioDuration: audioDuration || 0,
      ...(type === 'photo'
        ? {
            photoMode: photoOptions?.mode || 'keep',
            photoSource: photoOptions?.source,
            ...(isOncePhoto ? { onceState: 'unopened' as OncePhotoState } : {}),
          }
        : {}),
      ...(activeReplyRef ? { replyTo: activeReplyRef } : {}),
      createdAt: nowIso,
      status: 'sent',
    };

    setMessages((prev) => {
      if (prev.some((m) => m.id === messageId)) return prev;
      return [...prev, optimisticMsg];
    });
    inFlightMessageIdsRef.current.add(messageId);
    playedMessageIdsRef.current.add(messageId);
    setInputText('');
    setReplyTargetMessage(null);
    setSendError(null);
    setPhotoLockWarning(null);

    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 40);

    let writePath = `chats/${chatId}/messages/${messageId}`;
    try {
      const previewText =
        type === 'photo'
          ? isOncePhoto
            ? '🔒 Tek Seferlik Fotoğraf'
            : '📷 Fotoğraf'
          : type === 'audio'
          ? '🎤 Sesli Mesaj'
          : content.slice(0, 80);

      const chatDocRef = doc(db, 'chats', chatId);

      const messagePayload: Record<string, unknown> = {
        chatId,
        senderId: currentUser.uid,
        type,
        content: isOncePhoto ? '' : content,
        createdAt: nowIso,
        status: 'sent',
      };

      if (activeReplyRef) {
        messagePayload.replyTo = activeReplyRef;
      }

      if (type !== 'photo') {
        messagePayload.audioDuration = Number(audioDuration || 0);
      } else {
        messagePayload.photoMode = photoOptions?.mode || 'keep';
        if (photoOptions?.source) {
          messagePayload.photoSource = photoOptions.source;
        }
        if (isOncePhoto) {
          messagePayload.onceState = 'unopened';
        } else if (isKeepPhoto && !messagePayload.content) {
          throw new Error('Fotoğraf verisi boş olamaz.');
        }
      }

      let activeChat: Chat | null = chat;
      if (!activeChat) {
        try {
          const cSnap = await getDoc(chatDocRef);
          if (cSnap.exists()) {
            activeChat = { id: cSnap.id, ...cSnap.data() } as Chat;
            latestChatRef.current = activeChat;
            setChat(activeChat);
            setIsPendingChat(false);
          }
        } catch {
          // Henüz sohbet belgesi oluşturulmamış olabilir (CASE 1)
        }
      }

      // CASE 1: İlk mesaj (Sohbet belgesi Firestore'da henüz oluşturulmadı)
      if (!activeChat) {
        const targetPartnerUid = partnerId;
        if (!targetPartnerUid) {
          throw new Error('Sohbet bilgisi yüklenemedi. Lütfen tekrar deneyin.');
        }
        const isStarterAdmin = currentUser.uid === ADMIN_UID;

        writePath = `chats/${chatId}`;
        let initialChatData: Chat;
        if (isStarterAdmin) {
          const partnerUserSnap = await getDoc(doc(db, 'users', targetPartnerUid));
          const resolvedPartnerUsername = partnerUserSnap.exists()
            ? getDisplayUsername(targetPartnerUid, (partnerUserSnap.data() as UserProfile).username)
            : getDisplayUsername(targetPartnerUid, initialPartner?.username || partner?.username);

          initialChatData = {
            id: chatId,
            participantIds: [currentUser.uid, targetPartnerUid],
            participantUsernames: [
              getDisplayUsername(currentUser.uid, profile?.username),
              resolvedPartnerUsername,
            ],
            starterUserId: currentUser.uid,
            hasRecipientReplied: false,
            lastMessage: previewText,
            lastMessageTime: nowIso,
            lastSenderId: currentUser.uid,
            lastMessageId: messageId,
            createdAt: nowIso,
            status: 'active',
          };
          await setDoc(chatDocRef, initialChatData);
        } else {
          // Her iki katılımcı için bu sohbete özel, benzersiz ve kalıcı anonim kimlikleri atomik oluştur
          initialChatData = await createPerChatAnonymousChat({
            chatId,
            starterUid: currentUser.uid,
            partnerUid: targetPartnerUid,
            lastMessage: previewText,
            lastMessageTime: nowIso,
            lastMessageId: messageId,
            createdAt: nowIso,
            preferredStarterIdentity: pendingPairIdentities?.starterIdentity,
            preferredPartnerIdentity: pendingPairIdentities?.partnerIdentity,
          });
        }

        latestChatRef.current = initialChatData;
        setChat(initialChatData);
        setIsPendingChat(false);

        writePath = `chats/${chatId}/messages/${messageId}`;
        // 2. İlk mesaj belgesini alt koleksiyonda oluştur
        if (isOncePhoto && photoOptions) {
          const batch = writeBatch(db);
          const payloadRef = doc(db, 'chats', chatId, 'messages', messageId, 'payload', 'data');
          batch.set(messageRef, messagePayload);
          batch.set(payloadRef, {
            messageId,
            chatId,
            senderId: currentUser.uid,
            imageData: photoOptions.imageData,
            createdAt: nowIso,
          });
          await batch.commit();
        } else {
          await setDoc(messageRef, messagePayload);
        }

        playMessageSentSound();
      } else {
        // CASE 2: Mevcut sohbet belgesi Firestore'da zaten var
        if (currentUser.uid !== ADMIN_UID && activeChat.starterUserId === ADMIN_UID) {
          throw new Error('Yönetici tarafından başlatılan bu sohbete yanıt verilemez.');
        }
        if (activeChat.status === 'closed') {
          throw new Error('Bu sohbet kapatıldığı için yeni mesaj gönderilemez.');
        }
        if (
          Array.isArray(activeChat.blockedByUserIds) &&
          activeChat.blockedByUserIds.length > 0
        ) {
          throw new Error(
            activeChat.blockedByUserIds.includes(currentUser.uid)
              ? 'Bu kullanıcıyı engellediğiniz için mesaj gönderemezsiniz.'
              : 'Bu kullanıcı tarafından engellendiğiniz için mesaj gönderemezsiniz.'
          );
        }

        const isRecipientReplying =
          !activeChat.hasRecipientReplied && currentUser.uid !== activeChat.starterUserId;

        const batch = writeBatch(db);

        // Alt koleksiyonda mesaj belgesi oluştur
        batch.set(messageRef, messagePayload);

        // Tek seferlik fotoğraf ise görüntü verisini izole payload belgesine atomik olarak yaz
        if (isOncePhoto && photoOptions) {
          const payloadRef = doc(db, 'chats', chatId, 'messages', messageId, 'payload', 'data');
          batch.set(payloadRef, {
            messageId,
            chatId,
            senderId: currentUser.uid,
            imageData: photoOptions.imageData,
            createdAt: nowIso,
          });
        }

        // Üst sohbet belgesini atomik olarak güncelle
        batch.update(chatDocRef, {
          lastMessage: previewText,
          lastMessageTime: nowIso,
          lastSenderId: currentUser.uid,
          lastMessageId: messageId,
          ...(isRecipientReplying ? { hasRecipientReplied: true } : {}),
        });

        await batch.commit();
        playMessageSentSound();
      }
    } catch (err: unknown) {
      console.error('Send message failed:', err);
      const errMessage = (err as Error)?.message || '';
      const isPermissionErr = errMessage.toLowerCase().includes('permission');
      if (isPermissionErr) {
        try {
          handleFirestoreError(err, OperationType.WRITE, writePath);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      // Mesaj gönderilemezse ekrandan kaldır ve hatayı göster
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      setSendError(
        isPermissionErr
          ? 'Mesaj gönderilemedi. Karşı taraf sizi engellemiş olabilir veya bu sohbete izin verilmiyor.'
          : errMessage || 'Mesaj iletilemedi. Lütfen bağlantınızı kontrol edin.'
      );
    } finally {
      inFlightMessageIdsRef.current.delete(messageId);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isInputDisabled || isAdminInitiatedChat) return;
    const clean = inputText.trim();
    if (!clean) return;
    handleSendMessage('text', clean);
  };

  const handlePhotoClick = () => {
    if (isInputDisabled || isAdminInitiatedChat) return;
    if (!isPhotoUnlocked) {
      setShowPhotoSourceMenu(false);
      setPhotoLockWarning(
        '🔒 Fotoğraf Kilidi Aktif: Karşı taraf ilk mesajınıza yanıt verdikten sonra fotoğraf gönderme özelliği açılacaktır.'
      );
      setTimeout(() => setPhotoLockWarning(null), 5000);
      return;
    }
    setShowPhotoSourceMenu((prev) => !prev);
  };

  const handleSelectPhotoSource = (source: PhotoSourceType) => {
    setShowPhotoSourceMenu(false);
    if (isInputDisabled || isAdminInitiatedChat) return;
    if (!isPhotoUnlocked) {
      setPhotoLockWarning('🔒 Karşı taraf henüz yanıt vermediği için fotoğraf gönderilemez.');
      return;
    }
    if (source === 'camera') {
      cameraInputRef.current?.click();
    } else {
      galleryInputRef.current?.click();
    }
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    source: PhotoSourceType
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (isInputDisabled || isAdminInitiatedChat) {
      e.target.value = '';
      return;
    }

    if (!isPhotoUnlocked) {
      setPhotoLockWarning('🔒 Karşı taraf henüz yanıt vermediği için fotoğraf gönderilemez.');
      e.target.value = '';
      return;
    }

    setIsUploadingPhoto(true);
    setSendError(null);
    try {
      const compressedBase64 = await compressImage(file, 900, 900, 0.72);
      if (compressedBase64.length > 800000) {
        setSendError('Fotoğraf boyutu çok büyük. Lütfen daha küçük bir görsel seçin.');
        return;
      }
      setSelectedPhotoMode(null);
      setPendingPhotoPreview({
        dataUrl: compressedBase64,
        source,
      });
    } catch (err) {
      console.error('Photo compress error:', err);
      setSendError('Fotoğraf işlenemedi. Lütfen başka bir görsel seçin.');
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleCancelPhotoPreview = () => {
    setPendingPhotoPreview(null);
    setSelectedPhotoMode(null);
  };

  const handleConfirmSendPhoto = async () => {
    if (
      !pendingPhotoPreview ||
      !selectedPhotoMode ||
      isUploadingPhoto ||
      isInputDisabled ||
      isAdminInitiatedChat
    ) {
      return;
    }
    const { dataUrl, source } = pendingPhotoPreview;
    const mode = selectedPhotoMode;

    setPendingPhotoPreview(null);
    setSelectedPhotoMode(null);
    setIsUploadingPhoto(true);
    try {
      await handleSendMessage('photo', mode === 'keep' ? dataUrl : '', 0, {
        mode,
        source,
        imageData: dataUrl,
      });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleOpenOncePhoto = async (msg: Message) => {
    if (!currentUser || !chatId) return;
    if (msg.onceState === 'viewed') return;
    if (openingOnceMessageId === msg.id) return;

    // Gönderen taraf tek seferlik hakkı tüketemez; bilgilendirme gösterilir.
    if (msg.senderId === currentUser.uid) {
      setPhotoLockWarning(
        '🔒 Tek seferlik fotoğraf gönderildi. Bu fotoğraf yalnızca alıcı tarafından bir kez açılabilir.'
      );
      setTimeout(() => setPhotoLockWarning(null), 4000);
      return;
    }

    if (isChatClosed) {
      setSendError('Bu sohbet kapatıldığı için tek seferlik fotoğraf açılamıyor.');
      return;
    }

    setOpeningOnceMessageId(msg.id);
    setSendError(null);
    try {
      const msgRef = doc(db, 'chats', chatId, 'messages', msg.id);
      const payloadRef = doc(db, 'chats', chatId, 'messages', msg.id, 'payload', 'data');
      const openedAtIso = new Date().toISOString();

      const imageData = await runTransaction(db, async (transaction) => {
        const msgSnap = await transaction.get(msgRef);
        if (!msgSnap.exists()) {
          throw new Error('Bu fotoğraf mesajı artık mevcut değil.');
        }

        const msgData = msgSnap.data();
        if (msgData.photoMode !== 'once' || msgData.onceState !== 'unopened') {
          throw new Error('Bu fotoğraf zaten görüntülenmiş.');
        }

        const payloadSnap = await transaction.get(payloadRef);
        if (!payloadSnap.exists()) {
          throw new Error('Fotoğraf verisi bulunamadı veya daha önce açılmış.');
        }

        const payloadData = payloadSnap.data();
        const rawImage = payloadData?.imageData;
        if (typeof rawImage !== 'string' || !rawImage) {
          throw new Error('Fotoğraf verisi okunamadı.');
        }

        transaction.update(msgRef, {
          onceState: 'viewed',
          openedAt: openedAtIso,
          openedBy: currentUser.uid,
        });
        transaction.delete(payloadRef);

        return rawImage;
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                onceState: 'viewed',
                openedAt: openedAtIso,
                openedBy: currentUser.uid,
              }
            : m
        )
      );

      setPhotoViewerState({
        messageId: msg.id,
        src: imageData,
        isOneTime: true,
        photoSource: msg.photoSource,
      });
    } catch (err: unknown) {
      console.error('Tek seferlik fotoğraf açılamadı:', err);
      const errMessage = (err as Error)?.message || '';
      if (errMessage.toLowerCase().includes('permission')) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `chats/${chatId}/messages/${msg.id}`);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      setSendError(
        errMessage || 'Tek seferlik fotoğraf açılamadı. Zaten görüntülenmiş olabilir.'
      );
    } finally {
      setOpeningOnceMessageId(null);
    }
  };

  const handleBlockToggle = () => {
    if (!partnerId) return;
    if (isPartnerAdmin && !isBlockedByMe) {
      setShowMenu(false);
      setSendError('Yönetici hesabı engellenemez.');
      return;
    }
    setShowMenu(false);
    setBlockToggleError(null);
    setShowBlockConfirm(true);
  };

  const confirmBlockToggle = async () => {
    if (!partnerId || isTogglingBlock) return;
    if (isPartnerAdmin && !isBlockedByMe) {
      setBlockToggleError('Yönetici hesabı engellenemez.');
      return;
    }
    setIsTogglingBlock(true);
    setBlockToggleError(null);
    try {
      if (isBlockedByMe) {
        await unblockUser(partnerId);
      } else {
        await blockUser(partnerId, {
          chatId: chat?.id || chatId,
          isAnonymous: isPartnerAnonymous,
          anonAlias: partnerAnonAlias,
          anonAvatarColor: partnerAnonIdentity?.avatarColor || chat?.starterAnonAvatarColor,
          anonAvatarIcon: partnerAnonIdentity?.avatarIcon || chat?.starterAnonAvatarIcon,
        });
      }
      setShowBlockConfirm(false);
    } catch (err: unknown) {
      console.error('Engelleme durumu güncellenirken hata:', err);
      const rawMsg = (err as Error)?.message || '';
      setBlockToggleError(
        rawMsg.toLowerCase().includes('permission')
          ? 'Engelleme işlemi yetki nedeniyle tamamlanamadı. Lütfen sayfayı yenileyip tekrar deneyin.'
          : rawMsg || 'İşlem gerçekleştirilemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsTogglingBlock(false);
    }
  };

  // Ortak Profil Açma Mantığı: "Gerçek Profilimi Aç" ve bekleyen istekte "Profilimi Göster" işlemleri atomik işlemle aynı akışı kullanır
  const revealOwnProfileInChat = async (options?: {
    requirePendingRequest?: boolean;
    onSnapshotMeta?: (meta: Record<string, unknown>) => void;
    onProfileRequestsUpdateCaptured?: (snapshot: DevProfileRequestsUpdateSnapshot) => void;
  }) => {
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !canUseMutualProfileVisibility ||
      !isCurrentUserStarter
    ) {
      return;
    }

    const uid = currentUser.uid;
    const nowIso = new Date().toISOString();
    const chatRef = doc(db, 'chats', chat.id);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(chatRef);
      if (!snap.exists()) {
        throw new Error('Sohbet belgesi bulunamadı.');
      }
      const data = snap.data() as Chat;
      const otherUid = data.participantIds?.find((id) => id !== uid);
      const pendingOtherReq = otherUid ? data.profileRequests?.[otherUid] : undefined;

      const meta: Record<string, unknown> = {
        decision: options?.requirePendingRequest ? 'accepted' : 'direct_reveal',
        status: data.status ?? null,
        isAnonymousChat: data.isAnonymousChat === true,
        starterMatchesUid: data.starterUserId === uid,
        participantCount: Array.isArray(data.participantIds) ? data.participantIds.length : 0,
        participantsValid:
          Array.isArray(data.participantIds) &&
          data.participantIds.length === 2 &&
          data.participantIds[0] !== data.participantIds[1] &&
          data.participantIds.includes(uid) &&
          !data.participantIds.includes(ADMIN_UID),
        participantIdsFormatValid:
          Array.isArray(data.participantIds) &&
          data.participantIds.length === 2 &&
          data.participantIds.every(
            (id) => typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id)
          ),
        blockedByCount: Array.isArray(data.blockedByUserIds) ? data.blockedByUserIds.length : 0,
        isBlockedByMeInContext: isBlockedByMe,
        revealedByCaller: data.profileRevealedBy?.[uid] === true,
        revealedByKeysCount: data.profileRevealedBy ? Object.keys(data.profileRevealedBy).length : 0,
        revealAtKeysCount: data.profileRevealAt ? Object.keys(data.profileRevealAt).length : 0,
        profileRequestRoleKeys: Object.keys(data.profileRequests || {}).map((k) =>
          k === uid ? 'caller' : data.participantIds?.includes(k) ? 'other' : 'unknown'
        ),
        existingReqStatus: pendingOtherReq?.status ?? null,
        existingReqCreatedAtType: typeof pendingOtherReq?.createdAt,
        existingReqRequesterMatchesOther: Boolean(
          otherUid && pendingOtherReq?.requesterUid === otherUid
        ),
        existingReqTargetMatchesCaller: pendingOtherReq?.targetUid === uid,
        nowIsoValid: ISO_TIMESTAMP_REGEX.test(nowIso),
      };
      options?.onSnapshotMeta?.(meta);

      if (data.status === 'closed') {
        throw new Error('Kapatılmış sohbette gerçek profil açılamaz.');
      }
      if (Array.isArray(data.blockedByUserIds) && data.blockedByUserIds.length > 0) {
        throw new Error('Engellenmiş sohbette profil açma işlemi yapılamaz.');
      }
      if (data.isAnonymousChat !== true) {
        throw new Error('Bu sohbet anonim profil açma işlemini desteklemiyor.');
      }
      if (!data.starterUserId || data.starterUserId !== uid) {
        throw new Error('Yalnızca sohbeti başlatan kişi gerçek profilini açabilir.');
      }
      if (data.profileRevealedBy?.[uid] === true) {
        if (options?.requirePendingRequest) {
          throw new Error('Gerçek profiliniz bu sohbette zaten kalıcı olarak açık.');
        }
        return;
      }

      const hasValidPendingOtherReq = Boolean(
        otherUid &&
          pendingOtherReq &&
          pendingOtherReq.requesterUid === otherUid &&
          pendingOtherReq.targetUid === uid &&
          pendingOtherReq.status === 'pending' &&
          typeof pendingOtherReq.createdAt === 'string' &&
          pendingOtherReq.createdAt
      );

      if (options?.requirePendingRequest && !hasValidPendingOtherReq) {
        throw new Error('Yanıtlanacak bekleyen bir profil görme isteği bulunamadı.');
      }

      const nextRevealedBy: Record<string, boolean> = {
        ...(isPlainRecord(data.profileRevealedBy) ? (data.profileRevealedBy as Record<string, boolean>) : {}),
        [uid]: true,
      };

      const nextRevealAt: Record<string, string> = {
        ...(isPlainRecord(data.profileRevealAt) ? (data.profileRevealAt as Record<string, string>) : {}),
        [uid]: nowIso,
      };

      const updates: Record<string, unknown> = {
        profileRevealedBy: nextRevealedBy,
        profileRevealAt: nextRevealAt,
      };

      if (hasValidPendingOtherReq && otherUid && pendingOtherReq) {
        const nextRequests: Record<string, unknown> = {
          ...(isPlainRecord(data.profileRequests) ? data.profileRequests : {}),
          [otherUid]: {
            requesterUid: pendingOtherReq.requesterUid,
            targetUid: pendingOtherReq.targetUid,
            status: 'accepted',
            createdAt: pendingOtherReq.createdAt,
            respondedAt: nowIso,
          },
        };
        updates.profileRequests = nextRequests;
      }

      meta.payloadKeys = Object.keys(updates);
      if (import.meta.env.DEV) {
        const updateSnapshot = evaluateProfileRequestsUpdateSnapshot({
          chatId: chat.id,
          callerUid: uid,
          otherUid: otherUid ?? null,
          participantIds: data.participantIds,
          existingProfileRequests: data.profileRequests,
          incomingProfileRequests: updates.profileRequests,
          existingProfileRevealedBy: data.profileRevealedBy,
          incomingProfileRevealedBy: updates.profileRevealedBy,
          existingProfileRevealAt: data.profileRevealAt,
          incomingProfileRevealAt: updates.profileRevealAt,
        });
        meta.hasOnlyParticipantIds = updateSnapshot.hasOnlyParticipantIds;
        meta.isProfileRequestEntryPreserved = updateSnapshot.isProfileRequestEntryPreservedResult;
        meta.callerUidExistedBefore = updateSnapshot.callerUidExistedBefore;
        meta.callerUidPresentAfter = updateSnapshot.callerUidPresentAfter;
        meta.callerEntryPreserved = updateSnapshot.callerEntryPreserved;
        meta.afterProfileRequestsKeysCount = updateSnapshot.afterKeys.length;
        options?.onProfileRequestsUpdateCaptured?.(updateSnapshot);
      }
      options?.onSnapshotMeta?.(meta);

      tx.update(chatRef, updates);
    });
  };

  // Akış A: "Gerçek Profilimi Aç" ve bekleyen istekte "Profilimi Göster" — Yalnızca sohbeti başlatan kişinin kendi profilini bu sohbet için kalıcı olarak açması
  const handleConfirmRevealOwnProfile = async (options?: { requirePendingRequest?: boolean }) => {
    const requirePendingRequest = options?.requirePendingRequest === true;
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !canUseMutualProfileVisibility ||
      !isCurrentUserStarter ||
      isSubmittingReveal ||
      isRespondingRequest
    ) {
      return;
    }
    if (
      requirePendingRequest &&
      (!incomingProfileRequest ||
        incomingProfileRequest.status !== 'pending' ||
        incomingProfileRequest.requesterUid !== partnerId ||
        incomingProfileRequest.targetUid !== currentUser.uid)
    ) {
      setVisibilityActionError('Yanıtlanacak bekleyen bir profil görme isteği bulunamadı.');
      return;
    }
    setIsSubmittingReveal(true);
    setVisibilityActionError(null);
    setProfileResponseDiagnostics(null);
    setDevAcceptPayloadSnapshot(null);

    let debugSnapshotMeta: Record<string, unknown> = {
      decision: requirePendingRequest ? 'accepted' : 'direct_reveal',
    };
    const capturedAcceptSnapshotRef: { current: DevProfileRequestsUpdateSnapshot | null } = {
      current: null,
    };

    try {
      await revealOwnProfileInChat({
        requirePendingRequest,
        ...(import.meta.env.DEV
          ? {
              onSnapshotMeta: (meta) => {
                debugSnapshotMeta = meta;
              },
              onProfileRequestsUpdateCaptured: (snapshot) => {
                capturedAcceptSnapshotRef.current = snapshot;
              },
            }
          : {}),
      });
      setShowRevealOwnConfirmModal(false);
    } catch (err: unknown) {
      console.error('Gerçek profil açma hatası:', err);
      const fbCode = (err as { code?: string })?.code || '';
      const rawMsg = (err as Error)?.message || '';
      const isPermissionErr =
        fbCode === 'permission-denied' || rawMsg.toLowerCase().includes('permission');
      const capturedAcceptSnapshot = capturedAcceptSnapshotRef.current;
      let permissionUserMessage =
        'Profil açılamadı. Karşı taraf sizi engellemiş, hesabını silmiş veya sohbete izin verilmiyor olabilir.';
      if (isPermissionErr) {
        try {
          const partnerUidForDiag =
            chat.participantIds?.find((id) => id !== currentUser.uid) || partnerId || '';
          const selfPrivRef = doc(db, 'user_private', currentUser.uid);
          const selfPrivPromise = getDocFromServer(selfPrivRef).catch(() => getDoc(selfPrivRef));

          const [selfPrivSnap, selfUserSnap, partnerUserSnap] = await Promise.all([
            selfPrivPromise.catch(() => null),
            import.meta.env.DEV
              ? getDocFromServer(doc(db, 'users', currentUser.uid))
                  .catch(() => getDoc(doc(db, 'users', currentUser.uid)))
                  .catch(() => null)
              : Promise.resolve(null),
            import.meta.env.DEV && partnerUidForDiag
              ? getDocFromServer(doc(db, 'users', partnerUidForDiag))
                  .catch(() => getDoc(doc(db, 'users', partnerUidForDiag)))
                  .catch(() => null)
              : Promise.resolve(null),
          ]);

          const selfPrivData = selfPrivSnap?.data() as Partial<UserPrivate> | undefined;
          const termsVersionMatch = selfPrivData?.termsAcceptedVersion === CURRENT_TERMS_VERSION;
          const termsAtValid =
            typeof selfPrivData?.termsAcceptedAt === 'string' &&
            ISO_TIMESTAMP_REGEX.test(selfPrivData.termsAcceptedAt);
          const serverTermsValid = hasAcceptedCurrentTerms(selfPrivData);
          const selfDeleting = selfPrivData?.deletionInProgress === true;

          if (selfDeleting) {
            permissionUserMessage =
              'Hesabınız silme sürecinde olduğu için profil açma işlemi yapılamıyor.';
          } else if (!serverTermsValid) {
            permissionUserMessage =
              'Güncel Kullanım Şartları onayınız sunucuda doğrulanamadı. Lütfen sayfayı yenileyip şartları onayladıktan sonra tekrar deneyin.';
          }

          if (import.meta.env.DEV) {
            debugSnapshotMeta.selfUserExists = Boolean(selfUserSnap?.exists());
            debugSnapshotMeta.partnerUserExists = Boolean(partnerUserSnap?.exists());
            debugSnapshotMeta.selfPrivExists = Boolean(selfPrivSnap?.exists());
            debugSnapshotMeta.selfPrivDeletionInProgress = selfDeleting;
            debugSnapshotMeta.selfPrivBlocksPartner = Array.isArray(selfPrivData?.blockedUserIds)
              ? (selfPrivData?.blockedUserIds as string[]).includes(partnerUidForDiag)
              : false;
            debugSnapshotMeta.selfPrivTermsVersionMatch = termsVersionMatch;
            debugSnapshotMeta.selfPrivTermsAtValid = termsAtValid;
          }
        } catch {
          // Ek teşhis okunamazsa mevcut özetle devam et
        }
        if (import.meta.env.DEV) {
          console.error('DEV Profil Açma İzin Teşhisi:', {
            ...debugSnapshotMeta,
            errorCode: fbCode || null,
            afterRevealedByKeysCount: capturedAcceptSnapshot?.afterRevealedBy
              ? Object.keys(capturedAcceptSnapshot.afterRevealedBy).length
              : 0,
            afterRevealAtKeysCount: capturedAcceptSnapshot?.afterRevealAt
              ? Object.keys(capturedAcceptSnapshot.afterRevealAt).length
              : 0,
            afterRequestsKeysCount: capturedAcceptSnapshot?.afterKeys.length ?? 0,
          });
        }
        try {
          handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      if (import.meta.env.DEV && (requirePendingRequest || capturedAcceptSnapshot)) {
        setProfileResponseDiagnostics({
          ...debugSnapshotMeta,
          errorCode: fbCode || null,
        });
        if (capturedAcceptSnapshot) {
          setDevAcceptPayloadSnapshot(capturedAcceptSnapshot);
        }
      }
      setVisibilityActionError(
        isPermissionErr
          ? permissionUserMessage
          : rawMsg || 'Profiliniz açılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.'
      );
    } finally {
      setIsSubmittingReveal(false);
    }
  };

  // Akış B: "Profilini Görmek İstiyorum" — Yalnızca anonim mesajı alan kişinin sohbeti başlatandan profil görme isteği istemesi
  const handleSendProfileViewRequest = async () => {
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !partnerId ||
      !canUseMutualProfileVisibility ||
      isCurrentUserStarter ||
      !isPartnerAnonymous ||
      (myProfileRequest && myProfileRequest.status !== 'rejected') ||
      isSendingProfileRequest
    ) {
      return;
    }

    setIsSendingProfileRequest(true);
    setVisibilityActionError(null);
    const uid = currentUser.uid;
    const nowIso = new Date().toISOString();
    const chatRef = doc(db, 'chats', chat.id);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(chatRef);
        if (!snap.exists()) {
          throw new Error('Sohbet belgesi bulunamadı.');
        }
        const data = snap.data() as Chat;
        if (data.status === 'closed') {
          throw new Error('Kapatılmış sohbette profil isteği gönderilemez.');
        }
        if (Array.isArray(data.blockedByUserIds) && data.blockedByUserIds.length > 0) {
          throw new Error('Engellenmiş sohbette profil isteği gönderilemez.');
        }
        if (!data.starterUserId || data.starterUserId === uid) {
          throw new Error('Sohbeti başlatan kişi profil görme isteği gönderemez.');
        }
        const targetUid = data.participantIds?.find((id) => id !== uid);
        if (!targetUid || targetUid !== data.starterUserId) {
          throw new Error('Karşı taraf bilgisi bulunamadı.');
        }
        if (data.profileRevealedBy?.[targetUid] === true) {
          throw new Error('Karşı tarafın profili bu sohbette zaten açık.');
        }
        const existingMyReq = data.profileRequests?.[uid];
        if (existingMyReq && existingMyReq.status !== 'rejected') {
          if (existingMyReq.status === 'pending') {
            throw new Error('Bu sohbette zaten beklemede olan bir profil görme isteğiniz bulunuyor.');
          }
          if (existingMyReq.status === 'accepted') {
            throw new Error('Profil görme isteğiniz zaten kabul edilmiş.');
          }
          throw new Error('Bu sohbette zaten bir profil görme isteğiniz bulunuyor.');
        }
        const nextRequests: Record<string, unknown> = {};
        if (data.profileRequests?.[targetUid]) {
          nextRequests[targetUid] = data.profileRequests[targetUid];
        }
        nextRequests[uid] = {
          requesterUid: uid,
          targetUid,
          status: 'pending',
          createdAt: nowIso,
        };
        tx.update(chatRef, {
          profileRequests: nextRequests,
        });
      });
    } catch (err: unknown) {
      console.error('Profil görme isteği hatası:', err);
      const fbCode = (err as { code?: string })?.code || '';
      const rawMsg = (err as Error)?.message || '';
      const isPermissionErr =
        fbCode === 'permission-denied' || rawMsg.toLowerCase().includes('permission');
      if (isPermissionErr) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      setVisibilityActionError(
        isPermissionErr
          ? 'Profil görme isteği güvenlik kuralları veya yetki nedeniyle gönderilemedi.'
          : rawMsg || 'Profil görme isteği gönderilemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsSendingProfileRequest(false);
    }
  };

  // Ödüllü Video Reklam (Buton 1): Yalnızca sohbeti başlatan kullanıcının "Gerçek Profilimi Aç" işlemi
  const handleRewardedRevealOwnProfile = async () => {
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !canUseMutualProfileVisibility ||
      !isCurrentUserStarter ||
      !isAmIAnonymousToPartner ||
      isSubmittingReveal ||
      isRespondingRequest ||
      activeRewardedAction !== null
    ) {
      return;
    }

    const targetChatId = chat.id;
    setVisibilityActionError(null);
    setActiveRewardedAction('reveal_own_profile');

    try {
      const adResult = await runRewardedVideoAdForAction('reveal_own_profile');
      if (!isMountedRef.current || latestChatRef.current?.id !== targetChatId) {
        return;
      }

      if (!adResult.earned) {
        setVisibilityActionError(
          adResult.errorMessage ||
            'Ödüllü video reklam tamamlanmadığı için gerçek profil açma işlemi yapılmadı.'
        );
        return;
      }

      await handleConfirmRevealOwnProfile();
    } finally {
      if (isMountedRef.current) {
        setActiveRewardedAction((prev) => (prev === 'reveal_own_profile' ? null : prev));
      }
    }
  };

  // Ödüllü Video Reklam (Buton 2): Yalnızca anonim mesajı alan kullanıcının "Profilini Görmek İstiyorum" isteği
  const handleRewardedSendProfileViewRequest = async () => {
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !partnerId ||
      !canUseMutualProfileVisibility ||
      isCurrentUserStarter ||
      !isPartnerAnonymous ||
      (myProfileRequest && myProfileRequest.status !== 'rejected') ||
      isSendingProfileRequest ||
      activeRewardedAction !== null
    ) {
      return;
    }

    const targetChatId = chat.id;
    setVisibilityActionError(null);
    setActiveRewardedAction('request_partner_profile');

    try {
      const adResult = await runRewardedVideoAdForAction('request_partner_profile');
      if (!isMountedRef.current || latestChatRef.current?.id !== targetChatId) {
        return;
      }

      if (!adResult.earned) {
        setVisibilityActionError(
          adResult.errorMessage ||
            'Ödüllü video reklam tamamlanmadığı için profil görme isteği gönderilmedi.'
        );
        return;
      }

      await handleSendProfileViewRequest();
    } finally {
      if (isMountedRef.current) {
        setActiveRewardedAction((prev) => (prev === 'request_partner_profile' ? null : prev));
      }
    }
  };

  // Gelen profil görme isteğine sohbeti başlatan kullanıcının "Reddet" yanıtı
  const handleRejectProfileRequest = async () => {
    if (
      !currentUser?.uid ||
      !chat?.id ||
      !canUseMutualProfileVisibility ||
      !isCurrentUserStarter ||
      isRespondingRequest ||
      isSubmittingReveal
    ) {
      return;
    }

    setIsRespondingRequest(true);
    setVisibilityActionError(null);
    setProfileResponseDiagnostics(null);
    setDevAcceptPayloadSnapshot(null);
    const uid = currentUser.uid;
    const nowIso = new Date().toISOString();
    const chatRef = doc(db, 'chats', chat.id);

    let debugSnapshotMeta: Record<string, unknown> = { decision: 'rejected' };

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(chatRef);
        if (!snap.exists()) {
          throw new Error('Sohbet belgesi bulunamadı.');
        }
        const data = snap.data() as Chat;
        debugSnapshotMeta = {
          decision: 'rejected',
          status: data.status ?? null,
          isAnonymousChat: data.isAnonymousChat === true,
          starterMatchesUid: data.starterUserId === uid,
          participantCount: Array.isArray(data.participantIds) ? data.participantIds.length : 0,
          participantsValid:
            Array.isArray(data.participantIds) &&
            data.participantIds.length === 2 &&
            data.participantIds[0] !== data.participantIds[1] &&
            data.participantIds.includes(uid) &&
            !data.participantIds.includes(ADMIN_UID),
          blockedByCount: Array.isArray(data.blockedByUserIds) ? data.blockedByUserIds.length : 0,
          isBlockedByMeInContext: isBlockedByMe,
          revealedByCaller: data.profileRevealedBy?.[uid] === true,
          revealedByKeysCount: data.profileRevealedBy ? Object.keys(data.profileRevealedBy).length : 0,
          revealAtKeysCount: data.profileRevealAt ? Object.keys(data.profileRevealAt).length : 0,
          profileRequestRoleKeys: Object.keys(data.profileRequests || {}).map((k) =>
            k === uid ? 'caller' : data.participantIds?.includes(k) ? 'other' : 'unknown'
          ),
        };
        if (data.status === 'closed') {
          throw new Error('Kapatılmış sohbette istek yanıtlanamaz.');
        }
        if (Array.isArray(data.blockedByUserIds) && data.blockedByUserIds.length > 0) {
          throw new Error('Engellenmiş sohbette istek yanıtlanamaz.');
        }
        if (data.isAnonymousChat !== true) {
          throw new Error('Bu sohbet anonim profil isteği desteklemiyor.');
        }
        if (!data.starterUserId || data.starterUserId !== uid) {
          throw new Error('Yalnızca sohbeti başlatan kişi profil görme isteğini yanıtlayabilir.');
        }
        if (data.profileRevealedBy?.[uid] === true) {
          throw new Error('Gerçek profiliniz bu sohbette zaten kalıcı olarak açık.');
        }
        const requesterUid = data.participantIds?.find((id) => id !== uid);
        if (!requesterUid) {
          throw new Error('İstek sahibi bulunamadı.');
        }
        const existingReq = data.profileRequests?.[requesterUid];
        debugSnapshotMeta.existingReqStatus = existingReq?.status ?? null;
        debugSnapshotMeta.existingReqCreatedAtType = typeof existingReq?.createdAt;
        debugSnapshotMeta.existingReqRequesterMatchesOther = existingReq?.requesterUid === requesterUid;
        debugSnapshotMeta.existingReqTargetMatchesCaller = existingReq?.targetUid === uid;
        debugSnapshotMeta.nowIsoValid =
          /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/.test(nowIso);
        if (
          !existingReq ||
          existingReq.requesterUid !== requesterUid ||
          existingReq.targetUid !== uid ||
          existingReq.status !== 'pending' ||
          typeof existingReq.createdAt !== 'string' ||
          !existingReq.createdAt
        ) {
          throw new Error('Yanıtlanacak bekleyen bir profil görme isteği bulunamadı.');
        }
        const nextRequests: Record<string, unknown> = {};
        if (
          data.profileRequests &&
          Object.prototype.hasOwnProperty.call(data.profileRequests, uid)
        ) {
          nextRequests[uid] = data.profileRequests[uid];
        }
        nextRequests[requesterUid] = {
          requesterUid: existingReq.requesterUid,
          targetUid: existingReq.targetUid,
          status: 'rejected',
          createdAt: existingReq.createdAt,
          respondedAt: nowIso,
        };

        debugSnapshotMeta.payloadKeys = ['profileRequests'];
        tx.update(chatRef, {
          profileRequests: nextRequests,
        });
      });
    } catch (err: unknown) {
      console.error('Profil isteği yanıtlama hatası:', err);
      const fbCode = (err as { code?: string })?.code || '';
      const rawMsg = (err as Error)?.message || '';
      const isPermissionErr =
        fbCode === 'permission-denied' || rawMsg.toLowerCase().includes('permission');
      let permissionUserMessage =
        'İstek yanıtlanamadı. Karşı taraf sizi engellemiş, hesabını silmiş veya bu sohbete izin verilmiyor olabilir.';
      if (isPermissionErr) {
        try {
          const partnerUidForDiag =
            chat.participantIds?.find((id) => id !== uid) || partnerId || '';
          const selfPrivRef = doc(db, 'user_private', uid);
          const [selfPrivSnap, selfUserSnap, partnerUserSnap] = await Promise.all([
            getDocFromServer(selfPrivRef)
              .catch(() => getDoc(selfPrivRef))
              .catch(() => null),
            import.meta.env.DEV
              ? getDocFromServer(doc(db, 'users', uid))
                  .catch(() => getDoc(doc(db, 'users', uid)))
                  .catch(() => null)
              : Promise.resolve(null),
            import.meta.env.DEV && partnerUidForDiag
              ? getDocFromServer(doc(db, 'users', partnerUidForDiag))
                  .catch(() => getDoc(doc(db, 'users', partnerUidForDiag)))
                  .catch(() => null)
              : Promise.resolve(null),
          ]);
          const selfPrivData = selfPrivSnap?.data() as Partial<UserPrivate> | undefined;
          const serverTermsValid = hasAcceptedCurrentTerms(selfPrivData);
          const selfDeleting = selfPrivData?.deletionInProgress === true;

          if (selfDeleting) {
            permissionUserMessage =
              'Hesabınız silme sürecinde olduğu için istek yanıtlanamıyor.';
          } else if (!serverTermsValid) {
            permissionUserMessage =
              'Güncel Kullanım Şartları onayınız sunucuda doğrulanamadı. Lütfen sayfayı yenileyip şartları onayladıktan sonra tekrar deneyin.';
          }

          if (import.meta.env.DEV) {
            debugSnapshotMeta.selfUserExists = Boolean(selfUserSnap?.exists());
            debugSnapshotMeta.partnerUserExists = Boolean(partnerUserSnap?.exists());
            debugSnapshotMeta.selfPrivExists = Boolean(selfPrivSnap?.exists());
            debugSnapshotMeta.selfPrivDeletionInProgress = selfDeleting;
            debugSnapshotMeta.selfPrivBlocksPartner = Array.isArray(selfPrivData?.blockedUserIds)
              ? (selfPrivData?.blockedUserIds as string[]).includes(partnerUidForDiag)
              : false;
            debugSnapshotMeta.selfPrivTermsVersionMatch =
              selfPrivData?.termsAcceptedVersion === CURRENT_TERMS_VERSION;
            debugSnapshotMeta.selfPrivTermsAtValid =
              typeof selfPrivData?.termsAcceptedAt === 'string' &&
              ISO_TIMESTAMP_REGEX.test(selfPrivData.termsAcceptedAt);
          }
        } catch {
          // Ek teşhis okunamazsa mevcut özetle devam et
        }
        try {
          handleFirestoreError(err, OperationType.UPDATE, `chats/${chat.id}`);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      if (import.meta.env.DEV) {
        setProfileResponseDiagnostics({
          ...debugSnapshotMeta,
          errorCode: fbCode || null,
        });
      }
      setVisibilityActionError(
        isPermissionErr
          ? permissionUserMessage
          : rawMsg || 'İstek yanıtlanamadı. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsRespondingRequest(false);
    }
  };

  const permanentlyDeleteAdminChat = async (targetChatId: string) => {
    if (!isVerifiedAdmin || !currentUser?.uid || currentUser.uid !== ADMIN_UID) {
      throw new Error('Bu işlem yalnızca doğrulanmış yönetici hesabında kullanılabilir.');
    }

    const chatRef = doc(db, 'chats', targetChatId);
    const chatSnap = await getDoc(chatRef);
    if (!chatSnap.exists()) {
      throw new Error('Sohbet belgesi Firestore’da bulunamadı veya zaten silinmiş.');
    }

    const chatData = chatSnap.data() as Partial<Chat>;
    const isEligible =
      chatData.starterUserId === ADMIN_UID &&
      Array.isArray(chatData.participantIds) &&
      chatData.participantIds.includes(ADMIN_UID);

    if (!isEligible) {
      throw new Error('Yalnızca yönetici tarafından başlatılan sohbetler iki taraftan kalıcı silinebilir.');
    }

    // 1. Alt mesajları ve varsa tek seferlik fotoğraf payload/data belgelerini listele
    const msgsRef = collection(db, 'chats', targetChatId, 'messages');
    const msgsSnap = await getDocs(msgsRef);

    const deleteGroups: Array<Array<ReturnType<typeof doc>>> = msgsSnap.docs.map((mDoc) => {
      const mData = mDoc.data() as Record<string, unknown>;
      const msgRef = doc(db, 'chats', targetChatId, 'messages', mDoc.id);
      if (mData.type === 'photo' && mData.photoMode === 'once') {
        const payloadRef = doc(db, 'chats', targetChatId, 'messages', mDoc.id, 'payload', 'data');
        return [payloadRef, msgRef];
      }
      return [msgRef];
    });

    // 2. Firestore batch sınırını (500) aşmadan kontrollü parçalar hâlinde sil
    const MAX_BATCH_OPS = 400;
    let currentBatchRefs: Array<ReturnType<typeof doc>> = [];

    for (const group of deleteGroups) {
      if (group.length === 0) continue;
      if (currentBatchRefs.length > 0 && currentBatchRefs.length + group.length > MAX_BATCH_OPS) {
        const batch = writeBatch(db);
        currentBatchRefs.forEach((ref) => batch.delete(ref));
        await batch.commit();
        currentBatchRefs = [];
      }
      currentBatchRefs.push(...group);
    }

    if (currentBatchRefs.length > 0) {
      const batch = writeBatch(db);
      currentBatchRefs.forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    // 3. Alt mesajların tamamen silindiğini doğrula; mesaj kalmışsa üst sohbet belgesini SİLME
    const remainingMsgsSnap = await getDocs(msgsRef);
    if (!remainingMsgsSnap.empty) {
      throw new Error(
        `Sohbette ${remainingMsgsSnap.size} mesaj silinemediği için sohbet belgesi korunmuştur. Lütfen tekrar deneyin.`
      );
    }

    // 4. Tüm alt belgeler temizlendikten sonra sohbet belgesini kalıcı olarak sil
    await deleteDoc(chatRef);
  };

  const confirmDeleteChatFromRoom = async () => {
    if (isDeletingChat || isAdminInitiatedChat) return;
    setIsDeletingChat(true);
    setDeleteChatError(null);
    try {
      if (isPermanentAdminDelete) {
        if (
          !isVerifiedAdmin ||
          !chat ||
          chat.starterUserId !== ADMIN_UID ||
          !Array.isArray(chat.participantIds) ||
          !chat.participantIds.includes(ADMIN_UID)
        ) {
          throw new Error('Bu sohbet için iki taraftan kalıcı silme yetkisi doğrulanamadı.');
        }
        await permanentlyDeleteAdminChat(chatId);
      } else if (!isPendingChat) {
        await hideChat(chatId);
      }
      setShowDeleteConfirm(false);
      onBack();
    } catch (err: unknown) {
      console.error('Sohbet silinirken hata:', err);
      const rawMsg = (err as Error)?.message || '';
      const fbCode = (err as { code?: string })?.code || '';
      setDeleteChatError(
        isPermanentAdminDelete && fbCode === 'permission-denied'
          ? 'Yetki hatası nedeniyle sohbet ve mesajlar kalıcı olarak silinemedi. Lütfen yönetici oturumunuzu kontrol edip tekrar deneyin.'
          : rawMsg || 'Sohbet silinemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsDeletingChat(false);
    }
  };

  const getMessagePreviewText = (m: Pick<Message, 'type' | 'photoMode' | 'content'>): string => {
    if (m.type === 'photo') {
      return m.photoMode === 'once' ? '🔒 Tek Seferlik Fotoğraf' : '📷 Fotoğraf';
    }
    if (
      m.type === 'audio' ||
      (m.type as string) === 'voice' ||
      m.content?.startsWith('data:audio/')
    ) {
      return '🎤 Sesli Mesaj';
    }
    return (m.content || '').slice(0, 80);
  };

  const getMessageTypeLabel = (msg: Message): string => {
    if (msg.type === 'photo') {
      return msg.photoMode === 'once' ? 'Tek Seferlik Fotoğraf' : 'Fotoğraf';
    }
    if (
      msg.type === 'audio' ||
      (msg.type as string) === 'voice' ||
      msg.content?.startsWith('data:audio/')
    ) {
      return 'Sesli Mesaj';
    }
    return 'Metin Mesajı';
  };

  // Benden Sil: Yalnızca gönderen kullanıcının kendi ekranından gizler;
  // ortak sohbet önizlemesini (lastMessage) ve karşı tarafın görünümünü değiştirmez.
  const handleDeleteMessageForMe = async (msg: Message) => {
    if (!currentUser || !chatId) return;
    if (msg.senderId !== currentUser.uid) return;
    if (deletingMessageId) return;

    if (isChatClosed) {
      setMessageDeleteError('Kapatılan sohbetlerde mesaj gizlenemez.');
      return;
    }

    setDeletingMessageId(msg.id);
    setMessageDeleteError(null);
    const hiddenAtIso = new Date().toISOString();
    const msgPath = `chats/${chatId}/messages/${msg.id}`;

    try {
      const msgRef = doc(db, 'chats', chatId, 'messages', msg.id);
      await updateDoc(msgRef, {
        hiddenForSender: true,
        hiddenForSenderAt: hiddenAtIso,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                hiddenForSender: true,
                hiddenForSenderAt: hiddenAtIso,
              }
            : m
        )
      );

      if (photoViewerState?.messageId === msg.id) {
        setPhotoViewerState(null);
      }
      setMessageMenuTarget(null);
    } catch (err: unknown) {
      console.error('Benden Sil işlemi başarısız:', err);
      const errMessage = (err as Error)?.message || '';
      if (errMessage.toLowerCase().includes('permission')) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, msgPath);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      setMessageDeleteError('Mesaj gizlenemedi. Lütfen tekrar deneyin.');
    } finally {
      setDeletingMessageId(null);
    }
  };

  // Her İki Taraftan Sil: Gönderenin kendi mesajını her iki kullanıcıdan kalıcı olarak siler.
  // Açılmamış tek seferlik fotoğraflarda payload/data belgesini aynı writeBatch içinde temizler;
  // son mesaj silindiyse chats/{chatId} son mesaj önizlemesini atomik olarak günceller.
  const handleDeleteMessageForEveryone = async (msg: Message) => {
    if (!currentUser || !chatId) return;
    if (msg.senderId !== currentUser.uid) return;
    if (deletingMessageId) return;

    if (isChatClosed) {
      setMessageDeleteError('Kapatılan sohbetlerde mesaj silinemez.');
      return;
    }

    setDeletingMessageId(msg.id);
    setMessageDeleteError(null);
    const msgPath = `chats/${chatId}/messages/${msg.id}`;

    try {
      const chatDocRef = doc(db, 'chats', chatId);
      const msgRef = doc(db, 'chats', chatId, 'messages', msg.id);
      const payloadRef = doc(db, 'chats', chatId, 'messages', msg.id, 'payload', 'data');

      const [freshMsgSnap, freshChatSnap, allMsgsSnap] = await Promise.all([
        getDoc(msgRef),
        getDoc(chatDocRef),
        getDocs(collection(db, 'chats', chatId, 'messages')),
      ]);

      if (!freshMsgSnap.exists()) {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        if (photoViewerState?.messageId === msg.id) {
          setPhotoViewerState(null);
        }
        setConfirmDeleteEveryoneTarget(null);
        setMessageMenuTarget(null);
        return;
      }

      const freshMsgData = freshMsgSnap.data();
      const isOncePhoto =
        freshMsgData.type === 'photo' && freshMsgData.photoMode === 'once';
      const shouldDeletePayload =
        isOncePhoto && freshMsgData.onceState === 'unopened';

      const remainingDocs = allMsgsSnap.docs
        .filter((d) => d.id !== msg.id)
        .map((d) => {
          const dData = d.data();
          const rawContent = (dData.content as string) || (dData.audioUrl as string) || '';
          const rawType = (dData.type as string) || '';
          const detectedType: Message['type'] =
            rawType === 'photo'
              ? 'photo'
              : rawType === 'audio' || rawType === 'voice' || rawContent.startsWith('data:audio/')
              ? 'audio'
              : 'text';
          return {
            id: d.id,
            senderId: (dData.senderId as string) || '',
            type: detectedType,
            photoMode: (dData.photoMode as PhotoViewMode | undefined),
            content: rawContent,
            createdAt: (dData.createdAt as string) || '',
          };
        })
        .sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return ta - tb;
        });

      const newestRemaining =
        remainingDocs.length > 0 ? remainingDocs[remainingDocs.length - 1] : null;
      const freshChatData = freshChatSnap.exists()
        ? (freshChatSnap.data() as Chat)
        : chat;
      const deletedCreatedMs = freshMsgData.createdAt
        ? new Date(freshMsgData.createdAt as string).getTime()
        : 0;
      const newestRemainingMs = newestRemaining?.createdAt
        ? new Date(newestRemaining.createdAt).getTime()
        : 0;

      const isLastMessageInChat =
        freshChatSnap.exists() &&
        (freshChatData?.lastMessageId === msg.id ||
          (!freshChatData?.lastMessageId && deletedCreatedMs >= newestRemainingMs));

      const chatPreviewUpdate = isLastMessageInChat
        ? newestRemaining
          ? {
              lastMessage: getMessagePreviewText(newestRemaining),
              lastMessageTime:
                newestRemaining.createdAt ||
                freshChatData?.createdAt ||
                new Date().toISOString(),
              lastSenderId: newestRemaining.senderId,
              lastMessageId: newestRemaining.id,
            }
          : {
              lastMessage: '',
              lastMessageTime: freshChatData?.createdAt || new Date().toISOString(),
              lastSenderId: '',
              lastMessageId: '',
            }
        : null;

      const commitDeletionBatch = async (includePayloadDelete: boolean) => {
        const batch = writeBatch(db);
        if (includePayloadDelete) {
          batch.delete(payloadRef);
        }
        batch.delete(msgRef);
        if (chatPreviewUpdate) {
          batch.update(chatDocRef, chatPreviewUpdate);
        }
        await batch.commit();
      };

      try {
        await commitDeletionBatch(shouldDeletePayload);
      } catch (batchErr: unknown) {
        // Eşzamanlı fotoğraf açma ve silme yarış durumu:
        // Gönderen silerken alıcı tam o anda fotoğrafı açtıysa payload/data silinmiş ve onceState 'viewed' olmuş olabilir.
        if (shouldDeletePayload) {
          const recheckSnap = await getDoc(msgRef);
          if (!recheckSnap.exists()) {
            // Mesaj zaten silinmiş
          } else if (recheckSnap.data()?.onceState === 'viewed') {
            await commitDeletionBatch(false);
          } else {
            throw batchErr;
          }
        } else {
          throw batchErr;
        }
      }

      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      if (photoViewerState?.messageId === msg.id) {
        setPhotoViewerState(null);
      }
      setConfirmDeleteEveryoneTarget(null);
      setMessageMenuTarget(null);
    } catch (err: unknown) {
      console.error('Her İki Taraftan Sil işlemi başarısız:', err);
      const errMessage = (err as Error)?.message || '';
      if (errMessage.toLowerCase().includes('permission')) {
        try {
          handleFirestoreError(err, OperationType.DELETE, msgPath);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
      }
      setMessageDeleteError('Mesaj silinemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setDeletingMessageId(null);
    }
  };

  const canReactToMessages = Boolean(
    currentUser?.uid &&
      chatId &&
      !isPendingChat &&
      !isInputDisabled &&
      !isPartnerDeleted
  );

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartPosRef.current = null;
  };

  const openReactionPickerForMessage = (
    msg: Message,
    bubbleEl: HTMLElement | null
  ) => {
    if (!canReactToMessages) return;
    const rawRect = bubbleEl?.getBoundingClientRect();
    const anchorRect: ReactionAnchorRect = rawRect
      ? {
          top: rawRect.top,
          bottom: rawRect.bottom,
          left: rawRect.left,
          right: rawRect.right,
          width: rawRect.width,
          height: rawRect.height,
        }
      : {
          top: window.innerHeight / 2,
          bottom: window.innerHeight / 2 + 40,
          left: 24,
          right: window.innerWidth - 24,
          width: window.innerWidth - 48,
          height: 40,
        };
    setReactionDetailsTarget(null);
    setReactionPickerState({
      messageId: msg.id,
      anchorRect,
      isMe: msg.senderId === currentUser?.uid,
    });
  };

  const canSwipeToReply = Boolean(
    currentUser?.uid &&
      chatId &&
      !isPendingChat &&
      !isInputDisabled &&
      !isPartnerDeleted
  );

  const resetSwipeVisuals = (messageId: string) => {
    const rowEl = swipeBubbleRowRefs.current.get(messageId);
    if (rowEl) {
      rowEl.style.transition = '';
      rowEl.style.transform = '';
    }
    const iconEl = swipeIconRefs.current.get(messageId);
    if (iconEl) {
      iconEl.style.transition = '';
      iconEl.style.opacity = '0';
      iconEl.style.transform = '';
    }
  };

  const clearActiveSwipeGesture = (shouldEvaluateTrigger: boolean) => {
    const gesture = swipeGestureRef.current;
    if (!gesture) return;
    swipeGestureRef.current = null;

    if (gesture.engaged) {
      if (gesture.bubbleEl) {
        try {
          if (gesture.bubbleEl.hasPointerCapture(gesture.pointerId)) {
            gesture.bubbleEl.releasePointerCapture(gesture.pointerId);
          }
        } catch {
          // Pointer capture serbest bırakılamazsa sessizce geç
        }
      }
      resetSwipeVisuals(gesture.message.id);

      if (
        shouldEvaluateTrigger &&
        gesture.currentOffset >= SWIPE_REPLY_TRIGGER_THRESHOLD_PX &&
        canSwipeToReply
      ) {
        setReactionPickerState(null);
        setReplyTargetMessage(gesture.message);
        window.setTimeout(() => {
          textInputRef.current?.focus();
        }, 40);
      }

      window.setTimeout(() => {
        swipeTriggeredRef.current = false;
      }, 120);
    }
  };

  const handleJumpToRepliedMessage = (targetMessageId: string) => {
    if (!targetMessageId) return;
    const existsInVisible = visibleMessages.some((m) => m.id === targetMessageId);
    const targetRow = messageRowRefs.current.get(targetMessageId);

    if (!existsInVisible || !targetRow) {
      setReplyJumpNotice('Yanıtlanan orijinal mesaj artık sohbet geçmişinde yer almıyor.');
      if (replyJumpNoticeTimeoutRef.current !== null) {
        window.clearTimeout(replyJumpNoticeTimeoutRef.current);
      }
      replyJumpNoticeTimeoutRef.current = window.setTimeout(() => {
        setReplyJumpNotice(null);
        replyJumpNoticeTimeoutRef.current = null;
      }, 2600);
      return;
    }

    targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedReplyMessageId(targetMessageId);
    if (highlightTimeoutRef.current !== null) {
      window.clearTimeout(highlightTimeoutRef.current);
    }
    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedReplyMessageId((prev) => (prev === targetMessageId ? null : prev));
      highlightTimeoutRef.current = null;
    }, 1600);
  };

  const handleBubblePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    msg: Message
  ) => {
    if (!canReactToMessages && !canSwipeToReply) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const targetEl = e.target as HTMLElement | null;
    if (targetEl && targetEl.closest('input[type="range"]')) {
      return;
    }

    const bubbleEl = e.currentTarget;

    if (canSwipeToReply) {
      swipeTriggeredRef.current = false;
      swipeGestureRef.current = {
        message: msg,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        engaged: false,
        currentOffset: 0,
        bubbleEl,
      };
    }

    if (!canReactToMessages) return;

    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    longPressStartPosRef.current = { x: e.clientX, y: e.clientY };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      longPressStartPosRef.current = null;
      clearActiveSwipeGesture(false);
      openReactionPickerForMessage(msg, bubbleEl);
    }, 420);
  };

  const handleBubblePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current !== null && longPressStartPosRef.current) {
      const ldx = e.clientX - longPressStartPosRef.current.x;
      const ldy = e.clientY - longPressStartPosRef.current.y;
      if (Math.hypot(ldx, ldy) > 10) {
        clearLongPressTimer();
      }
    }

    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId || !canSwipeToReply) return;
    if (longPressTriggeredRef.current) {
      clearActiveSwipeGesture(false);
      return;
    }

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (!gesture.engaged) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        swipeGestureRef.current = null;
        return;
      }
      if (dx >= SWIPE_REPLY_LOCK_DISTANCE_PX && dx > Math.abs(dy) * 1.25) {
        gesture.engaged = true;
        swipeTriggeredRef.current = true;
        clearLongPressTimer();
        if (window.getSelection()?.toString()) {
          window.getSelection()?.removeAllRanges();
        }
        if (gesture.bubbleEl) {
          try {
            gesture.bubbleEl.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture desteklenmiyorsa devam et
          }
        }
        const rowEl = swipeBubbleRowRefs.current.get(gesture.message.id);
        if (rowEl) {
          rowEl.style.transition = 'none';
        }
        const iconEl = swipeIconRefs.current.get(gesture.message.id);
        if (iconEl) {
          iconEl.style.transition = 'none';
        }
      } else {
        return;
      }
    }

    const offset = computeSwipeReplyOffset(dx);
    gesture.currentOffset = offset;

    const rowEl = swipeBubbleRowRefs.current.get(gesture.message.id);
    if (rowEl) {
      rowEl.style.transform = `translateX(${offset}px)`;
    }

    const iconEl = swipeIconRefs.current.get(gesture.message.id);
    if (iconEl) {
      const progress = Math.min(1, offset / SWIPE_REPLY_TRIGGER_THRESHOLD_PX);
      iconEl.style.opacity = String(progress);
      iconEl.style.transform = `scale(${0.65 + progress * 0.35})`;
    }
  };

  const handleBubblePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    if (longPressTriggeredRef.current) {
      window.setTimeout(() => {
        longPressTriggeredRef.current = false;
      }, 120);
    }
    if (swipeGestureRef.current?.pointerId === e.pointerId) {
      clearActiveSwipeGesture(true);
    }
  };

  const handleBubblePointerEnd = (e?: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    if (longPressTriggeredRef.current) {
      window.setTimeout(() => {
        longPressTriggeredRef.current = false;
      }, 120);
    }
    if (
      swipeGestureRef.current &&
      (!e || swipeGestureRef.current.pointerId === e.pointerId)
    ) {
      if (e?.type === 'pointerleave' && swipeGestureRef.current.engaged) {
        return;
      }
      clearActiveSwipeGesture(false);
    }
  };

  const handleBubbleContextMenu = (
    e: React.MouseEvent<HTMLDivElement>,
    msg: Message
  ) => {
    if (!canReactToMessages) return;
    e.preventDefault();
    const bubbleEl = e.currentTarget;
    clearLongPressTimer();
    clearActiveSwipeGesture(false);
    openReactionPickerForMessage(msg, bubbleEl);
  };

  const handleToggleMessageReaction = async (
    msg: Message,
    emoji: MessageReactionEmoji
  ) => {
    const uid = currentUser?.uid;
    if (!uid || !chatId || isPendingChat || isInputDisabled || isPartnerDeleted) return;
    if (updatingReactionMessageId === msg.id) return;

    setReactionPickerState(null);

    if (inFlightMessageIdsRef.current.has(msg.id)) {
      setSendError('Mesaj henüz sunucuya iletiliyor, lütfen bir saniye sonra tekrar deneyin.');
      return;
    }

    const nowIso = new Date().toISOString();
    const prevReactions = msg.reactions;
    const { nextReactions, action } = applyReactionToggle(
      prevReactions,
      uid,
      emoji,
      nowIso
    );

    if (
      action === 'removed' &&
      reactionDetailsTarget?.messageId === msg.id
    ) {
      setReactionDetailsTarget(null);
    }

    setUpdatingReactionMessageId(msg.id);
    setSendError(null);
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, reactions: nextReactions } : m))
    );

    const msgPath = `chats/${chatId}/messages/${msg.id}`;
    try {
      const msgRef = doc(db, 'chats', chatId, 'messages', msg.id);
      await updateDoc(msgRef, {
        [`reactions.${uid}`]:
          action === 'removed'
            ? deleteField()
            : { emoji, updatedAt: nowIso },
      });
    } catch (err: unknown) {
      console.error('Mesaj tepkisi güncellenemedi:', err);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: prevReactions } : m))
      );
      const errCode = (err as { code?: string })?.code || '';
      const errMessage = (err as Error)?.message || '';
      const isPermissionErr =
        errCode === 'permission-denied' ||
        errMessage.toLowerCase().includes('permission');

      if (isPermissionErr) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, msgPath);
        } catch {
          // Yapısal Firestore hata bilgisi loglandı
        }
        setSendError(
          'Tepki izni reddedildi: Firestore güvenlik kuralları canlı veritabanında güncel olmayabilir.'
        );
      } else if (errCode === 'not-found') {
        setSendError('Mesaj henüz sunucuya ulaşmadı, lütfen tekrar deneyin.');
      } else {
        setSendError('Tepki güncellenemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
      }
    } finally {
      if (isMountedRef.current) {
        setUpdatingReactionMessageId((prev) => (prev === msg.id ? null : prev));
      }
    }
  };

  // Gönderdiğim mesajın alıcı tarafından gerçekten okunup okunmadığını doğrula
  // Yalnızca kullanıcının kendi ayarı açıkken ve karşı taraf okundu bilgisi göndermişse (readAt / status: 'read') true döner
  const isMessageRead = (msg: Message): boolean => {
    // Kullanıcının kendi "Mesaj Görüldü Bilgisi" ayarı kapalıysa okundu bilgisini gösterme
    if (!showReadReceipts) return false;

    // 1. Doğrudan Firestore mesaj belgesinde readAt zaman damgası varsa (alıcı ayarı açıkken sohbeti açtığında güncellenir)
    if (Boolean(msg.readAt)) return true;

    // 2. Doğrudan Firestore mesaj belgesindeki status alanının 'read' olması
    if (msg.status === 'read') return true;

    return false;
  };

  // Gönderdiğim mesajın alıcıya ulaşıp ulaşmadığını doğrula (ulaştığında çift tik ✓✓)
  const isMessageDelivered = (msg: Message): boolean => {
    // Okunmuş bir mesaj zaten önceden teslim edilmiştir
    if (isMessageRead(msg)) return true;

    // 1. Doğrudan Firestore'da 'delivered' veya 'read' olarak teyit edildiyse (okundu bilgisi kapalı olsa bile teslim tiki görünür)
    if (msg.status === 'delivered' || msg.status === 'read' || Boolean(msg.readAt)) return true;

    // 2. Karşı taraf şu an çevrimiçiyse (anlık dinleyici üzerinden cihaza ulaştı)
    if (partner && isUserOnline(partner)) return true;

    // 3. Karşı taraf mesaj gönderildikten sonra uygulamada aktif olduysa (cihazına ulaşmıştır)
    if (partner?.lastSeen && msg.createdAt) {
      const partnerSeenTime = new Date(partner.lastSeen).getTime();
      const msgTime = new Date(msg.createdAt).getTime();
      if (partnerSeenTime >= msgTime) return true;
    }

    return false;
  };

  // Okunan mesaj grubunun yalnızca en son mesajının altında tek bir "✓✓ Okundu" göstergesi görünmesini sağla
  const shouldShowReadIndicator = (msg: Message, index: number): boolean => {
    // 1. Yalnızca benim gönderdiğim mesajlar için geçerlidir
    if (msg.senderId !== currentUser?.uid) return false;

    // 2. Mesaj okunmamışsa kesinlikle okundu göstergesi gösterilmez
    if (!isMessageRead(msg)) return false;

    // 3. Bu mesajdan sonra gelen ilk görünür mesajı kontrol et
    const nextMsg = visibleMessages[index + 1];

    // a) Bu mesajdan sonra başka mesaj yoksa -> Sohbetin en son mesajıdır, göstergeyi göster
    if (!nextMsg) return true;

    // b) Sonraki mesaj karşı tarafa aitse -> Benim bu konuşma turumdaki son mesajdır, göstergeyi göster
    if (nextMsg.senderId !== currentUser?.uid) return true;

    // c) Sonraki mesaj bana ait ama henüz okunmamışsa -> Okunmuş olan grubun son mesajı budur, göstergeyi göster
    if (!isMessageRead(nextMsg)) return true;

    // d) Sonraki mesaj da bana ait ve o da okunmuşsa -> Aynı okuma grubunun ara mesajıdır, göstergeyi gösterme
    return false;
  };

  const formatMessageTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    } catch {
      return '';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#072a60] dark:bg-slate-950 overflow-hidden relative">
      {/* Temiz Fethiye Arka Plan Fotoğrafı */}
      <img
        src="/assets/aistudio/file_000000007aa08246b45eee6a5d877b55_d3ab58ab.png"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none z-0"
      />
      <div className="hidden dark:block absolute inset-0 bg-slate-950/55 pointer-events-none z-0" />

      {/* Top Chat Bar */}
      <header className="relative h-16 px-3.5 flex items-center justify-between flex-shrink-0 z-30 bg-[#072a60] dark:bg-slate-950 shadow-sm">
        <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
          <img
            src={HORIZONTAL_SCENERY_SRC}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#041d4a]/80 via-[#041d4a]/45 to-[#041d4a]/25 dark:from-slate-950/85 dark:via-slate-950/60 dark:to-slate-950/65" />
        </div>

        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Geri"
            className="p-1.5 -ml-1 rounded-full text-white hover:bg-white/15 transition-colors cursor-pointer flex-shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <AvatarIcon
            iconName={
              isPartnerAnonymous
                ? partnerAnonIdentity?.avatarIcon || chat?.starterAnonAvatarIcon || 'Ghost'
                : partner?.avatarIcon || 'Waves'
            }
            photoUrl={isPartnerAnonymous ? undefined : partner?.photoUrl}
            colorName={
              isPartnerAnonymous
                ? partnerAnonIdentity?.avatarColor || chat?.starterAnonAvatarColor || 'Turkuaz Ölüdeniz'
                : partner?.avatarColor
            }
            size="md"
            shape="circle"
            disableEnlarge={isPartnerAnonymous || isPartnerProfileLoading}
            isAdminBadge={isAdminInitiatedChat}
            showOnlineStatus={!isChatClosed && !isAdminInitiatedChat && !isPartnerAnonymous && !isPartnerProfileLoading}
            isOnline={!isChatClosed && !isAdminInitiatedChat && !isPartnerAnonymous && isUserOnline(partner)}
            isGhostMode={isPartnerAnonymous ? false : partner?.isGhostMode}
            className={
              isAdminInitiatedChat
                ? '[&>div]:w-10 [&>div]:h-10'
                : '[&>div]:w-10 [&>div]:h-10 [&>div]:border-2 [&>div]:border-white shadow-sm'
            }
          />

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {isAdminInitiatedChat ? (
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-black text-[15px] leading-tight tracking-wide text-amber-300 drop-shadow-xs truncate">
                    YÖNETİCİ
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-400/25 border border-amber-300/60 text-amber-200 text-[9.5px] font-extrabold uppercase tracking-wider flex-shrink-0">
                    Resmi
                  </span>
                </div>
              ) : isPartnerAnonymous ? (
                <span className="font-extrabold text-[15px] leading-tight text-left truncate drop-shadow-xs text-white cursor-default select-none">
                  {partnerHeaderAtName}
                </span>
              ) : isPartnerProfileLoading ? (
                <span
                  aria-label="Kullanıcı yükleniyor"
                  className="inline-block w-28 h-4 rounded-md bg-white/25 animate-pulse"
                />
              ) : (
                <button
                  type="button"
                  disabled={!partner}
                  onClick={() => {
                    if (partner) {
                      setShowPartnerProfile(true);
                    }
                  }}
                  className={`font-extrabold text-[15px] leading-tight text-left truncate drop-shadow-xs transition-colors ${
                    partner
                      ? 'text-white hover:text-cyan-200 hover:underline cursor-pointer'
                      : 'text-white/80 cursor-default'
                  }`}
                  title={partner ? 'Kullanıcı profilini görüntüle' : 'Bu hesap silinmiş'}
                >
                  {partnerHeaderAtName}
                </button>
              )}
              {!isAdminInitiatedChat && !isPartnerAnonymous && partner?.isGhostMode && !isChatClosed && (
                <span className="text-white/80 flex items-center gap-0.5 flex-shrink-0" title="Gizli Mod">
                  <EyeOff className="w-3 h-3" />
                </span>
              )}
            </div>
            <div className="text-[11px] font-medium leading-tight mt-0.5">
              {isAdminInitiatedChat ? (
                <span className="text-cyan-200/95">Yönetici Bilgilendirmesi</span>
              ) : isChatClosed ? (
                <span className="text-white/75">Sohbet kapalı</span>
              ) : isPartnerAnonymous ? (
                <span className="text-cyan-100/90">Sohbete özel anonim kimlik</span>
              ) : isPartnerProfileLoading ? (
                <span className="inline-block w-16 h-2.5 rounded bg-white/20 animate-pulse align-middle" />
              ) : (
                <span
                  className={
                    partner?.isGhostMode
                      ? 'text-white/80'
                      : isUserOnline(partner)
                      ? 'text-emerald-200'
                      : 'text-white/90'
                  }
                >
                  {partner?.isGhostMode ? 'Gizli' : isUserOnline(partner) ? 'Çevrimiçi' : 'Çevrimdışı'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right menu */}
        <div className="relative z-30 flex-shrink-0">
          <button
            type="button"
            disabled={isAdminInitiatedChat}
            onClick={() => {
              if (isAdminInitiatedChat) return;
              setShowMenu((prev) => !prev);
            }}
            aria-label="Sohbet seçenekleri"
            className={`p-2 rounded-full transition-colors ${
              isAdminInitiatedChat
                ? 'text-white/40 cursor-not-allowed'
                : 'text-white hover:bg-white/15 cursor-pointer'
            }`}
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {showMenu && !isAdminInitiatedChat && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowMenu(false)}
              />
              <div className="absolute right-0 top-11 w-64 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-[24px] shadow-[0_14px_35px_rgba(4,29,74,0.28)] border border-white/90 dark:border-slate-700 p-2 space-y-1.5 z-40 animate-in fade-in zoom-in-95 duration-150">
                {partnerId && !isChatClosed && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setShowReportModal(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-2xl text-left text-[13px] font-bold text-red-600 dark:text-rose-400 bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-5 h-5 text-red-600 dark:text-rose-400 flex-shrink-0" />
                    <span>Kullanıcıyı Şikâyet Et</span>
                  </button>
                )}
                {!isPartnerDeleted && (!isPartnerAdmin || isBlockedByMe) && (
                  <button
                    type="button"
                    onClick={handleBlockToggle}
                    className="w-full px-3.5 py-2.5 rounded-2xl text-left text-[13px] font-bold text-[#0b2545] dark:text-slate-100 bg-slate-100/85 hover:bg-slate-200/75 dark:bg-slate-800/85 dark:hover:bg-slate-800 flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <UserX className="w-5 h-5 text-[#0b2545] dark:text-cyan-300 flex-shrink-0" />
                    <span>{isBlockedByMe ? 'Engeli Kaldır' : 'Kullanıcıyı Engelle'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setDeleteChatError(null);
                    setShowDeleteConfirm(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-2xl text-left text-[13px] font-bold text-red-600 dark:text-rose-400 bg-rose-50/75 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-5 h-5 text-red-600 dark:text-rose-400 flex-shrink-0" />
                  <span>
                    {isPermanentAdminDelete
                      ? 'Sohbeti İki Taraftan Kalıcı Sil'
                      : 'Sohbeti Listemden Sil'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Warning banner for photo lock, closed chat, or blocked */}
      {photoLockWarning && (
        <div className="px-4 py-2 bg-amber-500 text-white text-[11px] font-medium flex items-center gap-2 animate-in slide-in-from-top-2 shadow-xs z-10 relative">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">{photoLockWarning}</span>
          <button type="button" onClick={() => setPhotoLockWarning(null)} className="text-amber-200 font-bold hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {isChatClosed && (
        <div className="px-4 py-2.5 bg-slate-800/95 text-slate-100 text-[11px] font-medium flex items-center gap-2 z-10 relative">
          <Lock className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>
            Karşı taraf hesabını sildiği için bu sohbet kapatılmıştır. Kalan mesajları okuyabilir veya sohbeti listenizden kaldırabilirsiniz.
          </span>
        </div>
      )}

      {isBlockedByMe && (
        <div className="px-4 py-2 bg-rose-600/95 text-white text-xs font-semibold flex items-center justify-between z-10 relative">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>Bu kullanıcıyı engellediniz.</span>
          </div>
          <button
            type="button"
            onClick={handleBlockToggle}
            className="text-[11px] bg-white/20 hover:bg-white/30 px-2 py-0.5 rounded-lg cursor-pointer"
          >
            Engeli Kaldır
          </button>
        </div>
      )}

      {!isBlockedByMe && isBlockedByPartner && (
        <div className="px-4 py-2 bg-rose-600/95 text-white text-xs font-semibold flex items-center justify-between z-10 relative">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>Bu kullanıcı tarafından engellendiniz.</span>
          </div>
        </div>
      )}

      {/* Role-Based Profile Visibility Control Bar & Incoming Request Card */}
      {canUseMutualProfileVisibility && (
        <div className="px-3 py-2 bg-[#042352]/85 dark:bg-slate-900/90 backdrop-blur-md border-b border-white/15 dark:border-slate-800 z-20 relative space-y-2">
          {isCurrentUserStarter ? (
            <>
              {/* A) Sohbeti Başlatan Kişi (starterUid): Yalnızca "Gerçek Profilimi Aç" */}
              {isAmIAnonymousToPartner ? (
                <button
                  type="button"
                  disabled={isSubmittingReveal || activeRewardedAction !== null}
                  onClick={() => {
                    if (isSubmittingReveal || activeRewardedAction !== null) return;
                    setVisibilityActionError(null);
                    setShowRevealOwnConfirmModal(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-teal-500/90 hover:bg-teal-400 disabled:opacity-60 text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate">Gerçek Profilimi Aç</span>
                </button>
              ) : (
                <div className="w-full px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 text-[11.5px] font-bold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 flex-shrink-0" />
                  <span className="truncate">Gerçek Profilin Açık</span>
                </div>
              )}

              {/* Gelen profil görme isteği kartı (yalnızca sohbeti başlatan kullanıcı görür) */}
              {incomingProfileRequest?.status === 'pending' &&
                incomingProfileRequest.requesterUid === partnerId &&
                incomingProfileRequest.targetUid === currentUser?.uid &&
                isAmIAnonymousToPartner && (
                  <div className="p-2.5 rounded-2xl bg-cyan-50/95 dark:bg-slate-800/95 border border-cyan-200 dark:border-teal-500/35 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-[11px] text-[#062848] dark:text-slate-100 font-semibold leading-snug">
                      <span className="font-extrabold">
                        {partner ? `@${getDisplayUsername(partnerId, partner.username)}` : 'Karşı taraf'}
                      </span>{' '}
                      bu sohbette gerçek profilini görmek istiyor. Profilinizi gösterirseniz profiliniz kalıcı olarak bu sohbette açılır.
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        disabled={isSubmittingReveal || isRespondingRequest}
                        onClick={() => handleConfirmRevealOwnProfile({ requirePendingRequest: true })}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-extrabold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {isSubmittingReveal ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        <span>Profilimi Göster</span>
                      </button>
                      <button
                        type="button"
                        disabled={isRespondingRequest || isSubmittingReveal}
                        onClick={handleRejectProfileRequest}
                        className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-[11px] font-extrabold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Reddet</span>
                      </button>
                    </div>
                  </div>
                )}
            </>
          ) : (
            <>
              {/* B) Anonim Mesajı Alan Kişi (partnerUid): Yalnızca "Profilini Görmek İstiyorum" / Durum */}
              {!isPartnerAnonymous ? (
                <button
                  type="button"
                  disabled={!partner}
                  onClick={() => {
                    if (partner) setShowPartnerProfile(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-60 border border-white/25 text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                  <span className="truncate">Gerçek Profili Gör</span>
                </button>
              ) : myProfileRequest?.status === 'pending' ? (
                <div className="w-full px-3 py-2 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-100 text-[11.5px] font-bold flex items-center justify-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" />
                  <span className="truncate">İstek Beklemede</span>
                </div>
              ) : myProfileRequest?.status === 'accepted' ? (
                <div className="w-full px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 text-[11.5px] font-bold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 flex-shrink-0" />
                  <span className="truncate">Gerçek Profil Açıldı</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {myProfileRequest?.status === 'rejected' && (
                    <div className="w-full px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-300/35 text-rose-100 text-[11px] font-semibold flex items-center justify-center gap-1.5">
                      <XCircle className="w-3.5 h-3.5 text-rose-300 flex-shrink-0" />
                      <span className="truncate">Önceki isteğiniz reddedildi — yeniden gönderebilirsiniz</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={isSendingProfileRequest || activeRewardedAction !== null}
                    onClick={handleRewardedSendProfileViewRequest}
                    className="w-full px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-60 border border-white/25 text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isSendingProfileRequest || activeRewardedAction === 'request_partner_profile' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
                    )}
                    <span className="truncate">
                      {activeRewardedAction === 'request_partner_profile'
                        ? 'Reklam yükleniyor...'
                        : isSendingProfileRequest
                        ? 'Gönderiliyor...'
                        : 'Profilini Görmek İstiyorum'}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}

          {visibilityActionError && (
            <div className="px-2.5 py-1.5 rounded-xl bg-rose-600/90 text-white text-[11px] font-semibold flex items-center justify-between gap-2">
              <span>{visibilityActionError}</span>
              <button
                type="button"
                onClick={() => {
                  setVisibilityActionError(null);
                  setProfileResponseDiagnostics(null);
                  setDevAcceptPayloadSnapshot(null);
                }}
                className="text-white/80 hover:text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* Messages Scroll Area */}
      <div
        onScroll={() => {
          clearLongPressTimer();
          clearActiveSwipeGesture(false);
          if (reactionPickerState) {
            setReactionPickerState(null);
          }
        }}
        className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-3 space-y-3 relative z-10"
      >
        {/* Intro security badge */}
        {isAdminInitiatedChat ? (
          <div className="mx-auto max-w-[330px] text-center py-2.5 px-4 bg-amber-50/95 dark:bg-slate-900/90 backdrop-blur-md rounded-[22px] border border-amber-300/80 dark:border-amber-500/35 shadow-sm text-[#061c4e] dark:text-amber-200 mb-2">
            <div className="font-extrabold text-[12px] flex items-center justify-center gap-1.5 text-[#061c4e] dark:text-amber-300 mb-1">
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
              <span>Yönetici Bilgilendirme Sohbeti</span>
            </div>
            <p className="text-[10.5px] leading-snug font-medium text-slate-700 dark:text-amber-100/85">
              Bu sohbet yönetici tarafından başlatılmıştır. Mesajları okuyabilirsiniz; bu sohbete yanıt gönderilemez.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-[330px] text-center py-2.5 px-4 bg-[#dff7fa]/90 dark:bg-slate-900/85 backdrop-blur-md rounded-[22px] border border-white/75 dark:border-teal-500/30 shadow-sm text-[#062848] dark:text-teal-200 mb-2">
            <div className="font-extrabold text-[12px] flex items-center justify-center gap-1.5 text-[#062848] dark:text-teal-300 mb-1">
              <Lock className="w-3.5 h-3.5 text-[#062848] dark:text-teal-300" />
              <span>Uçtan Uca Anonim Sohbet</span>
            </div>
            <p className="text-[10.5px] leading-snug font-medium text-[#0c4a6e] dark:text-teal-300/90">
              {!chat && !isPendingChat
                ? 'Sohbet güvenlik bilgileri yükleniyor...'
                : chat && chat.isAnonymousChat !== true
                ? 'Bu sohbette her iki tarafın herkese açık profili görünür. E-posta veya telefon bilgileriniz her zaman gizlidir.'
                : isCurrentUserStarter
                ? isAmIAnonymousToPartner
                  ? `Bu sohbette sizin gerçek profiliniz gizlidir ve karşı tarafa @${myAnonAlias} olarak görünürsünüz. Karşı tarafın herkese açık profilini görebilirsiniz; isterseniz yukarıdan kendi gerçek profilinizi açabilirsiniz.`
                  : 'Bu sohbette gerçek profilinizi açtınız. Artık her iki tarafın herkese açık profili karşılıklı olarak görünür.'
                : isPartnerAnonymous
                ? `Bu sohbet anonim olarak başlatıldı; gönderen size yalnızca @${partnerAnonAlias} olarak görünür. İsterseniz yukarıdan profil görme isteği gönderebilirsiniz.`
                : 'Sohbeti başlatan kişi bu sohbette gerçek profilini açtı. Artık her iki tarafın herkese açık profili karşılıklı olarak görünür.'}
            </p>
          </div>
        )}

        {visibleMessages.map((msg, index) => {
            const isMe = msg.senderId === currentUser?.uid;
            const canManageOwnMessage = isMe && !isChatClosed;
            const isReplyHighlighted = highlightedReplyMessageId === msg.id;
            const replySenderLabel = msg.replyTo
              ? resolveReplySenderLabel({
                  senderId: msg.replyTo.senderId,
                  currentUid: currentUser?.uid,
                  partnerId,
                  partnerHeaderAtName,
                  partnerUsername: partner?.username,
                  isPartnerAnonymous,
                  partnerAnonAlias,
                  isPartnerDeleted,
                  isPartnerAdmin,
                })
              : '';

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  if (el) {
                    messageRowRefs.current.set(msg.id, el);
                  } else {
                    messageRowRefs.current.delete(msg.id);
                  }
                }}
                className={`w-full flex flex-col ${isMe ? 'items-end' : 'items-start'} animate-in fade-in duration-150 relative`}
              >
                <div className="w-full relative flex items-center">
                  {/* Sağa kaydırırken solda beliren yanıtlama göstergesi */}
                  <div
                    ref={(el) => {
                      if (el) {
                        swipeIconRefs.current.set(msg.id, el);
                      } else {
                        swipeIconRefs.current.delete(msg.id);
                      }
                    }}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 dark:bg-slate-800/95 text-teal-600 dark:text-teal-300 shadow-md border border-white/90 dark:border-slate-700 flex items-center justify-center opacity-0 transition-all duration-150 z-0"
                  >
                    <Reply className="w-4 h-4" />
                  </div>

                  <div
                    ref={(el) => {
                      if (el) {
                        swipeBubbleRowRefs.current.set(msg.id, el);
                      } else {
                        swipeBubbleRowRefs.current.delete(msg.id);
                      }
                    }}
                    className={`w-full flex items-center gap-2 transition-transform duration-200 ease-out relative z-10 ${
                      isMe ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isMe && (
                      <div className="flex-shrink-0 self-center">
                        <AvatarIcon
                          iconName={
                            isPartnerAnonymous
                              ? partnerAnonIdentity?.avatarIcon || chat?.starterAnonAvatarIcon || 'Ghost'
                              : partner?.avatarIcon || 'User'
                          }
                          photoUrl={isPartnerAnonymous ? undefined : partner?.photoUrl}
                          colorName={
                            isPartnerAnonymous
                              ? partnerAnonIdentity?.avatarColor || chat?.starterAnonAvatarColor || 'Turkuaz Ölüdeniz'
                              : partner?.avatarColor
                          }
                          size="sm"
                          shape="circle"
                          disableEnlarge
                          isAdminBadge={isAdminInitiatedChat}
                          className={
                            isAdminInitiatedChat
                              ? '[&>div]:w-8 [&>div]:h-8'
                              : '[&>div]:w-8 [&>div]:h-8 [&>div]:border-2 [&>div]:border-white shadow-sm'
                          }
                        />
                      </div>
                    )}

                    {canManageOwnMessage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMessageDeleteError(null);
                          setMessageMenuTarget(msg);
                        }}
                        className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-white/95 dark:bg-slate-800/95 text-[#0b2545] dark:text-slate-200 border border-white/90 dark:border-slate-700 shadow-sm hover:bg-white dark:hover:bg-slate-700 active:scale-95 transition-all cursor-pointer"
                        title="Mesaj seçenekleri"
                        aria-label="Mesaj seçenekleri"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}

                    <div
                      onPointerDown={(e) => handleBubblePointerDown(e, msg)}
                      onPointerMove={handleBubblePointerMove}
                      onPointerUp={handleBubblePointerUp}
                      onPointerCancel={handleBubblePointerEnd}
                      onPointerLeave={handleBubblePointerEnd}
                      onContextMenu={(e) => handleBubbleContextMenu(e, msg)}
                      onClickCapture={(e) => {
                        if (longPressTriggeredRef.current || swipeTriggeredRef.current) {
                          e.stopPropagation();
                          e.preventDefault();
                          longPressTriggeredRef.current = false;
                          swipeTriggeredRef.current = false;
                        }
                      }}
                      onClick={() => {
                        if (longPressTriggeredRef.current || swipeTriggeredRef.current) {
                          longPressTriggeredRef.current = false;
                          swipeTriggeredRef.current = false;
                          return;
                        }
                        if (!canManageOwnMessage || msg.type !== 'text') return;
                        if (window.getSelection()?.toString()) return;
                        setMessageDeleteError(null);
                        setMessageMenuTarget(msg);
                      }}
                      className={`w-fit min-w-[96px] max-w-[78%] sm:max-w-sm rounded-[22px] px-4 py-2.5 break-words select-none sm:select-text touch-pan-y transition-all duration-300 ${
                        isMe
                          ? `bg-gradient-to-br from-[#239d9f] via-[#137c88] to-[#0d6475] text-white rounded-br-md border border-white/55 shadow-[0_4px_14px_rgba(6,40,72,0.24)]${
                              canManageOwnMessage && msg.type === 'text' ? ' cursor-pointer' : ''
                            }`
                          : 'bg-white/95 dark:bg-slate-800/95 text-[#0b2545] dark:text-slate-100 border border-white/80 dark:border-slate-700 rounded-bl-md shadow-[0_4px_14px_rgba(6,40,72,0.16)]'
                      } ${
                        isReplyHighlighted
                          ? 'ring-2 ring-cyan-300 dark:ring-teal-400 shadow-[0_0_0_5px_rgba(34,211,238,0.28)] scale-[1.015]'
                          : ''
                      }`}
                    >
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleJumpToRepliedMessage(msg.replyTo!.messageId);
                          }}
                          className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl border-l-[3px] transition-colors cursor-pointer block ${
                            isMe
                              ? 'bg-black/15 hover:bg-black/25 border-l-cyan-200 text-white'
                              : 'bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900/75 dark:hover:bg-slate-900 border-l-teal-500 text-[#0b2545] dark:text-slate-100'
                          }`}
                          aria-label="Yanıtlanan mesaja git"
                        >
                          <div
                            className={`text-[10.5px] font-extrabold leading-tight truncate ${
                              isMe ? 'text-cyan-100' : 'text-teal-700 dark:text-teal-300'
                            }`}
                          >
                            {replySenderLabel}
                          </div>
                          <div
                            className={`text-[11px] leading-snug mt-0.5 line-clamp-2 break-words ${
                              isMe ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {msg.replyTo.previewText}
                          </div>
                        </button>
                      )}

                      {msg.type === 'text' && (
                        <p className="text-[13px] font-medium leading-relaxed whitespace-pre-wrap break-words">{msg.content}</p>
                      )}

                  {msg.type === 'photo' && msg.photoMode === 'once' && (
                    msg.onceState === 'viewed' ? (
                      <div
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border select-none ${
                          isMe
                            ? 'bg-white/10 border-white/20 text-teal-50'
                            : 'bg-slate-100/90 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            isMe
                              ? 'bg-white/15 text-teal-100'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <EyeOff className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">Fotoğraf Görüntülendi</div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              isMe ? 'text-teal-100/80' : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            Tek seferlik fotoğraf tekrar açılamaz
                          </div>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenOncePhoto(msg)}
                        disabled={openingOnceMessageId === msg.id}
                        className={`w-full text-left relative overflow-hidden rounded-xl border px-3 py-3 transition-all active:scale-[0.98] ${
                          isMe
                            ? 'bg-white/12 hover:bg-white/18 border-white/25 text-white'
                            : 'bg-amber-50/90 hover:bg-amber-100/80 dark:bg-amber-500/10 dark:hover:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 backdrop-blur-sm ${
                              isMe
                                ? 'bg-amber-400/25 text-amber-200'
                                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {openingOnceMessageId === msg.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Flame className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold flex items-center gap-1.5">
                              <span>Fotoğrafı Aç</span>
                              <Eye className="w-3.5 h-3.5 opacity-80" />
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 font-medium ${
                                isMe ? 'text-teal-100/90' : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              Sadece bir kez görüntüleyebilirsin
                            </div>
                          </div>
                        </div>
                      </button>
                    )
                  )}

                  {msg.type === 'photo' && msg.photoMode !== 'once' && (
                    <div className="-m-1">
                      <div
                        className="cursor-pointer overflow-hidden rounded-xl"
                        onClick={() =>
                          setPhotoViewerState({
                            messageId: msg.id,
                            src: msg.content,
                            isOneTime: false,
                            photoSource: msg.photoSource,
                          })
                        }
                      >
                        <img
                          src={msg.content}
                          alt="Fotoğraf"
                          draggable={false}
                          className="w-full max-h-60 object-cover rounded-xl transition-transform hover:scale-102 select-none"
                        />
                      </div>
                      {msg.photoSource && (
                        <div
                          className={`mt-1.5 px-1 flex items-center gap-1 text-[10px] font-medium ${
                            isMe ? 'text-teal-100/90' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {msg.photoSource === 'camera' ? (
                            <Camera className="w-3 h-3" />
                          ) : (
                            <ImageIcon className="w-3 h-3" />
                          )}
                          <span>{msg.photoSource === 'camera' ? 'Kamera' : 'Galeri'}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {(msg.type === 'audio' ||
                    (msg.type as string) === 'voice' ||
                    msg.content?.startsWith('data:audio/')) && (
                    <AudioPlayer
                      src={msg.content}
                      duration={msg.audioDuration}
                      isMyMessage={isMe}
                    />
                  )}

                  <div
                    className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-semibold ${
                      isMe ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span>{formatMessageTime(msg.createdAt)}</span>
                    {isMe && (
                      isMessageDelivered(msg) ? (
                        <span
                          className="inline-flex items-center text-cyan-100"
                          title={isMessageRead(msg) ? 'Okundu' : 'Teslim edildi'}
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center text-white/80"
                          title="Gönderildi"
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )
                    )}
                  </div>
                  </div>
                </div>
                </div>

                {/* Mesaj altı emoji tepkileri */}
                <MessageReactionChips
                  message={msg}
                  currentUid={currentUser?.uid}
                  isMe={isMe}
                  onSelectGroup={(targetMsg, emoji) =>
                    setReactionDetailsTarget({ messageId: targetMsg.id, emoji })
                  }
                />

                {/* Karşı taraf aynı anda bir veya birden fazla mesajı okuduğunda, bu mesajların tamamı için yalnızca son mesajın altında tek bir "✓✓ Okundu" göstergesi görünsün */}
                {isMe && shouldShowReadIndicator(msg, index) && (
                  <div className="inline-flex items-center gap-1 mt-1 mr-1 px-2.5 py-0.5 rounded-full bg-white/95 dark:bg-slate-800/95 text-[#0b4f6c] dark:text-teal-300 text-[10.5px] font-bold shadow-sm border border-cyan-100 dark:border-slate-700 select-none">
                    <CheckCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Okundu</span>
                  </div>
                )}
              </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Original reply target missing notice */}
      {replyJumpNotice && (
        <div className="px-4 py-1.5 bg-slate-900/90 dark:bg-slate-800/95 text-white text-[11px] font-semibold text-center z-20 relative animate-in fade-in duration-150">
          {replyJumpNotice}
        </div>
      )}

      {/* Send Error Banner */}
      {sendError && (
        <div className="px-4 py-2 bg-rose-600 text-white text-xs font-semibold flex items-center justify-between z-20 relative animate-in slide-in-from-bottom-2 shadow-md">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{sendError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSendError(null)}
            className="text-[11px] bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg cursor-pointer"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Input Bar / Voice recording */}
      <div className="px-2.5 pb-2.5 pt-1 flex-shrink-0 z-20 relative">
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-[28px] px-2.5 py-2 shadow-[0_8px_24px_rgba(4,29,74,0.22)] border border-white/90 dark:border-slate-800 relative">
        {/* Swipe-to-reply preview card above input */}
        {replyTargetMessage && !isChatClosed && !isInputDisabled && (
          <div className="mb-2 px-3 py-2 rounded-2xl bg-slate-100/95 dark:bg-slate-800/95 border border-slate-200/80 dark:border-slate-700 border-l-4 border-l-teal-500 flex items-center justify-between gap-2.5 animate-in slide-in-from-bottom-2 duration-150">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-teal-700 dark:text-teal-300 truncate">
                <Reply className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">
                  {resolveReplySenderLabel({
                    senderId: replyTargetMessage.senderId,
                    currentUid: currentUser?.uid,
                    partnerId,
                    partnerHeaderAtName,
                    partnerUsername: partner?.username,
                    isPartnerAnonymous,
                    partnerAnonAlias,
                    isPartnerDeleted,
                    isPartnerAdmin,
                  })}
                </span>
              </div>
              <div className="text-[11.5px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                {getReplyPreviewText(replyTargetMessage)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTargetMessage(null)}
              aria-label="Yanıtı iptal et"
              title="Yanıtı iptal et"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors cursor-pointer flex-shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Photo source attachment popover menu */}
        {showPhotoSourceMenu && !isInputDisabled && !isRecordingAudio && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setShowPhotoSourceMenu(false)}
            />
            <div className="absolute left-2.5 bottom-16 w-52 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
              <button
                type="button"
                onClick={() => handleSelectPhotoSource('camera')}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-teal-50 dark:hover:bg-teal-500/15 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Fotoğraf çek</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectPhotoSource('gallery')}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-teal-50 dark:hover:bg-teal-500/15 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Galeriden seç</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPhotoSourceMenu(false)}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>İptal</span>
              </button>
            </div>
          </>
        )}

        {isChatClosed ? (
          <div className="py-2 px-3 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-medium text-center">
            Bu sohbet kapatıldığı için yeni mesaj gönderilemez.
          </div>
        ) : isRecordingAudio && !isInputDisabled ? (
          <AudioRecorder
            onSendAudio={(base64, duration) => {
              setIsRecordingAudio(false);
              if (isInputDisabled || isAdminInitiatedChat) return;
              handleSendMessage('audio', base64, duration);
            }}
            onCancel={() => setIsRecordingAudio(false)}
          />
        ) : (
          <form onSubmit={handleTextSubmit} className="flex items-center gap-1.5">
            {/* Hidden Camera & Gallery Photo Inputs */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileChange(e, 'camera')}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e, 'gallery')}
            />

            {/* Photo Button with Lock status badge */}
            <div className="relative flex-shrink-0">
              <button
                type="button"
                onClick={handlePhotoClick}
                disabled={isInputDisabled || isUploadingPhoto}
                className={`p-2 rounded-full transition-all relative disabled:opacity-45 disabled:cursor-not-allowed ${
                  isInputDisabled
                    ? 'text-slate-400 dark:text-slate-500'
                    : isPhotoUnlocked
                    ? 'text-[#0d7c86] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/15 active:scale-95 cursor-pointer'
                    : 'text-[#0d7c86]/75 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                }`}
                title={
                  isAdminInitiatedChat
                    ? 'Yönetici sohbetinde fotoğraf gönderilemez'
                    : isPhotoUnlocked
                    ? 'Fotoğraf Gönder'
                    : 'Karşı taraf ilk mesajınıza yanıt verdikten sonra açılır'
                }
              >
                {isUploadingPhoto ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ImageIcon className="w-5 h-5" />
                )}
                {!isPhotoUnlocked && !isAdminInitiatedChat && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-amber-500 text-white rounded-full flex items-center justify-center text-[9px] shadow-xs">
                    <Lock className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>
            </div>

            {/* Voice Record Button */}
            <button
              type="button"
              onClick={() => {
                if (isInputDisabled || isAdminInitiatedChat) return;
                setIsRecordingAudio(true);
              }}
              disabled={isInputDisabled}
              className={`p-2 rounded-full transition-colors flex-shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                isInputDisabled
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-[#0b4f6c] dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/15 cursor-pointer'
              }`}
              title={
                isAdminInitiatedChat
                  ? 'Yönetici sohbetinde sesli mesaj gönderilemez'
                  : 'Sesli Mesaj Kaydet'
              }
            >
              <Mic className="w-5 h-5" />
            </button>

            {/* Text input */}
            <div className="flex-1 min-w-0 relative">
              <input
                ref={textInputRef}
                type="text"
                disabled={isInputDisabled}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  isAdminInitiatedChat
                    ? 'Yönetici sohbetine yanıt verilemez...'
                    : isBlockedByMe
                    ? 'Kullanıcı engellendi...'
                    : isBlockedByPartner
                    ? 'Bu kullanıcı tarafından engellendiniz...'
                    : 'Anonim mesajını yaz...'
                }
                maxLength={1000}
                className="w-full px-4 py-2.5 text-[13px] bg-slate-100/90 dark:bg-slate-800 rounded-full border border-slate-200/70 dark:border-slate-700 text-[#0b2545] dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none disabled:opacity-65 disabled:cursor-not-allowed"
              />
            </div>

            {/* Send button */}
            <button
              type="submit"
              disabled={!inputText.trim() || isInputDisabled}
              aria-label="Gönder"
              className="w-10 h-10 bg-gradient-to-tr from-[#0d7c86] to-[#14b8a6] hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-full shadow-md shadow-teal-700/25 transition-transform active:scale-95 flex items-center justify-center flex-shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
        </div>
      </div>

      {/* Photo Sending Preview Modal (Kamera / Galeri -> Sohbette Tut / Tek Seferlik) */}
      {pendingPhotoPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col justify-between p-4 animate-in fade-in duration-150 select-none">
          <div className="flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold">
                {pendingPhotoPreview.source === 'camera' ? (
                  <Camera className="w-3.5 h-3.5 text-teal-400" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-teal-400" />
                )}
                <span>{pendingPhotoPreview.source === 'camera' ? 'Kamera' : 'Galeri'}</span>
              </span>
              <span className="text-xs text-slate-300 font-medium">Fotoğraf Önizleme</span>
            </div>
            <button
              type="button"
              onClick={handleCancelPhotoPreview}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              title="İptal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center my-3 overflow-hidden">
            <img
              src={pendingPhotoPreview.dataUrl}
              alt="Gönderilecek fotoğraf önizlemesi"
              draggable={false}
              className="max-w-full max-h-[56vh] object-contain rounded-2xl shadow-2xl select-none"
            />
          </div>

          <div className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-100 dark:border-slate-800 shadow-2xl space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedPhotoMode('keep')}
                className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 ${
                  selectedPhotoMode === 'keep'
                    ? 'border-teal-500 bg-teal-50 dark:bg-teal-500/15 ring-2 ring-teal-500/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-300 dark:hover:border-teal-600'
                }`}
              >
                <BookmarkCheck
                  className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                    selectedPhotoMode === 'keep'
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Sohbette Tut
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                    Sohbette görünür kalır
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedPhotoMode('once')}
                className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 ${
                  selectedPhotoMode === 'once'
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/15 ring-2 ring-amber-500/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-amber-300 dark:hover:border-amber-600'
                }`}
              >
                <Flame
                  className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                    selectedPhotoMode === 'once'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Tek Seferlik
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                    Yalnızca 1 kez açılır
                  </div>
                </div>
              </button>
            </div>

            {!selectedPhotoMode && (
              <p className="text-[11px] text-center font-medium text-amber-600 dark:text-amber-400">
                Göndermeden önce yukarıdaki seçeneklerden birini belirleyin.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleCancelPhotoPreview}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={!selectedPhotoMode || isUploadingPhoto || isInputDisabled}
                onClick={handleConfirmSendPhoto}
                className="flex-1 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-sm shadow-teal-600/25 flex items-center justify-center gap-1.5 transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kullan ve Gönder</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox photo viewer */}
      <PhotoViewerModal
        src={photoViewerState?.src || null}
        isOneTime={photoViewerState?.isOneTime}
        photoSource={photoViewerState?.photoSource}
        onClose={() => setPhotoViewerState(null)}
      />

      {/* Report modal */}
      {showReportModal && partnerId && !isAdminInitiatedChat && (
        <ReportModal
          reportedUserId={partnerId}
          reportedUsername={
            isPartnerAnonymous
              ? partnerAnonAlias
              : getDisplayUsername(partnerId, partner?.username)
          }
          chatId={chatId}
          onClose={() => setShowReportModal(false)}
        />
      )}

      {/* Public profile modal for partner */}
      {showPartnerProfile && partner && !isAdminInitiatedChat && !isPartnerAnonymous && (
        <PublicProfileModal
          user={partner}
          onClose={() => setShowPartnerProfile(false)}
          currentUserId={currentUser?.uid}
        />
      )}

      {/* Floating WhatsApp-style Emoji Reaction Bar (Long-press) */}
      <MessageReactionPickerModal
        message={
          reactionPickerState
            ? visibleMessages.find((m) => m.id === reactionPickerState.messageId) || null
            : null
        }
        anchorRect={reactionPickerState?.anchorRect || null}
        isMe={Boolean(reactionPickerState?.isMe)}
        currentUid={currentUser?.uid}
        isUpdating={Boolean(
          reactionPickerState &&
            updatingReactionMessageId === reactionPickerState.messageId
        )}
        onSelectEmoji={handleToggleMessageReaction}
        onClose={() => setReactionPickerState(null)}
      />

      {/* Reaction Details Modal (Who Reacted) */}
      {(() => {
        const detailsMessage = reactionDetailsTarget
          ? visibleMessages.find((m) => m.id === reactionDetailsTarget.messageId) || null
          : null;
        const reactors = detailsMessage
          ? buildReactorList({
              reactions: detailsMessage.reactions,
              filterEmoji: reactionDetailsTarget?.emoji || null,
              currentUid: currentUser?.uid,
              partnerId,
              partnerHeaderAtName,
              partnerUsername: partner?.username,
              isPartnerAnonymous,
              partnerAnonAlias,
              isPartnerDeleted,
              isPartnerAdmin,
            })
          : [];
        return (
          <MessageReactionDetailsModal
            message={detailsMessage}
            focusedEmoji={reactionDetailsTarget?.emoji || null}
            reactors={reactors}
            canModifyReaction={canReactToMessages}
            isUpdating={Boolean(
              detailsMessage && updatingReactionMessageId === detailsMessage.id
            )}
            onRemoveMyReaction={handleToggleMessageReaction}
            onClose={() => setReactionDetailsTarget(null)}
          />
        );
      })()}

      {/* Sender Message Action Menu (Benden Sil / Her İki Taraftan Sil / Vazgeç) */}
      {messageMenuTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!deletingMessageId) {
              setMessageMenuTarget(null);
              setMessageDeleteError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-4 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-2.5 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  Mesaj Seçenekleri
                </h3>
                <p className="text-[11px] text-slate-400">
                  {getMessageTypeLabel(messageMenuTarget)} • {formatMessageTime(messageMenuTarget.createdAt)}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingMessageId)}
                onClick={() => {
                  setMessageMenuTarget(null);
                  setMessageDeleteError(null);
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {messageDeleteError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{messageDeleteError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(deletingMessageId)}
              onClick={() => handleDeleteMessageForMe(messageMenuTarget)}
              className="w-full p-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-left flex items-start gap-3 transition-colors disabled:opacity-50"
            >
              <div className="w-8 h-8 rounded-xl bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                {deletingMessageId === messageMenuTarget.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <EyeOff className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Benden Sil
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                  Yalnızca senin ekranından kaldırılır. Karşı taraf görmeye devam eder.
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={Boolean(deletingMessageId)}
              onClick={() => {
                const target = messageMenuTarget;
                setMessageMenuTarget(null);
                setMessageDeleteError(null);
                setConfirmDeleteEveryoneTarget(target);
              }}
              className="w-full p-3 rounded-2xl bg-rose-50/80 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200/80 dark:border-rose-500/30 text-left flex items-start gap-3 transition-colors disabled:opacity-50"
            >
              <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                  Her İki Taraftan Sil
                </div>
                <div className="text-[11px] text-rose-600/80 dark:text-rose-400/90 leading-snug mt-0.5">
                  Hem senden hem karşı taraftan kalıcı olarak silinir.
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={Boolean(deletingMessageId)}
              onClick={() => {
                setMessageMenuTarget(null);
                setMessageDeleteError(null);
              }}
              className="w-full py-2.5 rounded-2xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      {/* Confirm Permanent Delete for Everyone Modal */}
      {confirmDeleteEveryoneTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!deletingMessageId) {
              setConfirmDeleteEveryoneTarget(null);
              setMessageDeleteError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/15 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  Her İki Taraftan Sil
                </h3>
                <p className="text-[11px] text-slate-400">
                  {getMessageTypeLabel(confirmDeleteEveryoneTarget)} • {formatMessageTime(confirmDeleteEveryoneTarget.createdAt)}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Bu mesaj <strong>hem sizin hem de karşı tarafın</strong> sohbetinden kalıcı olarak silinecektir. Bu işlem geri alınamaz.
            </p>

            {messageDeleteError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{messageDeleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingMessageId)}
                onClick={() => {
                  setConfirmDeleteEveryoneTarget(null);
                  setMessageDeleteError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={Boolean(deletingMessageId)}
                onClick={() => handleDeleteMessageForEveryone(confirmDeleteEveryoneTarget)}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
              >
                {deletingMessageId === confirmDeleteEveryoneTarget.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {deletingMessageId === confirmDeleteEveryoneTarget.id
                    ? 'Siliniyor...'
                    : 'Evet, Her İki Taraftan Sil'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-app Delete Chat Confirmation Modal (never blocked by iframes) */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!isDeletingChat) {
              setShowDeleteConfirm(false);
              setDeleteChatError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/15 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  {isPermanentAdminDelete
                    ? 'Yönetici Sohbetini Kalıcı Sil'
                    : 'Sohbeti Listeden Sil'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {partnerHeaderAtName || 'Kullanıcı'}
                </p>
              </div>
            </div>

            {isPermanentAdminDelete ? (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 rounded-2xl px-3 py-2.5 leading-relaxed">
                Bu yönetici sohbeti ve içindeki tüm mesajlar (varsa tek seferlik fotoğraf kayıtları dâhil) <strong>hem sizin hem de karşı tarafın sohbet listesinden ve veritabanından kalıcı olarak silinecektir</strong>. Bu işlem geri alınamaz.
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Bu sohbet yalnızca <strong>sizin</strong> listenizden kaldırılacaktır. Karşı tarafın mesaj geçmişi ve sohbet kaydı kesinlikle korunur.
              </p>
            )}

            {deleteChatError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{deleteChatError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeleteChatError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={confirmDeleteChatFromRoom}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
              >
                {isDeletingChat && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isPermanentAdminDelete
                    ? isDeletingChat
                      ? 'Kalıcı Siliniyor...'
                      : 'Evet, İki Taraftan Sil'
                    : isDeletingChat
                    ? 'Siliniyor...'
                    : 'Evet, Listemden Sil'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* In-app Block/Unblock Confirmation Modal */}
      {showBlockConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                  isBlockedByMe
                    ? 'bg-teal-50 dark:bg-teal-500/15'
                    : 'bg-rose-50 dark:bg-rose-500/15'
                }`}
              >
                <UserX
                  className={`w-5 h-5 ${
                    isBlockedByMe
                      ? 'text-teal-600 dark:text-teal-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  {isBlockedByMe ? 'Engeli Kaldır' : 'Kullanıcıyı Engelle'}
                </h3>
                <p className="text-xs text-slate-400 text-[11px]">
                  {partnerHeaderAtName || 'Kullanıcı'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isBlockedByMe
                ? `${partner || isPartnerAnonymous ? partnerHeaderAtName : 'Bu kullanıcının'} engelini kaldırmak istediğinize emin misiniz?`
                : `${partner || isPartnerAnonymous ? partnerHeaderAtName : 'Bu kullanıcıyı'} engellemek istediğinize emin misiniz? Engellediğiniz kullanıcı size mesaj gönderemez.`}
            </p>

            {blockToggleError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{blockToggleError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isTogglingBlock}
                onClick={() => {
                  setShowBlockConfirm(false);
                  setBlockToggleError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isTogglingBlock}
                onClick={confirmBlockToggle}
                className={`px-4 py-2 text-xs font-bold text-white disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer ${
                  isBlockedByMe
                    ? 'bg-teal-600 hover:bg-teal-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {isTogglingBlock && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isTogglingBlock
                    ? 'İşleniyor...'
                    : isBlockedByMe
                    ? 'Evet, Engeli Kaldır'
                    : 'Evet, Engelle'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gerçek Profilimi Aç — Açıklayıcı Onay Penceresi */}
      {showRevealOwnConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!isSubmittingReveal && activeRewardedAction !== 'reveal_own_profile') {
              setShowRevealOwnConfirmModal(false);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-500/15 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  Gerçek Profilini Bu Sohbette Aç
                </h3>
                <p className="text-[11px] text-slate-400">
                  @{myAnonAlias} → @{getDisplayUsername(currentUser?.uid, profile?.username)}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/70 rounded-2xl p-3.5 border border-slate-100 dark:border-slate-700/70">
              <p>
                • Yalnızca <strong>herkese açık profil bilgileriniz</strong> (kullanıcı adı, profil avatarı/fotoğrafı, biyografi ve genel takip istatistikleri) karşı tarafa görünür hâle gelir. E-posta gibi özel hesap bilgileriniz asla paylaşılmaz.
              </p>
              <p>
                • Bu işlem <strong>yalnızca bu sohbet için</strong> geçerlidir; diğer sohbetlerinizdeki anonim kimlikleriniz etkilenmez.
              </p>
              <p>
                • Karşı taraf artık sohbet başlığında ve sohbet listesinde sizin gerçek kullanıcı adınızı ve herkese açık profilinizi görebilir.
              </p>
              <p className="text-amber-700 dark:text-amber-300 font-semibold">
                • Bu işlem kalıcıdır ve sonradan geri alınamaz.
              </p>
            </div>

            {visibilityActionError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{visibilityActionError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isSubmittingReveal || activeRewardedAction === 'reveal_own_profile'}
                onClick={() => setShowRevealOwnConfirmModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isSubmittingReveal || activeRewardedAction !== null}
                onClick={handleRewardedRevealOwnProfile}
                className="px-4 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {(isSubmittingReveal || activeRewardedAction === 'reveal_own_profile') && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {activeRewardedAction === 'reveal_own_profile'
                    ? 'Reklam yükleniyor...'
                    : isSubmittingReveal
                    ? 'Açılıyor...'
                    : 'Evet, Profilimi Aç'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
