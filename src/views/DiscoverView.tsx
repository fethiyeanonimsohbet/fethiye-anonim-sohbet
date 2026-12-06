import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  MessageCircle,
  UserPlus,
  AlertCircle,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import {
  collection,
  doc,
  documentId,
  getDocs,
  getDoc,
  query,
  orderBy,
  limit,
  startAfter,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { db, ADMIN_UID, getDisplayUsername, normalizeSearchUsername } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { UserProfile, isUserOnline } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { PublicProfileModal } from '../components/PublicProfileModal';

import { openOrStartPendingChat } from '../utils/chatNavigation';

interface DiscoverViewProps {
  onStartChat: (chatId: string, partner: UserProfile, isPending?: boolean) => void;
}

const DISCOVER_BATCH_SIZE = 20;
const FIRESTORE_POOL_PAGE_SIZE = 200;

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({ onStartChat }) => {
  const { currentUser, profile, blockedUserIds, hiddenChatIds } = useAuth();

  const [displayedUsers, setDisplayedUsers] = useState<UserProfile[]>([]);
  const [searchUsername, setSearchUsername] = useState('');
  const [searchedUser, setSearchedUser] = useState<UserProfile | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isStartingChat, setIsStartingChat] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [viewingProfileUser, setViewingProfileUser] = useState<UserProfile | null>(null);

  // Spark ücretsiz plan okuma kotasını korumak için sayfalama + tekrar etmeyen havuz takibi
  const eligiblePoolRef = useRef<Map<string, UserProfile>>(new Map());
  const lastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const hasMoreServerDocsRef = useRef<boolean>(true);
  const seenUidsRef = useRef<Set<string>>(new Set());
  const lastDisplayedUidsRef = useRef<Set<string>>(new Set());

  const filterEligibleList = useCallback(
    (items: UserProfile[]): UserProfile[] => {
      return items.filter(
        (u) =>
          u.uid !== currentUser?.uid &&
          !blockedUserIds.includes(u.uid) &&
          !u.isBanned &&
          (u.showInDiscover ?? true)
      );
    },
    [currentUser?.uid, blockedUserIds]
  );

  const fetchNextPoolPage = useCallback(async () => {
    if (!hasMoreServerDocsRef.current) return;

    const usersRef = collection(db, 'users');
    const q = lastDocRef.current
      ? query(
          usersRef,
          orderBy(documentId()),
          startAfter(lastDocRef.current),
          limit(FIRESTORE_POOL_PAGE_SIZE)
        )
      : query(usersRef, orderBy(documentId()), limit(FIRESTORE_POOL_PAGE_SIZE));

    const snap = await getDocs(q);
    if (snap.docs.length < FIRESTORE_POOL_PAGE_SIZE) {
      hasMoreServerDocsRef.current = false;
    }
    if (snap.docs.length > 0) {
      lastDocRef.current = snap.docs[snap.docs.length - 1];
    }

    snap.forEach((d) => {
      const u = d.data() as UserProfile;
      if (u?.uid) {
        eligiblePoolRef.current.set(u.uid, u);
      }
    });
  }, []);

  const pickNextRandomBatch = useCallback(
    async (isManualRefresh: boolean) => {
      try {
        if (eligiblePoolRef.current.size === 0) {
          await fetchNextPoolPage();
        }

        let eligible = filterEligibleList(Array.from(eligiblePoolRef.current.values()));
        let unseen = eligible.filter((u) => !seenUidsRef.current.has(u.uid));

        // Görülmemiş 20 kişi kalmadıysa ve sunucuda daha fazla kullanıcı sayfası varsa sıradaki sayfayı yükle
        while (unseen.length < DISCOVER_BATCH_SIZE && hasMoreServerDocsRef.current) {
          await fetchNextPoolPage();
          eligible = filterEligibleList(Array.from(eligiblePoolRef.current.values()));
          unseen = eligible.filter((u) => !seenUidsRef.current.has(u.uid));
        }

        let chosen: UserProfile[] = [];
        if (unseen.length >= DISCOVER_BATCH_SIZE) {
          chosen = shuffleArray(unseen).slice(0, DISCOVER_BATCH_SIZE);
        } else if (eligible.length <= DISCOVER_BATCH_SIZE) {
          // Toplam uygun havuz 20 veya daha azsa hepsini karıştırarak göster
          chosen = shuffleArray(eligible);
          seenUidsRef.current.clear();
        } else {
          // Havuzdaki tüm kişiler görüldüyse önce kalan görülmemişleri al,
          // sonra bir önceki ekrandaki kişileri hemen tekrar etmemek için önceliği diğerlerine ver
          const remainingUnseen = shuffleArray(unseen);
          const remainingIds = new Set(remainingUnseen.map((u) => u.uid));
          seenUidsRef.current.clear();

          const poolNotPrevious = shuffleArray(
            eligible.filter(
              (u) => !remainingIds.has(u.uid) && !lastDisplayedUidsRef.current.has(u.uid)
            )
          );
          const poolPrevious = shuffleArray(
            eligible.filter(
              (u) => !remainingIds.has(u.uid) && lastDisplayedUidsRef.current.has(u.uid)
            )
          );

          chosen = [
            ...remainingUnseen,
            ...poolNotPrevious,
            ...poolPrevious,
          ].slice(0, DISCOVER_BATCH_SIZE);
        }

        chosen.forEach((u) => seenUidsRef.current.add(u.uid));
        lastDisplayedUidsRef.current = new Set(chosen.map((u) => u.uid));
        setDisplayedUsers(chosen);
      } catch (err) {
        console.warn('Error fetching discover users:', err);
      } finally {
        if (isManualRefresh) {
          setIsRefreshing(false);
        } else {
          setIsLoading(false);
        }
      }
    },
    [fetchNextPoolPage, filterEligibleList]
  );

  // İlk açılışta havuzu yükle ve karıştırılmış 20 kişi seç
  useEffect(() => {
    eligiblePoolRef.current.clear();
    lastDocRef.current = null;
    hasMoreServerDocsRef.current = true;
    seenUidsRef.current.clear();
    lastDisplayedUidsRef.current.clear();
    setIsLoading(true);
    void pickNextRandomBatch(false);
  }, [currentUser?.uid, blockedUserIds, pickNextRandomBatch]);

  const handleRefreshDiscover = () => {
    if (isRefreshing || isLoading) return;
    setIsRefreshing(true);
    void pickNextRandomBatch(true);
  };

  const handleSearchUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setSearchedUser(null);

    const normalizedQuery = normalizeSearchUsername(searchUsername);
    const clean = normalizedQuery;
    const asciiNormalizedQuery = normalizedQuery
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c');

    if (!clean) {
      setSearchError('Lütfen aramak istediğiniz kullanıcı adını yazın.');
      return;
    }
    if (clean.length < 3) {
      setSearchError('Kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }

    setIsSearching(true);
    try {
      let targetUid: string | undefined;
      if (asciiNormalizedQuery === 'yonetici') {
        const adminUsernameSnap = await getDoc(doc(db, 'usernames', 'yönetici'));
        targetUid = adminUsernameSnap.exists()
          ? (adminUsernameSnap.data()?.uid as string | undefined) || ADMIN_UID
          : ADMIN_UID;
      } else {
        const uSnap = await getDoc(doc(db, 'usernames', clean));
        if (!uSnap.exists()) {
          setSearchError(`@${clean} kullanıcı adına sahip bir profil bulunamadı.`);
          return;
        }
        targetUid = uSnap.data()?.uid;
      }

      if (!targetUid) {
        setSearchError(`@${clean} kullanıcısının kaydı bulunamadı.`);
        return;
      }

      if (targetUid === currentUser?.uid) {
        setSearchError('Kendi kullanıcı adınızı aradınız. Kendinizle sohbet başlatamazsınız.');
        return;
      }

      if (blockedUserIds.includes(targetUid)) {
        setSearchError('Bu kullanıcı engellenmiş olduğu için sohbet başlatılamaz.');
        return;
      }

      const profileSnap = await getDoc(doc(db, 'users', targetUid));
      if (profileSnap.exists()) {
        const foundUser = profileSnap.data() as UserProfile;
        if ((foundUser.showInDiscover ?? true) === false || foundUser.isBanned) {
          setSearchError(`@${getDisplayUsername(foundUser.uid, clean, clean)} kullanıcı adına sahip bir profil bulunamadı.`);
          return;
        }
        setSearchedUser(foundUser);
      } else {
        setSearchError('Kullanıcı profili yüklenemedi.');
      }
    } catch (err) {
      console.warn('Search error:', err);
      setSearchError('Arama yapılırken bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleStartChatWithUser = async (targetUser: UserProfile) => {
    if (!currentUser || !profile) return;
    setIsStartingChat(targetUser.uid);
    try {
      await openOrStartPendingChat({
        currentUid: currentUser.uid,
        hasProfile: Boolean(profile),
        targetUser,
        blockedUserIds,
        hiddenChatIds,
        onStartChat,
      });
    } catch (err) {
      setSearchError((err as Error)?.message || 'Sohbet başlatılamadı.');
    } finally {
      setIsStartingChat(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-transparent px-3 pt-3 pb-3 space-y-3">
      {/* Kullanıcı Arama Alanı */}
      <div className="bg-white/95 dark:bg-slate-900/95 p-2 rounded-[28px] border border-white/90 dark:border-slate-800 shadow-[0_4px_18px_rgba(8,51,68,0.08)] dark:shadow-none space-y-2.5">
        <form onSubmit={handleSearchUser} className="flex items-center gap-2">
          <div className="flex-1 relative">
            <Search className="w-[17px] h-[17px] text-sky-950/70 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchUsername}
              onChange={(e) => setSearchUsername(e.target.value)}
              placeholder="Kullanıcı adı ile ara..."
              className="w-full pl-10 pr-3 py-2 text-xs sm:text-[13px] bg-slate-50/90 dark:bg-slate-800 rounded-full border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-500 outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-5 py-2 bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 disabled:opacity-50 text-white font-bold text-xs rounded-full shadow-md shadow-teal-800/20 transition-all flex items-center justify-center flex-shrink-0 cursor-pointer active:scale-95"
          >
            <span>{isSearching ? '...' : 'Ara'}</span>
          </button>
        </form>

        {searchError && (
          <div className="mx-1 mb-1 p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {searchedUser && (
          <div className="mx-1 mb-1 p-3 bg-cyan-50/80 dark:bg-teal-500/10 rounded-[22px] border border-cyan-200/80 dark:border-teal-500/30 flex items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <AvatarIcon
                iconName={searchedUser.avatarIcon}
                photoUrl={searchedUser.photoUrl}
                colorName={searchedUser.avatarColor}
                size="md"
                shape="circle"
                showOnlineStatus
                isOnline={isUserOnline(searchedUser)}
                isGhostMode={searchedUser.isGhostMode}
              />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setViewingProfileUser(searchedUser)}
                  className="font-extrabold text-[14px] text-[#0c2344] dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 hover:underline block truncate text-left transition-colors cursor-pointer"
                  title="Kullanıcı profilini görüntüle"
                >
                  @{getDisplayUsername(searchedUser.uid, searchedUser.username)}
                </button>
                <p
                  className={`text-[11.5px] font-medium mt-0.5 ${
                    isUserOnline(searchedUser)
                      ? 'text-teal-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isUserOnline(searchedUser) ? 'Çevrimiçi' : 'Çevrimdışı'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleStartChatWithUser(searchedUser)}
              disabled={isStartingChat === searchedUser.uid}
              className="px-3.5 py-2 bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 disabled:opacity-50 text-white font-bold text-xs rounded-full shadow-md flex items-center gap-1.5 flex-shrink-0 transition-transform active:scale-95 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{isStartingChat === searchedUser.uid ? 'Açılıyor...' : 'Sohbet Başlat'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Kullanıcılar Bölümü */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1.5">
          <div className="flex items-center gap-2">
            <UserPlus className="w-[18px] h-[18px] text-[#0c2344] dark:text-cyan-400" />
            <h4 className="text-[15px] font-extrabold text-[#0c2344] dark:text-slate-100 tracking-tight">
              Kullanıcılar
            </h4>
          </div>
          <span className="text-[11px] text-[#0c2344]/80 dark:text-slate-300 font-bold bg-white/75 dark:bg-slate-800/80 px-2.5 py-0.5 rounded-full border border-white/80 dark:border-slate-700">
            {displayedUsers.length} kişi
          </span>
        </div>

        <div className="space-y-2">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-slate-600 dark:text-slate-400">
              <div className="w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <span>Kullanıcılar yükleniyor...</span>
            </div>
          ) : displayedUsers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-white/90 dark:bg-slate-900 rounded-[24px] border border-white/80 dark:border-slate-800 p-4 shadow-sm">
              Şu an listelenen başka anonim üye bulunmuyor. Yukarıdaki arama kutusundan doğrudan kullanıcı adı arayabilirsiniz.
            </div>
          ) : (
            displayedUsers.map((u) => {
              const online = isUserOnline(u);
              return (
                <React.Fragment key={u.uid}>
                  <div
                    className="px-3 py-2.5 bg-white/95 dark:bg-slate-900/95 hover:bg-white dark:hover:bg-slate-800/90 rounded-[24px] border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.07)] dark:shadow-none flex items-center justify-between gap-2.5 transition-all"
                  >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <AvatarIcon
                          iconName={u.avatarIcon}
                          photoUrl={u.photoUrl}
                          colorName={u.avatarColor}
                          size="md"
                          shape="circle"
                          showOnlineStatus
                          isOnline={online}
                          isGhostMode={u.isGhostMode}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingProfileUser(u)}
                              className="font-extrabold text-[14.5px] text-[#0c2344] dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 truncate text-left transition-colors cursor-pointer"
                              title="Kullanıcı profilini görüntüle"
                            >
                              @{getDisplayUsername(u.uid, u.username)}
                            </button>
                            {u.isGhostMode && (
                              <EyeOff className="w-3 h-3 text-slate-400 flex-shrink-0" />
                            )}
                          </div>
                          <p
                            className={`text-[12px] font-medium mt-0.5 ${
                              online
                                ? 'text-slate-600 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {online ? 'Çevrimiçi' : 'Çevrimdışı'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartChatWithUser(u)}
                        disabled={isStartingChat === u.uid}
                        className="px-3.5 py-2 bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 disabled:opacity-50 text-white font-bold text-xs rounded-full shadow-md shadow-teal-800/20 transition-all active:scale-95 flex items-center gap-1.5 flex-shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isStartingChat === u.uid ? 'Açılıyor...' : 'Sohbet Başlat'}</span>
                      </button>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Yenile Alt Bölümü */}
        {!isLoading && (
          <div className="pt-2 pb-2 flex justify-center">
            <button
              type="button"
              onClick={handleRefreshDiscover}
              disabled={isRefreshing}
              className="group flex flex-col items-center justify-center px-6 py-2.5 rounded-3xl hover:bg-white/45 dark:hover:bg-slate-800/60 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-6 h-6 text-[#0e6b85] dark:text-cyan-400 mb-0.5 transition-transform ${
                  isRefreshing ? 'animate-spin' : 'group-hover:rotate-90 duration-300'
                }`}
              />
              <span className="text-sm font-extrabold text-[#0b5e77] dark:text-cyan-300 leading-tight">
                {isRefreshing ? 'Yenileniyor...' : 'Yenile'}
              </span>
              <span className="text-[11px] font-medium text-[#0c2344]/80 dark:text-slate-400">
                Sayfayı yenilemek için dokun
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Herkese Açık Kullanıcı Profili Modalı */}
      {viewingProfileUser && (
        <PublicProfileModal
          user={viewingProfileUser}
          onClose={() => setViewingProfileUser(null)}
          onStartChat={handleStartChatWithUser}
          currentUserId={currentUser?.uid}
        />
      )}
    </div>
  );
};
