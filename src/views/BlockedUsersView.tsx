import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  UserX,
  Search,
  UserCheck,
  Loader2,
  ShieldCheck,
  X,
  AlertCircle,
} from 'lucide-react';
import { getDisplayUsername, matchesUsernameSearch } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { UserProfile, isUserOnline } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { PublicProfileModal } from '../components/PublicProfileModal';

interface BlockedUsersViewProps {
  onBack: () => void;
}

export const BlockedUsersView: React.FC<BlockedUsersViewProps> = ({ onBack }) => {
  const { blockedUserIds, getBlockedProfiles, unblockUser } = useAuth();

  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [unblockingUid, setUnblockingUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);

  // Engellenmiş kullanıcıların profillerini Firestore'dan yükle
  const loadBlockedProfiles = async () => {
    setIsLoading(true);
    setActionError(null);
    try {
      const list = await getBlockedProfiles();
      setProfiles(list);
    } catch (err) {
      console.warn('Engellenen profiller yüklenemedi:', err);
      setActionError('Engellenen kullanıcılar yüklenirken bir sorun oluştu.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBlockedProfiles();
  }, []);

  // blockedUserIds değiştiğinde (engeli kaldırıldığında) anında senkronize et
  useEffect(() => {
    setProfiles((prev) => prev.filter((p) => blockedUserIds.includes(p.uid)));
  }, [blockedUserIds]);

  const handleUnblock = async (targetUid: string) => {
    if (unblockingUid) return;
    setUnblockingUid(targetUid);
    setActionError(null);

    try {
      await unblockUser(targetUid);
      // Anında listeden kaldır
      setProfiles((prev) => prev.filter((p) => p.uid !== targetUid));
    } catch (err) {
      console.error('Engeli kaldırma hatası:', err);
      setActionError('Engel kaldırılamadı. Lütfen tekrar deneyin.');
    } finally {
      setUnblockingUid(null);
    }
  };

  const filteredProfiles = profiles.filter((p) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const isAnon = (p as UserProfile & { isAnonymousBlocked?: boolean }).isAnonymousBlocked;
    if (isAnon) {
      return p.username.toLowerCase().includes(term.replace(/^@+/, ''));
    }
    return (
      matchesUsernameSearch(searchTerm, p.uid, p.username) ||
      p.bio?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* 1. Üst Başlık */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 p-4 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
              title="Ayarlara Dön"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-base font-black text-slate-800 dark:text-slate-100">Engellenen Kullanıcılar</h2>
              <p className="text-[11px] text-slate-400">
                Engellediğiniz {blockedUserIds.length} kullanıcı
              </p>
            </div>
          </div>

          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-100 dark:border-rose-500/30">
            {blockedUserIds.length} kişi
          </span>
        </div>

        {/* 2. Arama Çubuğu (liste boş değilse) */}
        {profiles.length > 0 && (
          <div className="mt-3.5 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Engellenen kullanıcılar arasında ara..."
              className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:border-rose-500 transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                title="Aramayı Temizle"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {actionError && (
        <div className="mx-4 mt-3 p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* 3. Ana Liste */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-slate-400 text-xs">
            <Loader2 className="w-7 h-7 animate-spin text-rose-600" />
            <span className="font-medium">Engellenen kullanıcılar yükleniyor...</span>
          </div>
        ) : profiles.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center text-center px-4 max-w-sm mx-auto">
            <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-4 shadow-xs">
              <ShieldCheck className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="text-base font-extrabold text-slate-800 dark:text-slate-100">Engellenen Kullanıcı Yok</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Şu anda engellediğiniz herhangi bir kullanıcı bulunmuyor. Sohbet ekranından veya profil kartından engellediğiniz kişiler bu sayfada listelenir.
            </p>
          </div>
        ) : filteredProfiles.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-2">
              <Search className="w-6 h-6" />
            </div>
            <p className="font-bold text-slate-700 dark:text-slate-200">Sonuç Bulunamadı</p>
            <p className="text-slate-400 mt-1">"{searchTerm}" ile eşleşen engellenen kullanıcı yok.</p>
          </div>
        ) : (
          filteredProfiles.map((target) => {
            const isAnon = (target as UserProfile & { isAnonymousBlocked?: boolean }).isAnonymousBlocked;
            return (
              <div
                key={target.uid}
                onClick={() => {
                  if (!isAnon) {
                    setSelectedUser(target);
                  }
                }}
                className={`p-3.5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 transition-all flex items-center justify-between gap-3 shadow-xs dark:shadow-none ${
                  isAnon ? 'cursor-default' : 'hover:bg-rose-50/20 dark:hover:bg-slate-800/80 hover:border-rose-100 dark:hover:border-rose-500/30 cursor-pointer group'
                }`}
                title={isAnon ? 'Anonim engellenen kullanıcı' : 'Profili görüntülemek için dokunun'}
              >
                {/* Sol: Avatar + Bilgiler */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="flex-shrink-0">
                    <AvatarIcon
                      iconName={target.avatarIcon}
                      photoUrl={isAnon ? undefined : target.photoUrl}
                      colorName={target.avatarColor}
                      size="md"
                      disableEnlarge={isAnon}
                      showOnlineStatus={!isAnon}
                      isOnline={!isAnon && isUserOnline(target)}
                      isGhostMode={!isAnon && target.isGhostMode}
                    />
                  </div>

                  <div className="min-w-0 text-left flex-1">
                    <span className={`font-extrabold text-xs text-slate-800 dark:text-slate-100 block truncate ${isAnon ? 'select-none' : 'group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors'}`}>
                      {isAnon ? target.username : `@${getDisplayUsername(target.uid, target.username)}`}
                    </span>
                    {!isAnon && target.bio && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5 leading-snug">
                        {target.bio}
                      </p>
                    )}
                  </div>
                </div>

                {/* Sağ: Engeli Kaldır Butonu */}
                <button
                  type="button"
                  disabled={unblockingUid === target.uid}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUnblock(target.uid);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-200 dark:hover:border-emerald-500/30 text-xs font-bold transition-all flex items-center gap-1.5 flex-shrink-0 cursor-pointer disabled:opacity-50 active:scale-95 shadow-2xs"
                  title="Engeli Kaldır"
                >
                  {unblockingUid === target.uid ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Engeli Kaldır</span>
                    </>
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Profil Detay Modalı */}
      {selectedUser && (
        <PublicProfileModal
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </div>
  );
};
