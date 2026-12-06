import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  MessageCircle,
  UserPlus,
  UserCheck,
  Loader2,
  AlertCircle,
  Users,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db, getDisplayUsername } from '../firebase';
import { UserProfile, UserStats, isUserOnline } from '../types';
import { AvatarIcon } from './AvatarIcon';
import { HORIZONTAL_SCENERY_SRC } from './Navbar';
import { useAuth } from '../context/AuthContext';

interface PublicProfileModalProps {
  user: UserProfile | null;
  onClose: () => void;
  onStartChat?: (user: UserProfile) => void;
  currentUserId?: string;
}

export const PublicProfileModal: React.FC<PublicProfileModalProps> = ({
  user,
  onClose,
  onStartChat,
  currentUserId,
}) => {
  const { currentUser, userStats, isFollowing, followUser, unfollowUser, refreshFollowing } = useAuth();
  const [isFollowLoading, setIsFollowLoading] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const [followersCount, setFollowersCount] = useState<number | null>(null);

  const effectiveUserId = currentUserId || currentUser?.uid;
  const isOnline = isUserOnline(user);
  const isSelf = Boolean(user && effectiveUserId && effectiveUserId === user.uid);
  const following = Boolean(user && isFollowing(user.uid));

  // Keyboard Escape and Android Back Button (popstate) support
  useEffect(() => {
    if (!user) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    window.history.pushState({ publicProfileModal: true }, '');
    const handlePopState = () => {
      onClose();
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [user, onClose]);

  // Ensure latest following status when modal opens
  useEffect(() => {
    if (user?.uid && currentUser?.uid) {
      refreshFollowing(currentUser.uid);
    }
  }, [user?.uid, currentUser?.uid, refreshFollowing]);

  // Conditionally fetch followers count from /user_stats/{user.uid}
  useEffect(() => {
    if (!user) return;
    if (isSelf) {
      setFollowersCount(userStats?.followersCount ?? 0);
      return;
    }

    let isMounted = true;
    const fetchStats = async () => {
      try {
        const statsRef = doc(db, 'user_stats', user.uid);
        const snap = await getDoc(statsRef);
        if (snap.exists() && isMounted) {
          const data = snap.data() as UserStats;
          if (data.showFollowersCount) {
            setFollowersCount(data.followersCount ?? 0);
          } else {
            setFollowersCount(null);
          }
        } else if (isMounted) {
          setFollowersCount(null);
        }
      } catch {
        // Permission denied or doc not found (privacy enabled) -> hide count badge
        if (isMounted) {
          setFollowersCount(null);
        }
      }
    };

    fetchStats();
    return () => {
      isMounted = false;
    };
  }, [user?.uid, isSelf, userStats?.followersCount]);

  if (!user) return null;

  const handleToggleFollow = async () => {
    if (isFollowLoading) return;
    setFollowError(null);
    setIsFollowLoading(true);
    try {
      if (following) {
        await unfollowUser(user.uid);
        if (followersCount !== null) {
          setFollowersCount((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
        }
      } else {
        await followUser(user.uid);
        if (followersCount !== null) {
          setFollowersCount((prev) => (prev !== null ? prev + 1 : null));
        }
      }
    } catch (err: unknown) {
      console.error('Follow toggle error:', err);
      let msg = 'İşlem gerçekleştirilemedi. Lütfen tekrar deneyin.';
      if (err instanceof Error) {
        if (err.message.includes('e-posta')) {
          msg = 'Takip işlemi için e-posta adresinizi doğrulamalısınız.';
        } else if (err.message.includes('Kendinizi')) {
          msg = 'Kendinizi takip edemezsiniz.';
        } else if (err.message.includes('PERMISSION_DENIED') || err.message.includes('permission-denied')) {
          msg = 'Yetki doğrulanamadı veya kullanıcı bulunamadı.';
        } else if (!err.message.startsWith('{')) {
          msg = err.message;
        }
      }
      setFollowError(msg);
    } finally {
      setIsFollowLoading(false);
    }
  };

  return typeof document !== 'undefined'
    ? createPortal(
        <div
          className="fixed inset-0 z-[9990] bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
          onClick={onClose}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-[28px] max-w-sm w-full overflow-hidden shadow-2xl border border-white/80 dark:border-slate-800 relative animate-in zoom-in-95 duration-150 flex flex-col items-center text-center"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Yatay Fethiye Manzaralı Kavisli Üst Banner */}
            <div className="w-full h-28 relative overflow-hidden bg-sky-700 flex-shrink-0">
              <img
                src={HORIZONTAL_SCENERY_SRC}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
              <button
                type="button"
                onClick={onClose}
                className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-teal-600/80 hover:bg-teal-700/90 border border-white/60 text-white backdrop-blur-xs shadow-md transition-colors flex items-center justify-center cursor-pointer"
                title="Kapat"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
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

            {/* Kavis Üzerine Binen Profil Avatarı */}
            <div className="relative -mt-14 z-10 mb-2">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-white dark:border-slate-900 shadow-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <AvatarIcon
                  iconName={user.avatarIcon}
                  photoUrl={user.photoUrl}
                  colorName={user.avatarColor}
                  size="xl"
                  showOnlineStatus
                  isOnline={isOnline}
                  isGhostMode={user.isGhostMode}
                  className="w-full h-full [&>div]:rounded-full [&>div]:w-full [&>div]:h-full"
                />
              </div>
            </div>

            {/* Kullanıcı Adı, Durum ve Biyografi */}
            <div className="px-5 pb-5 w-full flex flex-col items-center">
              <h3 className="font-extrabold text-lg text-[#0c2344] dark:text-slate-100 leading-tight">
                @{getDisplayUsername(user.uid, user.username)}
              </h3>

              {/* Çevrimiçi Durumu & Takipçi Sayısı Hapları */}
              <div className="mt-2.5 flex items-center gap-2 flex-wrap justify-center">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-slate-800 border border-sky-200/80 dark:border-slate-700 text-xs font-semibold text-[#0c2344] dark:text-slate-200">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isOnline ? 'bg-emerald-500 shadow-xs ring-1 ring-emerald-300' : 'bg-rose-500 ring-1 ring-rose-300'
                    }`}
                  />
                  <span>{isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                </div>

                {followersCount !== null && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-teal-500/15 border border-sky-200/80 dark:border-teal-500/30 text-xs font-semibold text-[#0c2344] dark:text-teal-300 animate-in fade-in">
                    <Users className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>{followersCount} Takipçi</span>
                  </div>
                )}
              </div>

              {/* Bio (Biyografi) */}
              <div className="w-full mt-3.5 mb-4">
                {user.bio ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-sky-50/60 dark:bg-slate-800/80 p-3 rounded-2xl border border-sky-100 dark:border-slate-700/80 leading-relaxed max-h-28 overflow-y-auto">
                    {user.bio}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 italic py-1.5">
                    Henüz bir tanıtım yazısı eklenmemiş.
                  </p>
                )}
              </div>

              {/* Aksiyon Butonları: Takip Et / Takip Ediliyor ve Sohbet Başlat */}
              {!isSelf && (
                <div className="w-full space-y-2.5">
                  <button
                    type="button"
                    disabled={isFollowLoading}
                    onClick={handleToggleFollow}
                    className={`w-full py-3 px-4 rounded-full text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 active:scale-98 ${
                      following
                        ? 'bg-gradient-to-b from-sky-50 to-cyan-100/90 dark:from-slate-800 dark:to-slate-800 hover:from-rose-50 hover:to-rose-100 dark:hover:from-rose-500/15 dark:hover:to-rose-500/15 text-[#0c4a6e] dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 border border-sky-200/90 dark:border-slate-700 hover:border-rose-200 shadow-xs'
                        : 'bg-sky-100 dark:bg-teal-500/20 hover:bg-sky-200/80 dark:hover:bg-teal-500/30 text-[#0c4a6e] dark:text-teal-200 border border-sky-200 dark:border-teal-500/40 shadow-xs'
                    }`}
                    title={following ? 'Takipten Çıkmak İçin Dokunun' : 'Kullanıcıyı Takip Et'}
                  >
                    {isFollowLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-current" />
                    ) : following ? (
                      <>
                        <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Takip Ediliyor</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Takip Et</span>
                      </>
                    )}
                  </button>

                  {followError && (
                    <div className="p-2 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 text-left animate-in fade-in">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="flex-1">{followError}</span>
                    </div>
                  )}

                  {onStartChat && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartChat(user);
                      }}
                      className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-950 hover:brightness-105 active:scale-98 text-white text-sm font-bold shadow-lg shadow-teal-800/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Sohbet Başlat</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;
};
