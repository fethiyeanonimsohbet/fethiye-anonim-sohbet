import React, { useState, useEffect } from 'react';
import {
  Search,
  MessageSquarePlus,
  EyeOff,
  AlertCircle,
  Trash2,
  ChevronRight,
  Image as ImageIcon,
} from 'lucide-react';
import {
  collection,
  query,
  where,
  onSnapshot,
  getDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, ADMIN_UID, getDisplayUsername, matchesUsernameSearch } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Chat, UserProfile, isUserOnline } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { PublicProfileModal } from '../components/PublicProfileModal';
import { HORIZONTAL_SCENERY_SRC } from '../components/Navbar';

import {
  getParticipantChatAnonIdentity,
  isPartnerAnonymousToViewer,
  isUserAnonymousToViewer,
  isValidAnonymousAlias,
} from '../utils/anonymousIdentity';

// Oturum içi sekme geçişlerinde anonim olmayan sohbet partnerlerinin tekrar yüklenmesini önleyen UID bazlı bellek önbelleği.
// Yalnızca gerçek profili açılmış/görünür sohbet satırlarında kullanılır; anonim sohbetlere asla sızdırılmaz.
const partnerProfileSessionCache = new Map<string, Record<string, UserProfile | null>>();

interface ChatsListViewProps {
  onSelectChat: (chatId: string) => void;
  onGoToDiscover: () => void;
  onUnreadTotalChange?: (total: number) => void;
}

export const ChatsListView: React.FC<ChatsListViewProps> = ({
  onSelectChat,
  onGoToDiscover,
  onUnreadTotalChange,
}) => {
  const {
    currentUser,
    isAdmin,
    blockedUserIds,
    hiddenChatIds,
    hideChat,
    lastReadTimes,
    isPrivateDataLoaded,
  } = useAuth();
  const initialCachedProfiles = React.useMemo(() => {
    if (!currentUser?.uid) return {};
    return partnerProfileSessionCache.get(currentUser.uid) || {};
  }, [currentUser?.uid]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [partnerProfiles, setPartnerProfiles] = useState<Record<string, UserProfile | null>>(
    initialCachedProfiles
  );
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [chatToDelete, setChatToDelete] = useState<{
    id: string;
    name: string;
    isPermanentAdminDelete: boolean;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [viewingProfileState, setViewingProfileState] = useState<{
    user: UserProfile;
    chatId: string;
  } | null>(null);
  const [chatsError, setChatsError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const hasRetriedTokenRef = React.useRef(false);
  const partnerProfilesRef = React.useRef<Record<string, UserProfile | null>>(initialCachedProfiles);

  React.useEffect(() => {
    partnerProfilesRef.current = partnerProfiles;
    if (currentUser?.uid) {
      partnerProfileSessionCache.set(currentUser.uid, partnerProfiles);
    }
  }, [partnerProfiles, currentUser?.uid]);

  React.useEffect(() => {
    hasRetriedTokenRef.current = false;
    const cached = currentUser?.uid ? partnerProfileSessionCache.get(currentUser.uid) || {} : {};
    partnerProfilesRef.current = cached;
    setPartnerProfiles(cached);
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser || !currentUser.emailVerified) {
      setIsLoading(false);
      return;
    }

    setChatsError(null);
    const chatsRef = collection(db, 'chats');
    const q = query(
      chatsRef,
      where('participantIds', 'array-contains', currentUser.uid)
    );

    let isCancelled = false;

    const unsubscribe = onSnapshot(
      q,
      async (snap) => {
        if (isCancelled) return;
        hasRetriedTokenRef.current = false;
        setChatsError(null);

        const list: Chat[] = [];
        const partnerIdsToFetch: string[] = [];

        snap.forEach((d) => {
          const c = { id: d.id, ...d.data() } as Chat;
          list.push(c);
          const pId = c.participantIds.find((id) => id !== currentUser.uid);
          const isPartnerAnon = isPartnerAnonymousToViewer(c, currentUser.uid);
          if (
            pId &&
            pId !== ADMIN_UID &&
            !isPartnerAnon &&
            !(pId in partnerProfilesRef.current) &&
            !partnerIdsToFetch.includes(pId)
          ) {
            partnerIdsToFetch.push(pId);
          }
        });

        // Sort: for normal users, pin admin-initiated chats at the top; then sort by lastMessageTime descending
        list.sort((a, b) => {
          if (currentUser.uid !== ADMIN_UID) {
            const aPinned =
              a.starterUserId === ADMIN_UID && a.participantIds.includes(ADMIN_UID);
            const bPinned =
              b.starterUserId === ADMIN_UID && b.participantIds.includes(ADMIN_UID);
            if (aPinned !== bPinned) {
              return aPinned ? -1 : 1;
            }
          }
          const ta = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
          const tb = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
          return tb - ta;
        });

        // Açık profili görünür olan sohbetlerin partner profillerini paralel çek;
        // ilk yüklemede isimlerin "Anonim" olarak anlık görünmesini önlemek için profil verileri hazır olunca listeyi aç.
        if (partnerIdsToFetch.length > 0) {
          const fetchedUpdates: Record<string, UserProfile | null> = {};
          await Promise.all(
            partnerIdsToFetch.map(async (pid) => {
              try {
                const pSnap = await getDoc(doc(db, 'users', pid));
                if (pSnap.exists()) {
                  fetchedUpdates[pid] = pSnap.data() as UserProfile;
                } else {
                  fetchedUpdates[pid] = null;
                }
              } catch (err) {
                console.warn('Error fetching partner:', err);
              }
            })
          );
          if (!isCancelled && Object.keys(fetchedUpdates).length > 0) {
            const merged = { ...partnerProfilesRef.current, ...fetchedUpdates };
            partnerProfilesRef.current = merged;
            if (currentUser?.uid) {
              partnerProfileSessionCache.set(currentUser.uid, merged);
            }
            setPartnerProfiles(merged);
          }
        }

        if (!isCancelled) {
          setChats(list);
          setIsLoading(false);
        }
      },
      async (err) => {
        const fbCode = (err as { code?: string })?.code || '';
        console.warn('Sohbet listesi dinleyici hatası:', fbCode, err);

        // E-posta yeni doğrulandıysa ID token Firestore akışına henüz yansımamış olabilir;
        // tek seferlik zorunlu token yenilemesi yapıp dinleyiciyi yeniden kur.
        if (
          fbCode === 'permission-denied' &&
          !hasRetriedTokenRef.current &&
          auth.currentUser
        ) {
          hasRetriedTokenRef.current = true;
          try {
            await auth.currentUser.reload();
            await auth.currentUser.getIdToken(true);
            await new Promise((resolve) => setTimeout(resolve, 250));
            if (!isCancelled) {
              setRetryCount((prev) => prev + 1);
              return;
            }
          } catch (tokenErr) {
            console.warn('Sohbet listesi token yenileme hatası:', tokenErr);
          }
        }

        if (!isCancelled) {
          setChatsError(
            fbCode === 'permission-denied'
              ? 'Sohbet listesine erişim yetkisi doğrulanamadı. Lütfen tekrar deneyin veya çıkış yapıp yeniden giriş yapın.'
              : 'Sohbetler yüklenirken bir hata oluştu. Lütfen tekrar deneyin.'
          );
          setIsLoading(false);
        }
      }
    );

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [currentUser?.uid, currentUser?.emailVerified, retryCount]);

  const isCurrentUserAdmin = currentUser?.uid === ADMIN_UID;
  const isVerifiedAdmin = Boolean(isAdmin && currentUser?.uid === ADMIN_UID);

  // Yalnızca chat.starterUserId === ADMIN_UID olan sohbetler normal kullanıcı tarafında yönetici sohbeti sayılır
  const isAdminInitiatedChat = (c: Chat): boolean =>
    Boolean(
      currentUser?.uid &&
        !isCurrentUserAdmin &&
        c.starterUserId === ADMIN_UID &&
        c.participantIds.includes(ADMIN_UID)
    );

  // Yalnızca doğrulanmış yönetici hesabı (ADMIN_UID), kendi başlattığı ve katılımcısı olduğu sohbetleri iki taraftan kalıcı silebilir
  const isAdminPermanentDeleteEligible = (c: Chat): boolean =>
    Boolean(
      isVerifiedAdmin &&
        c.starterUserId === ADMIN_UID &&
        Array.isArray(c.participantIds) &&
        c.participantIds.includes(ADMIN_UID)
    );

  const permanentlyDeleteAdminChat = async (chatId: string) => {
    if (!isVerifiedAdmin || !currentUser?.uid || currentUser.uid !== ADMIN_UID) {
      throw new Error('Bu işlem yalnızca doğrulanmış yönetici hesabında kullanılabilir.');
    }

    const chatRef = doc(db, 'chats', chatId);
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
    const msgsRef = collection(db, 'chats', chatId, 'messages');
    const msgsSnap = await getDocs(msgsRef);

    const deleteGroups: Array<Array<ReturnType<typeof doc>>> = msgsSnap.docs.map((mDoc) => {
      const mData = mDoc.data() as Record<string, unknown>;
      const msgRef = doc(db, 'chats', chatId, 'messages', mDoc.id);
      if (mData.type === 'photo' && mData.photoMode === 'once') {
        const payloadRef = doc(db, 'chats', chatId, 'messages', mDoc.id, 'payload', 'data');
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

  const confirmDeleteChat = async () => {
    if (!chatToDelete) return;
    const targetChat = chats.find((c) => c.id === chatToDelete.id);
    if (targetChat && isAdminInitiatedChat(targetChat)) {
      setChatToDelete(null);
      return;
    }
    setIsDeleting(true);
    setDeleteError(null);
    try {
      if (chatToDelete.isPermanentAdminDelete) {
        if (!isVerifiedAdmin || (targetChat && !isAdminPermanentDeleteEligible(targetChat))) {
          throw new Error('Bu sohbet için iki taraftan kalıcı silme yetkisi doğrulanamadı.');
        }
        await permanentlyDeleteAdminChat(chatToDelete.id);
      } else {
        await hideChat(chatToDelete.id);
      }
      setChatToDelete(null);
    } catch (err: unknown) {
      console.error('Sohbet silinirken hata:', err);
      const rawMsg = (err as Error)?.message || '';
      const fbCode = (err as { code?: string })?.code || '';
      setDeleteError(
        fbCode === 'permission-denied'
          ? 'Yetki hatası nedeniyle sohbet ve mesajlar kalıcı olarak silinemedi. Lütfen yönetici oturumunuzu kontrol edip tekrar deneyin.'
          : rawMsg || 'Sohbet silinemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Engellenen sohbeti tespit et (ben engellemişsem veya karşı taraf beni engellemişse)
  const isChatBlocked = (c: Chat): boolean => {
    const partnerId = c.participantIds.find((id) => id !== currentUser?.uid);
    const blockedByMe = Boolean(partnerId && blockedUserIds.includes(partnerId));
    const blockedByPartner = Boolean(
      partnerId && Array.isArray(c.blockedByUserIds) && c.blockedByUserIds.includes(partnerId)
    );
    return blockedByMe || blockedByPartner;
  };

  // 1. Yalnızca kullanıcının kendi "Sohbeti Listemden Sil" (hiddenChatIds) ile gizlediği sohbetleri çıkar:
  // Yönetici tarafından başlatılan sohbetler normal kullanıcı tarafından gizlenemez/kaldırılamaz.
  // Engellenen sohbetler hem engelleyen hem de engellenen kullanıcının listesinde kalır.
  const activeChats = chats.filter(
    (c) => isAdminInitiatedChat(c) || !hiddenChatIds.includes(c.id)
  );
  const unblockedActiveChats = activeChats.filter((c) => !isChatBlocked(c));
  const unblockedActiveChatIdsKey = unblockedActiveChats.map((c) => c.id).sort().join(',');
  const blockedKey = blockedUserIds.slice().sort().join(',');
  const blockedByChatKey = activeChats
    .map((c) => `${c.id}:${Array.isArray(c.blockedByUserIds) ? c.blockedByUserIds.slice().sort().join(',') : ''}`)
    .sort()
    .join('|');

  // Real-time unread messages counter per chat (yalnızca engellenmemiş aktif sohbetler için)
  useEffect(() => {
    if (!currentUser || unblockedActiveChats.length === 0) {
      setUnreadCounts({});
      return;
    }

    const activeUnblockedIds = new Set(unblockedActiveChats.map((c) => c.id));
    setUnreadCounts((prev) => {
      const next: Record<string, number> = {};
      let changed = false;
      Object.keys(prev).forEach((id) => {
        if (activeUnblockedIds.has(id)) {
          next[id] = prev[id];
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    const unsubs: Array<() => void> = [];

    unblockedActiveChats.forEach((c) => {
      const msgsRef = collection(db, 'chats', c.id, 'messages');
      const unsub = onSnapshot(
        msgsRef,
        (snap) => {
          const lastRead = lastReadTimes[c.id] || '';
          let count = 0;
          snap.forEach((d) => {
            const data = d.data();
            const senderId = data.senderId as string;
            const createdAt = (data.createdAt as string) || '';

            // Kullanıcının kendi gönderdiği mesajlar asla okunmamış sayılmaz
            if (senderId === currentUser.uid) return;

            // Alıcının cihazına mesaj ulaştığında (yalnızca açık ve engellenmemiş sohbetlerde): 'sent' durumundaki mesajı 'delivered' olarak teyit et
            const partnerId = c.participantIds.find((id) => id !== currentUser.uid);
            const partnerExists = partnerId ? partnerProfiles[partnerId] !== null : true;
            if (data.status === 'sent' && c.status !== 'closed' && !isChatBlocked(c) && partnerExists) {
              try {
                updateDoc(doc(db, 'chats', c.id, 'messages', d.id), { status: 'delivered' }).catch(() => {});
              } catch {
                // sessizce geç
              }
            }

            if (lastRead) {
              if (createdAt > lastRead) {
                count++;
              }
            } else {
              // Özel veri henüz Firestore'dan yüklenmediyse ve yerel önbellekte yoksa
              // eski mesajları geçici olarak okunmamış sayıp rozeti 9+ ile yanıltma
              if (!isPrivateDataLoaded) return;
              count++;
            }
          });

          setUnreadCounts((prev) => {
            if (prev[c.id] === count) return prev;
            return { ...prev, [c.id]: count };
          });
        },
        (err) => {
          console.warn(`Okunmamış mesaj dinleyici uyarısı (${c.id}):`, err);
        }
      );
      unsubs.push(unsub);
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.uid, unblockedActiveChatIdsKey, blockedKey, blockedByChatKey, lastReadTimes, isPrivateDataLoaded]);

  // Alt menüdeki toplam sayı: YALNIZCA listede görünen engellenmemiş aktif sohbetlerin toplamı
  useEffect(() => {
    const total = unblockedActiveChats.reduce((sum, chat) => {
      return sum + (unreadCounts[chat.id] || 0);
    }, 0);
    onUnreadTotalChange?.(total);
  }, [unreadCounts, unblockedActiveChatIdsKey, onUnreadTotalChange]);

  const isScreenLoading = isLoading || (!isPrivateDataLoaded && chats.length === 0);

  const filteredChats = activeChats.filter((c) => {
    const partnerId = c.participantIds.find((id) => id !== currentUser?.uid);
    const isPartnerAnonymous = isPartnerAnonymousToViewer(c, currentUser?.uid);
    const partner = !isPartnerAnonymous && partnerId ? partnerProfiles[partnerId] : undefined;
    const partnerAnon = isPartnerAnonymous
      ? getParticipantChatAnonIdentity(c, partnerId)
      : null;
    const anonAlias = partnerAnon?.alias || (isValidAnonymousAlias(c.starterAnonAlias) ? c.starterAnonAlias : 'fethiyeanon');
    const queryLower = searchTerm.toLowerCase();

    if (!searchTerm) return true;
    if (isPartnerAnonymous) {
      return (
        anonAlias.toLowerCase().includes(queryLower.replace(/^@+/, '')) ||
        Boolean(c.lastMessage && c.lastMessage.toLowerCase().includes(queryLower))
      );
    }
    return (
      ((Boolean(partner) || partnerId === ADMIN_UID) &&
        matchesUsernameSearch(searchTerm, partnerId, partner?.username)) ||
      (c.lastMessage && c.lastMessage.toLowerCase().includes(queryLower))
    );
  });

  const formatChatTime = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
      }
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (d.toDateString() === yesterday.toDateString()) {
        return 'Dün';
      }
      return `${d.getDate()}/${d.getMonth() + 1}`;
    } catch {
      return '';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent">
      {/* Yuvarlatılmış Beyaz Arama Çubuğu */}
      <div className="px-3 pt-3 pb-2 flex-shrink-0">
        <div className="relative">
          <Search className="w-[18px] h-[18px] text-sky-950/70 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Sohbetlerde Ara"
            className="w-full pl-11 pr-4 py-2.5 text-sm bg-white/95 dark:bg-slate-900/95 rounded-full border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.08)] dark:shadow-none text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-teal-500 outline-none transition-all"
          />
        </div>
      </div>

      {/* Sohbet Kartları Listesi */}
      <div className="flex-1 overflow-y-auto px-3 pb-3 pt-1 space-y-2.5">
        {isScreenLoading ? (
          <div className="py-16 text-center text-slate-600 dark:text-slate-400 text-xs">
            <div className="w-7 h-7 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
            <span className="font-medium">Sohbetler yükleniyor...</span>
          </div>
        ) : chatsError ? (
          <div className="py-10 px-4 text-center flex flex-col items-center bg-white/90 dark:bg-slate-900 rounded-[26px] border border-white/80 dark:border-slate-800 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <p className="font-bold text-slate-800 dark:text-slate-100 text-sm mb-1">
              Sohbetler Yüklenemedi
            </p>
            <p className="max-w-xs text-slate-500 dark:text-slate-400 text-xs mb-4 leading-relaxed">
              {chatsError}
            </p>
            <button
              type="button"
              onClick={async () => {
                setIsLoading(true);
                setChatsError(null);
                hasRetriedTokenRef.current = false;
                try {
                  if (auth.currentUser) {
                    await auth.currentUser.reload();
                    await auth.currentUser.getIdToken(true);
                  }
                } catch {
                  // ignore
                }
                setRetryCount((prev) => prev + 1);
              }}
              className="px-5 py-2.5 bg-gradient-to-r from-teal-500 to-sky-900 text-white text-xs font-bold rounded-full shadow-md cursor-pointer"
            >
              Tekrar Dene
            </button>
          </div>
        ) : filteredChats.length === 0 ? (
          <div className="py-12 px-5 text-center text-slate-500 dark:text-slate-400 text-xs flex flex-col items-center bg-white/90 dark:bg-slate-900 rounded-[28px] border border-white/80 dark:border-slate-800 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-3">
              <MessageSquarePlus className="w-7 h-7" />
            </div>
            <p className="font-extrabold text-slate-800 dark:text-slate-100 text-sm mb-1">
              {searchTerm ? 'Aranan kriterlere uygun sohbet bulunamadı' : 'Henüz aktif bir sohbet yok'}
            </p>
            <p className="max-w-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
              Kullanıcı adıyla arkadaşınızı aramak veya anonim üyeleri incelemek için Keşfet & Ara sekmesini kullanabilirsiniz.
            </p>
            <button
              onClick={onGoToDiscover}
              className="px-5 py-2.5 bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 text-white text-xs font-bold rounded-full shadow-md cursor-pointer transition-all"
            >
              Kullanıcı Ara & Sohbet Başlat
            </button>
          </div>
        ) : (
          filteredChats.map((c, index) => {
            const partnerId = c.participantIds.find((id) => id !== currentUser?.uid);
            const isPartnerAnonymous = isPartnerAnonymousToViewer(c, currentUser?.uid);
            const partner = !isPartnerAnonymous && partnerId ? partnerProfiles[partnerId] : undefined;
            const isPartnerDeleted = Boolean(
              !isPartnerAnonymous && partnerId && partnerId !== ADMIN_UID && partnerProfiles[partnerId] === null
            );
            const isClosed = c.status === 'closed' || isPartnerDeleted;
            const isAdminChat = isAdminInitiatedChat(c);
            const isPartnerProfileLoading = Boolean(
              !isAdminChat &&
                !isPartnerAnonymous &&
                !isPartnerDeleted &&
                partnerId &&
                partnerId !== ADMIN_UID &&
                !(partnerId in partnerProfiles)
            );
            const partnerAnon = isPartnerAnonymous
              ? getParticipantChatAnonIdentity(c, partnerId)
              : null;
            const anonAlias =
              partnerAnon?.alias ||
              (isValidAnonymousAlias(c.starterAnonAlias) ? c.starterAnonAlias : 'fethiyeanon');
            const rawUsername = getDisplayUsername(partnerId, partner?.username, '');
            const displayPartnerName = isAdminChat
              ? 'YÖNETİCİ'
              : isPartnerAnonymous
              ? anonAlias
              : isPartnerDeleted
              ? 'Silinmiş Hesap'
              : rawUsername || 'Kullanıcı';

            const incomingProfileReq =
              partnerId && currentUser?.uid ? c.profileRequests?.[partnerId] : undefined;
            const hasPendingIncomingProfileReq = Boolean(
              !isAdminChat &&
                !isClosed &&
                !isChatBlocked(c) &&
                c.isAnonymousChat === true &&
                c.starterUserId === currentUser?.uid &&
                isUserAnonymousToViewer(c, currentUser?.uid, partnerId) &&
                incomingProfileReq &&
                incomingProfileReq.requesterUid === partnerId &&
                incomingProfileReq.targetUid === currentUser?.uid &&
                incomingProfileReq.status === 'pending'
            );

            const lastMsg = c.lastMessage || 'Sohbet başladı...';
            const isPhotoPreview =
              lastMsg.includes('Fotoğraf') || lastMsg.startsWith('📷');
            const cleanPreviewText = lastMsg.replace(/^📷\s*/, '');
            const unread = isChatBlocked(c) ? 0 : (unreadCounts[c.id] || 0);

            return (
              <React.Fragment key={c.id}>
                <div
                  onClick={() => onSelectChat(c.id)}
                  className={`px-3 py-2.5 rounded-[24px] flex items-center justify-between gap-2 cursor-pointer transition-all active:scale-99 group ${
                    isAdminChat
                      ? 'bg-gradient-to-r from-amber-50/95 via-white/95 to-cyan-50/95 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35 hover:brightness-[1.02] border border-amber-300/90 dark:border-amber-500/45 shadow-[0_4px_18px_rgba(217,119,6,0.12)] dark:shadow-none'
                      : 'bg-white/95 dark:bg-slate-900/95 hover:bg-white dark:hover:bg-slate-800/90 border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.07)] dark:shadow-none'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <AvatarIcon
                      iconName={
                        isPartnerAnonymous
                          ? partnerAnon?.avatarIcon || c.starterAnonAvatarIcon || 'Ghost'
                          : partner?.avatarIcon || 'User'
                      }
                      photoUrl={isPartnerAnonymous ? undefined : partner?.photoUrl}
                      colorName={
                        isPartnerAnonymous
                          ? partnerAnon?.avatarColor || c.starterAnonAvatarColor || 'Turkuaz Ölüdeniz'
                          : partner?.avatarColor
                      }
                      size="md"
                      shape="circle"
                      disableEnlarge={isPartnerAnonymous}
                      isAdminBadge={isAdminChat}
                      showOnlineStatus={!isClosed && !isAdminChat && !isPartnerAnonymous && !isPartnerProfileLoading}
                      isOnline={!isClosed && !isAdminChat && !isPartnerAnonymous && isUserOnline(partner)}
                      isGhostMode={isPartnerAnonymous ? false : partner?.isGhostMode}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isAdminChat ? (
                          <>
                            <span className="font-black text-[15px] leading-tight tracking-wide text-[#061c4e] dark:text-amber-300 truncate">
                              YÖNETİCİ
                            </span>
                            <span className="text-[9.5px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-amber-400/25 text-amber-800 dark:text-amber-300 border border-amber-400/50 flex-shrink-0">
                              Resmi
                            </span>
                          </>
                        ) : isPartnerAnonymous ? (
                          <span className="font-extrabold text-[15px] leading-tight text-left truncate text-[#0c2344] dark:text-slate-100 select-none">
                            {displayPartnerName}
                          </span>
                        ) : isPartnerProfileLoading ? (
                          <span
                            className="inline-block h-4 w-28 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse"
                            aria-label="Kullanıcı yükleniyor"
                          />
                        ) : (
                          <button
                            type="button"
                            disabled={!partner}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (partner) {
                                setViewingProfileState({ user: partner, chatId: c.id });
                              }
                            }}
                            className={`font-extrabold text-[15px] leading-tight text-left truncate transition-colors ${
                              partner
                                ? 'text-[#0c2344] dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 cursor-pointer'
                                : 'text-slate-500 dark:text-slate-400 cursor-default'
                            }`}
                            title={partner ? 'Kullanıcı profilini görüntüle' : 'Bu hesap silinmiş'}
                          >
                            {displayPartnerName}
                          </button>
                        )}
                        {hasPendingIncomingProfileReq && (
                          <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-teal-800 dark:text-cyan-300 border border-teal-500/30 flex-shrink-0">
                            Profil İsteği
                          </span>
                        )}
                        {!isAdminChat && !isPartnerAnonymous && partner?.isGhostMode && !isClosed && (
                          <EyeOff className="w-3 h-3 text-slate-400 flex-shrink-0" />
                        )}
                        {isClosed && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex-shrink-0">
                            Kapalı
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-slate-600 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1">
                        {isPhotoPreview && (
                          <ImageIcon className="w-3.5 h-3.5 text-[#0c2344] dark:text-cyan-400 flex-shrink-0" />
                        )}
                        <span className="truncate">{cleanPreviewText}</span>
                      </p>
                    </div>
                  </div>

                  {/* Sağ Kısım: Saat + Okunmamış Sayısı + Sade Silme İkonu + Ok */}
                  <div className="flex items-center gap-1.5 flex-shrink-0 pl-1">
                    <div className="flex flex-col items-end gap-1 min-w-[34px]">
                      <span className="text-[11px] font-bold text-[#0c2344]/85 dark:text-slate-400">
                        {formatChatTime(c.lastMessageTime || c.createdAt)}
                      </span>
                      {unread > 0 && (
                        <span
                          className="min-w-[24px] h-[20px] px-1.5 bg-gradient-to-r from-teal-500 to-sky-900 text-white font-extrabold text-[11px] rounded-full flex items-center justify-center shadow-xs animate-in zoom-in-75"
                          title={`${unread} okunmamış mesaj`}
                        >
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </div>

                    {!isAdminChat && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(null);
                          setChatToDelete({
                            id: c.id,
                            name: displayPartnerName,
                            isPermanentAdminDelete: isAdminPermanentDeleteEligible(c),
                          });
                        }}
                        title={
                          isAdminPermanentDeleteEligible(c)
                            ? 'Sohbeti İki Taraftan Kalıcı Sil'
                            : 'Sohbeti Listemden Sil'
                        }
                        aria-label={
                          isAdminPermanentDeleteEligible(c)
                            ? `${displayPartnerName} yönetici sohbetini iki taraftan kalıcı sil`
                            : `${displayPartnerName} sohbetini listemden sil`
                        }
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-full transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <ChevronRight className="w-4 h-4 text-[#0c2344]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Uygulama içi Silme Onay Modalı */}
      {chatToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            if (!isDeleting) {
              setChatToDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-[28px] max-w-sm w-full overflow-hidden shadow-2xl border border-white/80 dark:border-slate-800 text-center animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Yatay Fethiye Manzaralı Kavisli Üst Başlık */}
            <div className="relative h-28 w-full overflow-hidden bg-sky-700 flex-shrink-0">
              <img
                src={HORIZONTAL_SCENERY_SRC}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setChatToDelete(null);
                  setDeleteError(null);
                }}
                aria-label="Kapat"
                className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-teal-600/80 hover:bg-teal-700/90 border border-white/60 text-white flex items-center justify-center shadow-md backdrop-blur-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="text-base leading-none font-bold">&times;</span>
              </button>
              <svg
                aria-hidden="true"
                viewBox="0 0 400 44"
                preserveAspectRatio="none"
                className="absolute bottom-0 left-0 right-0 w-full h-8 text-white dark:text-slate-900 pointer-events-none"
              >
                <path d="M0,44 L0,24 Q200,-6 400,24 L400,44 Z" fill="currentColor" />
              </svg>
            </div>

            {/* Çöp Kutusu İkon Rozeti */}
            <div className="relative -mt-12 z-10 mx-auto w-20 h-20 rounded-full border-4 border-white dark:border-slate-900 bg-rose-100 dark:bg-rose-500/20 shadow-md flex items-center justify-center">
              <Trash2 className="w-8 h-8 text-rose-600 dark:text-rose-400" />
            </div>

            <div className="px-5 pb-5 pt-2.5 space-y-3">
              <div>
                <h3 className="font-extrabold text-lg text-[#0c2344] dark:text-slate-100">
                  {chatToDelete.isPermanentAdminDelete
                    ? 'Yönetici Sohbetini Kalıcı Sil'
                    : 'Sohbeti Listeden Sil'}
                </h3>
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  {chatToDelete.name.replace(/^@/, '')}
                </p>
              </div>

              {chatToDelete.isPermanentAdminDelete ? (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 rounded-2xl px-3 py-2.5 leading-relaxed">
                  Bu yönetici sohbeti ve içindeki tüm mesajlar (varsa tek seferlik fotoğraf kayıtları dâhil) <strong>hem sizin hem de karşı tarafın sohbet listesinden ve veritabanından kalıcı olarak silinecektir</strong>. Bu işlem geri alınamaz.
                </p>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed px-1">
                  Bu sohbet yalnızca <strong>sizin</strong> listenizden kaldırılacaktır. Karşı tarafın mesaj geçmişi ve sohbet kaydı kesinlikle korunur.
                </p>
              )}

              {deleteError && (
                <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    setChatToDelete(null);
                    setDeleteError(null);
                  }}
                  className="flex-1 py-2.5 px-4 text-xs font-bold text-[#0c2344] dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-full shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={confirmDeleteChat}
                  className={`flex-[1.35] py-2.5 px-4 text-xs font-bold text-white hover:brightness-105 disabled:opacity-50 rounded-full transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer ${
                    chatToDelete.isPermanentAdminDelete
                      ? 'bg-gradient-to-r from-rose-500 to-rose-700 shadow-rose-700/25'
                      : 'bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-950 shadow-teal-700/25'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {chatToDelete.isPermanentAdminDelete
                      ? isDeleting
                        ? 'Kalıcı Siliniyor...'
                        : 'Evet, İki Taraftan Sil'
                      : isDeleting
                      ? 'Siliniyor...'
                      : 'Evet, Listemden Sil'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Herkese Açık Kullanıcı Profili Modalı */}
      {viewingProfileState && (
        <PublicProfileModal
          user={viewingProfileState.user}
          onClose={() => setViewingProfileState(null)}
          onStartChat={(targetUser) => {
            const exactChat = activeChats.find(
              (chat) =>
                chat.id === viewingProfileState.chatId &&
                chat.participantIds.includes(targetUser.uid)
            );
            const fallbackVisibleChat = activeChats.find(
              (chat) =>
                chat.participantIds.includes(targetUser.uid) &&
                !isPartnerAnonymousToViewer(chat, currentUser?.uid)
            );
            const targetChat = exactChat || fallbackVisibleChat;
            if (targetChat) {
              onSelectChat(targetChat.id);
            }
          }}
          currentUserId={currentUser?.uid}
        />
      )}
    </div>
  );
};
