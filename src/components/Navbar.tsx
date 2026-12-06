import React from 'react';
import { EyeOff, Shield, Bell } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AvatarIcon } from './AvatarIcon';

export const APP_LOGO_SRC =
  '/assets/aistudio/file_00000000e574820cb1497f1f7acb4b2f_3fb34b40.png';

export const HORIZONTAL_SCENERY_SRC =
  '/assets/aistudio/file_00000000b83481f4a528b99b21c14e4c_75bec84e.png';

interface NavbarProps {
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  isAdminView?: boolean;
  title?: string;
  subtitle?: string;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenProfile,
  onOpenNotifications,
  isAdminView = false,
  title,
  subtitle,
  leftAction,
  rightAction,
}) => {
  const { profile, isAdmin, hasUnreadNotifications } = useAuth();

  if (isAdminView) {
    return (
      <header className="relative h-16 px-3.5 overflow-hidden flex items-center justify-between flex-shrink-0 z-30 select-none bg-gradient-to-r from-sky-100/95 via-white/95 to-cyan-100/95 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border-b border-white/90 dark:border-slate-800 shadow-xs">
        {leftAction ? (
          <div className="relative z-10 flex items-center gap-2">{leftAction}</div>
        ) : (
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl overflow-hidden shadow-sm flex items-center justify-center bg-[#061c4e] flex-shrink-0">
              <img
                src={APP_LOGO_SRC}
                alt="Fethiye Anonim Sohbet Logosu"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block font-extrabold text-[15px] tracking-tight text-[#0c2344] dark:text-white truncate">
                Fethiye Anonim
              </span>
              <span className="block font-extrabold text-[15px] tracking-tight text-[#0c2344] dark:text-cyan-300 truncate">
                Sohbet
              </span>
            </div>
          </div>
        )}

        {rightAction ? (
          <div className="relative z-10 flex items-center gap-2">{rightAction}</div>
        ) : (
          <div className="relative z-10 flex items-center gap-2 flex-shrink-0">
            {isAdmin && (
              <span className="text-xs font-extrabold px-3 py-1.5 rounded-full bg-gradient-to-b from-amber-300 to-amber-400 text-[#0c2344] border border-amber-200 shadow-xs flex items-center gap-1.5 flex-shrink-0">
                <Shield className="w-3.5 h-3.5" />
                <span>Yönetici</span>
              </span>
            )}

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                className="relative w-10 h-10 rounded-full bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-[#0c2344] dark:text-slate-100 shadow-sm transition-all active:scale-95 cursor-pointer"
                title="Bildirimler"
                aria-label="Bildirimler"
              >
                <Bell className="w-[18px] h-[18px]" />
                {hasUnreadNotifications && (
                  <span
                    aria-label="Okunmamış bildirim var"
                    className="w-2.5 h-2.5 rounded-full bg-rose-500 absolute top-1.5 right-1.5 ring-2 ring-white dark:ring-slate-800"
                  />
                )}
              </button>
            )}

            {profile && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="p-0.5 rounded-full bg-white/90 dark:bg-slate-800 border border-white dark:border-slate-700 shadow-sm transition-all active:scale-95 cursor-pointer"
                title="Profil"
                aria-label="Profil"
              >
                <AvatarIcon
                  iconName={profile.avatarIcon}
                  photoUrl={profile.photoUrl}
                  colorName={profile.avatarColor}
                  size="sm"
                  shape="circle"
                  showOnlineStatus
                  isOnline={true}
                  isGhostMode={profile.isGhostMode}
                  disableEnlarge
                  className="[&>div]:w-9 [&>div]:h-9"
                />
              </button>
            )}
          </div>
        )}
      </header>
    );
  }

  return (
    <header className="relative h-16 px-3.5 overflow-hidden flex items-center justify-between flex-shrink-0 z-30 select-none bg-[#072a60] dark:bg-slate-950 shadow-sm">
      {/* Onaylı tasarımdaki yatay Fethiye koyu fotoğrafı */}
      <img
        src={HORIZONTAL_SCENERY_SRC}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />

      {/* Yalnızca metin okunabilirliği için hafif geçiş katmanı */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#041d4a]/70 via-[#041d4a]/20 to-[#041d4a]/15 dark:from-slate-950/80 dark:via-slate-950/45 dark:to-slate-950/55 pointer-events-none" />

      {leftAction ? (
        <div className="relative z-10 flex items-center gap-2">{leftAction}</div>
      ) : (
        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl overflow-hidden shadow-md shadow-cyan-500/20 flex items-center justify-center bg-[#061c4e] flex-shrink-0">
            <img
              src={APP_LOGO_SRC}
              alt="Fethiye Anonim Sohbet Logosu"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-[15px] leading-tight tracking-tight text-white drop-shadow-xs truncate">
                Fethiye Anonim
              </span>
              {isAdmin && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-400/25 text-amber-200 border border-amber-300/35 flex items-center gap-0.5 flex-shrink-0">
                  <Shield className="w-2.5 h-2.5" />
                  Yönetici
                </span>
              )}
            </div>
            <p className="text-sm font-black leading-tight text-cyan-300 drop-shadow-xs">
              Sohbet
            </p>
          </div>
        </div>
      )}

      {title && (
        <div className="relative z-10 text-center flex-1 mx-2">
          <h2 className="text-sm font-bold text-white truncate">{title}</h2>
          {subtitle && <p className="text-[11px] text-cyan-100 truncate">{subtitle}</p>}
        </div>
      )}

      {rightAction ? (
        <div className="relative z-10 flex items-center gap-2">{rightAction}</div>
      ) : profile ? (
        <div className="relative z-10 flex items-center gap-2 flex-shrink-0">
          {profile.isGhostMode && (
            <div
              className="flex items-center gap-1 text-[10px] font-bold text-purple-100 bg-purple-950/60 px-2 py-1 rounded-full border border-purple-300/30 backdrop-blur-xs"
              title="Hayalet Modu Aktif (Çevrimdışı görünüyorsunuz)"
            >
              <EyeOff className="w-3 h-3" />
              <span className="hidden sm:inline">Hayalet</span>
            </div>
          )}

          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative w-10 h-10 rounded-full bg-slate-950/65 hover:bg-slate-950/85 border border-white/25 flex items-center justify-center text-white shadow-md backdrop-blur-xs transition-all active:scale-95 cursor-pointer"
              title="Bildirimler"
              aria-label="Bildirimler"
            >
              <Bell className="w-[18px] h-[18px]" />
              {hasUnreadNotifications && (
                <span
                  aria-label="Okunmamış bildirim var"
                  className="w-2.5 h-2.5 rounded-full bg-rose-500 absolute top-1 right-1 ring-2 ring-slate-950"
                />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenProfile}
            className="p-0.5 rounded-full bg-cyan-400/30 hover:bg-cyan-400/50 border border-cyan-200/50 shadow-md transition-all active:scale-95 cursor-pointer"
            title="Profil"
            aria-label="Profil"
          >
            <AvatarIcon
              iconName={profile.avatarIcon}
              photoUrl={profile.photoUrl}
              colorName={profile.avatarColor}
              size="sm"
              shape="circle"
              showOnlineStatus
              isOnline={true}
              isGhostMode={profile.isGhostMode}
              disableEnlarge
              className="[&>div]:w-9 [&>div]:h-9"
            />
          </button>
        </div>
      ) : null}
    </header>
  );
};
