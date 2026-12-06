import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  MessageSquare,
  MessageCircle,
  Loader2,
  AlertCircle,
  Camera,
  Mic,
  FileText,
  Info,
  Shield,
  Lock,
  ArrowLeft,
  Clock,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { db, ADMIN_UID, getDisplayUsername } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Chat, Message, UserProfile } from '../types';

interface AdminUserChatHistoryModalProps {
  user: UserProfile | null;
  usersByUid: Map<string, UserProfile>;
  onClose: () => void;
}

const formatDateTimeTr = (iso?: string): string => {
  if (!iso) return 'Tarih bilgisi yok';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) {
    return 'Geçersiz tarih';
  }
  return date.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getChatStatusBadge = (status: Chat['status']) => {
  if (status === 'closed') {
    return {
      label: 'Kapalı',
      className:
        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    };
  }
  if (status === 'blocked') {
    return {
      label: 'Engelli',
      className:
        'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
    };
  }
  return {
    label: 'Aktif',
    className:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  };
};

export const AdminUserChatHistoryModal: React.FC<AdminUserChatHistoryModalProps> = ({
  user,
  usersByUid,
  onClose,
}) => {
  const { currentUser, isAdmin } = useAuth();

  const [chats, setChats] = useState<Chat[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<Map<string, UserProfile>>(new Map());
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [chatsError, setChatsError] = useState<string | null>(null);

  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const isVerifiedAdmin = Boolean(isAdmin && currentUser?.uid === ADMIN_UID);

  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, onClose]);

  useEffect(() => {
    if (!user || !isVerifiedAdmin) {
      setChats([]);
      setSelectedChatId(null);
      setMessages([]);
      return;
    }

    let isMounted = true;

    const loadUserChats = async () => {
      setIsLoadingChats(true);
      setChatsError(null);
      setChats([]);
      setSelectedChatId(null);
      setMessages([]);

      try {
        const q = query(
          collection(db, 'chats'),
          where('participantIds', 'array-contains', user.uid)
        );
        const snap = await getDocs(q);
        const loadedChats: Chat[] = [];
        const missingUids = new Set<string>();

        snap.forEach((d) => {
          const data = d.data() as Omit<Chat, 'id'>;
          const chatItem: Chat = { id: d.id, ...data };
          loadedChats.push(chatItem);

          const participants = Array.isArray(chatItem.participantIds)
            ? chatItem.participantIds
            : [];
          participants.forEach((pid) => {
            if (pid && !usersByUid.has(pid)) {
              missingUids.add(pid);
            }
          });
        });

        loadedChats.sort((a, b) => {
          const ta = new Date(a.lastMessageTime || a.createdAt || 0).getTime();
          const tb = new Date(b.lastMessageTime || b.createdAt || 0).getTime();
          return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
        });

        const resolvedExtra = new Map<string, UserProfile>();
        await Promise.all(
          Array.from(missingUids).map(async (pid) => {
            try {
              const pSnap = await getDoc(doc(db, 'users', pid));
              if (pSnap.exists()) {
                resolvedExtra.set(pid, pSnap.data() as UserProfile);
              }
            } catch {
              // Silinmiş veya erişilemeyen profil için yedek ad gösterilecek
            }
          })
        );

        if (!isMounted) return;
        setExtraProfiles(resolvedExtra);
        setChats(loadedChats);
        if (loadedChats.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 768) {
          setSelectedChatId(loadedChats[0].id);
        }
      } catch (err) {
        console.error('Admin chat history list error:', err);
        if (isMounted) {
          setChatsError('Kullanıcının sohbet kayıtları yüklenemedi. Yetkileri kontrol edin.');
        }
      } finally {
        if (isMounted) {
          setIsLoadingChats(false);
        }
      }
    };

    void loadUserChats();

    return () => {
      isMounted = false;
    };
  }, [user, isVerifiedAdmin, usersByUid]);

  useEffect(() => {
    if (!user || !selectedChatId || !isVerifiedAdmin) {
      setMessages([]);
      setMessagesError(null);
      return;
    }

    let isMounted = true;

    const loadChatMessages = async () => {
      setIsLoadingMessages(true);
      setMessagesError(null);
      setMessages([]);

      try {
        // Yalnızca chats/{chatId}/messages okunur; korumalı payload/data alt belgelerine kesinlikle erişilmez.
        const msgSnap = await getDocs(collection(db, 'chats', selectedChatId, 'messages'));
        const list: Message[] = [];
        msgSnap.forEach((d) => {
          list.push({ id: d.id, ...(d.data() as Omit<Message, 'id'>) });
        });

        list.sort((a, b) => {
          const ta = new Date(a.createdAt || 0).getTime();
          const tb = new Date(b.createdAt || 0).getTime();
          return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
        });

        if (isMounted) {
          setMessages(list);
        }
      } catch (err) {
        console.error('Admin chat history messages error:', err);
        if (isMounted) {
          setMessagesError('Bu sohbetin mesajları okunurken bir hata oluştu.');
        }
      } finally {
        if (isMounted) {
          setIsLoadingMessages(false);
        }
      }
    };

    void loadChatMessages();

    return () => {
      isMounted = false;
    };
  }, [user, selectedChatId, isVerifiedAdmin]);

  const resolveProfile = useMemo(() => {
    return (uid?: string): UserProfile | undefined => {
      if (!uid) return undefined;
      return usersByUid.get(uid) || extraProfiles.get(uid);
    };
  }, [usersByUid, extraProfiles]);

  const resolveUsernameForChat = (chat: Chat, targetUid?: string): string => {
    if (!targetUid) return 'Bilinmeyen Kullanıcı';
    const profile = resolveProfile(targetUid);
    if (profile) {
      return getDisplayUsername(targetUid, profile.username);
    }
    const idx = Array.isArray(chat.participantIds) ? chat.participantIds.indexOf(targetUid) : -1;
    const cachedName =
      idx >= 0 && Array.isArray(chat.participantUsernames) ? chat.participantUsernames[idx] : undefined;
    return getDisplayUsername(targetUid, cachedName, 'Silinmiş / Bilinmeyen');
  };

  if (!user || !isVerifiedAdmin) return null;

  const targetDisplayName = getDisplayUsername(user.uid, user.username);
  const selectedChat = chats.find((c) => c.id === selectedChatId) || null;
  const selectedPartnerUid = selectedChat
    ? selectedChat.participantIds?.find((id) => id !== user.uid) || selectedChat.participantIds?.[0]
    : undefined;
  const selectedChatInvolvesAdmin = Boolean(
    selectedChat && Array.isArray(selectedChat.participantIds) && selectedChat.participantIds.includes(ADMIN_UID)
  );

  return typeof document !== 'undefined'
    ? createPortal(
        <div
          className="fixed inset-0 z-[9990] bg-slate-950/65 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={onClose}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-[28px] max-w-3xl w-full h-[86vh] max-h-[720px] overflow-hidden shadow-2xl border border-sky-100 dark:border-slate-800 flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Üst Başlık */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#072a60] via-[#0b588f] to-[#0891b2] text-white flex items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center flex-shrink-0">
                  <MessageSquare className="w-4 h-4 text-cyan-100" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black truncate">
                    @{targetDisplayName} – Sohbet Geçmişi
                  </h3>
                  <p className="text-[11px] text-cyan-100/90 truncate">
                    Salt okunur yönetici inceleme ekranı ({chats.length} sohbet)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
                aria-label="Kapat"
                title="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Gövde */}
            <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[270px_1fr]">
              {/* Sol / Liste Paneli */}
              <div
                className={`border-b md:border-b-0 md:border-r border-sky-100 dark:border-slate-800 bg-sky-50/40 dark:bg-slate-950/40 overflow-y-auto p-3 space-y-2 ${
                  selectedChat ? 'hidden md:block' : 'flex-1 md:flex-none'
                }`}
              >
                {isLoadingChats ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
                    <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                    <span>Sohbetler yükleniyor...</span>
                  </div>
                ) : chatsError ? (
                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{chatsError}</span>
                  </div>
                ) : chats.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <div className="w-11 h-11 rounded-2xl bg-sky-100 dark:bg-slate-800 text-sky-600 dark:text-cyan-400 flex items-center justify-center mx-auto">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-[#0c2344] dark:text-slate-200">
                      Sohbet Kaydı Yok
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      @{targetDisplayName} kullanıcısının Firestore üzerinde kayıtlı bir sohbeti bulunmuyor.
                    </p>
                  </div>
                ) : (
                  chats.map((chat) => {
                    const partnerUid =
                      chat.participantIds?.find((id) => id !== user.uid) || chat.participantIds?.[0];
                    const partnerName = resolveUsernameForChat(chat, partnerUid);
                    const isAdminChat = Array.isArray(chat.participantIds) && chat.participantIds.includes(ADMIN_UID);
                    const isSelected = chat.id === selectedChatId;
                    const statusBadge = getChatStatusBadge(chat.status);

                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => setSelectedChatId(chat.id)}
                        className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                          isSelected
                            ? 'bg-white dark:bg-slate-800 border-teal-400 dark:border-teal-500 shadow-sm ring-1 ring-teal-400/40'
                            : 'bg-white/90 dark:bg-slate-900 border-sky-100 dark:border-slate-800 hover:border-sky-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-extrabold text-[#0c2344] dark:text-slate-100 truncate">
                              @{partnerName}
                            </span>
                            {isAdminChat && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[9px] font-black flex-shrink-0">
                                <Shield className="w-2.5 h-2.5" />
                                <span>Yönetici</span>
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {chat.lastMessage || 'Mesaj önizlemesi yok'}
                        </p>

                        <div className="text-[10px] text-slate-400 dark:text-slate-500 space-y-0.5 pt-0.5">
                          <div className="flex items-center gap-1">
                            <Clock className="w-3 h-3 flex-shrink-0" />
                            <span>Son: {formatDateTimeTr(chat.lastMessageTime || chat.createdAt)}</span>
                          </div>
                          <div>Oluşturma: {formatDateTimeTr(chat.createdAt)}</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Sağ / Mesaj Detay Paneli */}
              <div
                className={`flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-900 ${
                  selectedChat ? 'flex' : 'hidden md:flex'
                }`}
              >
                {!selectedChat ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400 space-y-2">
                    <MessageSquare className="w-8 h-8 text-sky-400 dark:text-slate-600" />
                    <p className="text-xs font-bold text-[#0c2344] dark:text-slate-200">
                      İncelemek için bir sohbet seçin
                    </p>
                    <p className="text-[11px] max-w-xs">
                      Sol taraftaki listeden bir sohbete dokunduğunuzda mesajlar salt okunur olarak burada görüntülenir.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Seçili Sohbet Üst Bilgisi */}
                    <div className="px-4 py-2.5 border-b border-sky-100 dark:border-slate-800 bg-sky-50/50 dark:bg-slate-900/95 flex items-center justify-between gap-2 flex-shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setSelectedChatId(null)}
                          className="md:hidden p-1.5 rounded-full bg-white dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-[#0c2344] dark:text-slate-200 cursor-pointer flex-shrink-0"
                          aria-label="Sohbet listesine dön"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-[#0c2344] dark:text-slate-100 truncate">
                              @{targetDisplayName} &harr; @{resolveUsernameForChat(selectedChat, selectedPartnerUid)}
                            </span>
                            {selectedChatInvolvesAdmin && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                <Shield className="w-3 h-3" />
                                <span>Yönetici Sohbeti</span>
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            Başlatan: @{resolveUsernameForChat(selectedChat, selectedChat.starterUserId)} &bull; Oluşturma: {formatDateTimeTr(selectedChat.createdAt)}
                          </p>
                        </div>
                      </div>

                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex-shrink-0">
                        Salt Okunur
                      </span>
                    </div>

                    {/* Mesaj Listesi */}
                    <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/60 dark:bg-slate-950/60">
                      {isLoadingMessages ? (
                        <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
                          <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                          <span>Mesajlar yükleniyor...</span>
                        </div>
                      ) : messagesError ? (
                        <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 flex-shrink-0" />
                          <span>{messagesError}</span>
                        </div>
                      ) : messages.length === 0 ? (
                        <div className="py-14 text-center text-xs text-slate-500 dark:text-slate-400">
                          Bu sohbette kayıtlı mesaj bulunmamaktadır.
                        </div>
                      ) : (
                        messages.map((msg) => {
                          const isSelectedUserSender = msg.senderId === user.uid;
                          const isAdminSender = msg.senderId === ADMIN_UID;
                          const senderLabel = resolveUsernameForChat(selectedChat, msg.senderId);
                          const isOncePhoto = msg.type === 'photo' && msg.photoMode === 'once';

                          return (
                            <div
                              key={msg.id}
                              className={`p-3 rounded-2xl border text-xs space-y-1.5 ${
                                isSelectedUserSender
                                  ? 'bg-white dark:bg-slate-900 border-sky-200/90 dark:border-slate-700'
                                  : 'bg-sky-50/70 dark:bg-slate-800/80 border-sky-100 dark:border-slate-700/80'
                              }`}
                            >
                              {/* Mesaj Üst Meta */}
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-extrabold text-[#0c2344] dark:text-slate-100">
                                    @{senderLabel}
                                  </span>
                                  {isAdminSender && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[9px] font-black">
                                      YÖNETİCİ
                                    </span>
                                  )}
                                  {isSelectedUserSender && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-teal-100 dark:bg-teal-500/20 text-teal-800 dark:text-teal-300 text-[9px] font-bold">
                                      Seçili Kullanıcı
                                    </span>
                                  )}
                                  {/* Tür Rozeti */}
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                    {msg.type === 'photo' ? (
                                      <>
                                        <Camera className="w-3 h-3" />
                                        <span>{isOncePhoto ? 'Tek Seferlik Fotoğraf' : 'Fotoğraf'}</span>
                                      </>
                                    ) : msg.type === 'audio' ? (
                                      <>
                                        <Mic className="w-3 h-3" />
                                        <span>Sesli Mesaj</span>
                                      </>
                                    ) : msg.type === 'system' ? (
                                      <>
                                        <Info className="w-3 h-3" />
                                        <span>Sistem</span>
                                      </>
                                    ) : (
                                      <>
                                        <FileText className="w-3 h-3" />
                                        <span>Metin</span>
                                      </>
                                    )}
                                  </span>
                                  {msg.hiddenForSender && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[9px] font-semibold">
                                      Gönderen kendisinden gizledi
                                    </span>
                                  )}
                                </div>

                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  {formatDateTimeTr(msg.createdAt)}
                                </span>
                              </div>

                              {/* Mesaj İçeriği */}
                              {msg.type === 'text' && (
                                <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                                  {msg.content || '(Boş metin)'}
                                </p>
                              )}

                              {msg.type === 'system' && (
                                <p className="text-[11px] italic text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
                                  {msg.content}
                                </p>
                              )}

                              {msg.type === 'audio' && (
                                <div className="space-y-1.5 pt-0.5">
                                  {typeof msg.audioDuration === 'number' && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Süre: {msg.audioDuration} sn
                                    </p>
                                  )}
                                  {msg.content ? (
                                    <audio controls preload="metadata" src={msg.content} className="w-full h-9" />
                                  ) : (
                                    <p className="text-[11px] italic text-slate-400">Ses verisi bulunmuyor.</p>
                                  )}
                                </div>
                              )}

                              {msg.type === 'photo' && isOncePhoto && (
                                <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 space-y-1">
                                  <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300 text-[11px]">
                                    <Lock className="w-3.5 h-3.5 flex-shrink-0" />
                                    <span>
                                      Durum:{' '}
                                      {msg.onceState === 'viewed'
                                        ? 'Görüntülendi'
                                        : msg.onceState === 'unopened'
                                        ? 'Açılmadı'
                                        : 'Durum bilgisi yok'}
                                    </span>
                                  </div>
                                  {msg.onceState === 'viewed' && msg.openedAt && (
                                    <p className="text-[11px] text-amber-700 dark:text-amber-200/90">
                                      Görüntülenme Tarihi: {formatDateTimeTr(msg.openedAt)}
                                      {msg.openedBy
                                        ? ` (Açan: @${resolveUsernameForChat(selectedChat, msg.openedBy)})`
                                        : ''}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                    Tek seferlik fotoğrafın korumalı görsel içeriği bu ekranda okunmaz.
                                  </p>
                                </div>
                              )}

                              {msg.type === 'photo' && !isOncePhoto && (
                                <div className="space-y-1.5 pt-0.5">
                                  {msg.photoSource && (
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                      Kaynak: {msg.photoSource === 'camera' ? 'Kamera' : 'Galeri'}
                                    </p>
                                  )}
                                  {msg.content ? (
                                    <img
                                      src={msg.content}
                                      alt="Sohbet fotoğrafı"
                                      className="max-h-56 rounded-xl object-contain border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                                    />
                                  ) : (
                                    <p className="text-[11px] italic text-slate-400">
                                      Fotoğraf içeriği mevcut değil.
                                    </p>
                                  )}
                                </div>
                              )}

                              {msg.readAt && (
                                <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                  Okunma: {formatDateTimeTr(msg.readAt)}
                                </p>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;
};
