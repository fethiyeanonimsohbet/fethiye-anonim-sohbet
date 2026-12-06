import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  Search,
  UserMinus,
  Loader2,
  Users,
  Compass,
  X,
  MessageCircle,
  AlertCircle,
} from 'lucide-react';
import { getDisplayUsername, matchesUsernameSearch } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { UserProfile, isUserOnline } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';

import { PublicProfileModal } from '../components/PublicProfileModal';
import { openOrStartPendingChat } from '../utils/chatNavigation';

interface FollowingViewProps {
  onGoToDiscover?: () => void;
  onStartChat?: (chatId: string, partner: UserProfile, isPending?: boolean) => void;
}

export const FollowingView: React.FC<FollowingViewProps> = ({
  onGoToDiscover,
  onStartChat,
}) => {
  const {
    currentUser,
    profile,
    blockedUserIds,
    hiddenChatIds,
    followingSet,
    getFollowingProfiles,
    unfollowUser,
  } = useAuth();

  const [followingProfiles, setFollowingProfiles] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [appliedSearchTerm, setAppliedSearchTerm] = useState('');
  const [unfollowingUid, setUnfollowingUid] = useState<string | null>(null);
  const [startingChatUid, setStartingChatUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedProfileUser, setSelectedProfileUser] = useState<UserProfile | null>(null);

  // Takip edilen profilleri Firestore'dan yükle
  const loadProfiles = async () => {
    setIsLoading(true);
    try {
      const list = await getFollowingProfiles();
      setFollowingProfiles(list);
    } catch (err) {
      console.warn('Could not load following profiles:', err);
      setActionError('Takip edilenler listesi yüklenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadProfiles();
  }, []);

  // followingSet değiştiğinde (takipten çıkıldığında) listeyi anında senkronize et
  useEffect(() => {
    setFollowingProfiles((prev) => prev.filter((p) => followingSet.has(p.uid)));
  }, [followingSet]);

  const handleUnfollow = async (targetUid: string) => {
    if (unfollowingUid) return;
    setActionError(null);
    setUnfollowingUid(targetUid);
    try {
      await unfollowUser(targetUid);
      setFollowingProfiles((prev) => prev.filter((p) => p.uid !== targetUid));
    } catch (err) {
      console.error('Unfollow error:', err);
      setActionError('Takipten çıkılamadı. Lütfen tekrar deneyin.');
    } finally {
      setUnfollowingUid(null);
    }
  };

  const handleStartChatWithPartner = async (targetUser: UserProfile) => {
    if (!currentUser || !profile || !onStartChat) return;
    setActionError(null);
    setStartingChatUid(targetUser.uid);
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
      setActionError((err as Error)?.message || 'Sohbet başlatılamadı. Lütfen tekrar deneyin.');
    } finally {
      setStartingChatUid(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearchTerm(searchTerm.trim());
  };

  const effectiveQuery = (appliedSearchTerm || searchTerm).trim().toLowerCase();

  // Arama filtresi
  const filteredProfiles = followingProfiles.filter((p) => {
    if (!effectiveQuery) return true;
    return (
      matchesUsernameSearch(effectiveQuery, p.uid, p.username) ||
      p.bio?.toLowerCase().includes(effectiveQuery)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent">
      {/* 1. Üst Başlık ve Arama Alanı */}
      <div className="px-3 pt-3 pb-2 space-y-2.5 flex-shrink-0">
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-[24px] border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.08)] dark:shadow-none px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserPlus className="w-5 h-5 text-[#0c2344] dark:text-cyan-400 flex-shrink-0" />
            <h2 className="text-[16px] font-black text-[#0c2344] dark:text-slate-100 truncate tracking-tight">
              Takip Edilenler
            </h2>
          </div>

          <span className="text-xs font-extrabold px-3.5 py-1 rounded-full bg-gradient-to-r from-teal-500 to-sky-900 text-white shadow-xs flex-shrink-0">
            {followingSet.size} Takip
          </span>
        </div>

        {/* Arama Çubuğu */}
        {followingProfiles.length > 0 && (
          <form
            onSubmit={handleSearchSubmit}
            className="bg-white/95 dark:bg-slate-900/95 p-1.5 rounded-full border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.08)] dark:shadow-none flex items-center gap-2"
          >
            <div className="flex-1 relative min-w-0">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#0c2344]/70 dark:text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  if (!e.target.value.trim()) {
                    setAppliedSearchTerm('');
                  }
                }}
                placeholder="Takip ettiğin kullanıcıda ara..."
                className="w-full pl-9 pr-7 py-2 rounded-full bg-transparent text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setAppliedSearchTerm('');
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                  title="Aramayı Temizle"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-full bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 text-white font-bold text-xs shadow-sm transition-all active:scale-95 flex-shrink-0 cursor-pointer"
            >
              Ara
            </button>
          </form>
        )}

        {actionError && (
          <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span className="truncate">{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-0.5 text-rose-500 hover:text-rose-700 cursor-pointer flex-shrink-0"
              aria-label="Hata mesajını kapat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Ana Liste İçeriği */}
      <div className="flex-1 overflow-y-auto px-3 pb-32 pt-1 space-y-2">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-slate-600 dark:text-slate-400 text-xs">
            <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
            <span className="font-medium">Takip edilen kişiler yükleniyor...</span>
          </div>
        ) : followingProfiles.length === 0 ? (
          <div className="py-14 flex flex-col items-center justify-center text-center px-5 max-w-sm mx-auto bg-white/95 dark:bg-slate-900 rounded-[28px] border border-white/85 dark:border-slate-800 shadow-sm mt-2">
            <div className="w-16 h-16 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-4 shadow-xs">
              <Users className="w-8 h-8" />
            </div>
            <h3 className="text-base font-extrabold text-[#0c2344] dark:text-slate-100">
              Henüz Kimseyi Takip Etmiyorsunuz
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Fethiye anonim topluluğundaki diğer üyeleri keşfedip profillerini takip ederek bu sayfadan kolayca iletişim kurabilirsiniz.
            </p>
            {onGoToDiscover && (
              <button
                type="button"
                onClick={onGoToDiscover}
                className="mt-5 px-5 py-2.5 rounded-full bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 text-white font-bold text-xs flex items-center gap-2 shadow-md transition-all active:scale-98 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Kişileri Keşfet</span>
              </button>
            )}
          </div>
        ) : filteredProfiles.length === 0 ? (
          <div className="py-12 px-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-white/95 dark:bg-slate-900 rounded-[24px] border border-white/85 dark:border-slate-800 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <Search className="w-6 h-6" />
            </div>
            <p className="font-bold text-slate-700 dark:text-slate-200">Sonuç Bulunamadı</p>
            <p className="text-slate-400 mt-1">"{effectiveQuery}" ile eşleşen takip edilen üye yok.</p>
          </div>
        ) : (
          filteredProfiles.map((target) => {
            const online = isUserOnline(target);
            const isStarting = startingChatUid === target.uid;
            const isUnfollowing = unfollowingUid === target.uid;

            return (
              <React.Fragment key={target.uid}>
                <div
                  onClick={() => setSelectedProfileUser(target)}
                  className="p-2.5 sm:p-3 bg-white/95 dark:bg-slate-900/95 hover:bg-white dark:hover:bg-slate-800/90 rounded-[24px] border border-white/90 dark:border-slate-800 shadow-[0_4px_16px_rgba(8,51,68,0.07)] dark:shadow-none transition-all flex items-center justify-between gap-2 cursor-pointer group"
                  title="Profili görüntülemek için dokunun"
                >
                    {/* Sol: Yuvarlak Avatar + Kullanıcı Adı & Çevrimiçi Durumu */}
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="relative flex-shrink-0">
                        <AvatarIcon
                          iconName={target.avatarIcon}
                          photoUrl={target.photoUrl}
                          colorName={target.avatarColor}
                          size="md"
                          shape="circle"
                          showOnlineStatus
                          isOnline={online}
                          isGhostMode={target.isGhostMode}
                        />
                      </div>

                      <div className="min-w-0 text-left flex-1">
                        <p className="font-extrabold text-[13.5px] sm:text-[14.5px] text-[#0c2344] dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors truncate">
                          @{getDisplayUsername(target.uid, target.username)}
                        </p>
                        <p
                          className={`text-[11px] font-medium mt-0.5 truncate ${
                            online
                              ? 'text-slate-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {online ? 'Çevrimiçi' : 'Çevrimdışı'}
                        </p>
                      </div>
                    </div>

                    {/* Sağ: Sohbet + Takibi Bırak Butonları (360px uyumlu sıkı yerleştirme) */}
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        disabled={isStarting}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleStartChatWithPartner(target);
                        }}
                        className="px-2.5 sm:px-3 py-1.5 rounded-full bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 text-white text-[11px] font-bold shadow-xs transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95 whitespace-nowrap"
                        title="Sohbet Aç"
                      >
                        {isStarting ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <MessageCircle className="w-3 h-3" />
                        )}
                        <span>Sohbet</span>
                      </button>

                      <button
                        type="button"
                        disabled={isUnfollowing}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUnfollow(target.uid);
                        }}
                        className="px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-[#0c2344] dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/90 dark:border-slate-700 hover:border-rose-200 dark:hover:border-rose-500/30 text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95 shadow-2xs whitespace-nowrap"
                        title="Takibi Bırak"
                      >
                        {isUnfollowing ? (
                          <Loader2 className="w-3 h-3 animate-spin text-rose-500" />
                        ) : (
                          <>
                            <UserMinus className="w-3 h-3" />
                            <span>Takibi Bırak</span>
                          </>
                        )}
                      </button>
                    </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* 3. Profil Detay Modalı */}
      {selectedProfileUser && (
        <PublicProfileModal
          user={selectedProfileUser}
          onClose={() => setSelectedProfileUser(null)}
          onStartChat={(user) => {
            setSelectedProfileUser(null);
            void handleStartChatWithPartner(user);
          }}
        />
      )}
    </div>
  );
};
