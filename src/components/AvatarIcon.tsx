import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Waves,
  Palmtree,
  Compass,
  Wind,
  Sun,
  Mountain,
  Anchor,
  Fish,
  Sparkles,
  Shield,
  Flame,
  Ghost,
  User,
  EyeOff,
  X,
} from 'lucide-react';
import { AVATAR_COLORS } from '../types';

export const ADMIN_BADGE_SRC =
  '/assets/aistudio/file_0000000058a8820ab5dd594190196284_b87c40d2.png';

interface AvatarIconProps {
  iconName?: string;
  photoUrl?: string | null;
  colorName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showOnlineStatus?: boolean;
  isOnline?: boolean;
  isGhostMode?: boolean;
  className?: string;
  disableEnlarge?: boolean;
  shape?: 'rounded' | 'circle';
  isAdminBadge?: boolean;
}

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Waves,
  Palmtree,
  Compass,
  Wind,
  Sun,
  Mountain,
  Anchor,
  Fish,
  Sparkles,
  Shield,
  Flame,
  Ghost,
};

export const AvatarIcon: React.FC<AvatarIconProps> = ({
  iconName = 'Waves',
  photoUrl,
  colorName,
  size = 'md',
  showOnlineStatus = false,
  isOnline = false,
  isGhostMode = false,
  className = '',
  disableEnlarge = false,
  shape = 'rounded',
  isAdminBadge = false,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Check if there is an uploaded profile photo (via photoUrl prop or iconName containing image data/URL)
  const isImagePhoto = (str?: string | null): boolean => {
    if (!str) return false;
    return str.startsWith('data:image/') || str.startsWith('http://') || str.startsWith('https://');
  };

  const effectivePhoto = photoUrl || (isImagePhoto(iconName) ? iconName : null);
  const IconComponent = iconMap[iconName] || User;

  const colorConfig = AVATAR_COLORS.find(
    (c) => c.name === colorName || c.bg === colorName || c.hex === colorName
  ) || AVATAR_COLORS[0];

  const sizeStyles = {
    sm: 'w-8 h-8 text-sm',
    md: 'w-11 h-11 text-base',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
  };

  const iconSizes = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-7 h-7',
    xl: 'w-10 h-10',
  };

  const indicatorSizes: Record<string, string> = {
    xs: 'w-2 h-2 bottom-0 right-0 border',
    sm: 'w-2.5 h-2.5 bottom-0 right-0 border-2',
    md: 'w-3.5 h-3.5 bottom-0 right-0 border-2',
    lg: 'w-4 h-4 bottom-0.5 right-0.5 border-2',
    xl: 'w-5 h-5 bottom-1 right-1 border-3',
  };

  // Close modal safely and handle history state
  const closeModal = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (window.history.state?.avatarViewerModal) {
      window.history.back();
    } else {
      setIsModalOpen(false);
    }
  };

  // Keyboard Escape and Android Back Button (popstate) support
  useEffect(() => {
    if (!isModalOpen) return;

    // 1. Keyboard Escape Key
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // 2. Android Hardware/Software Back Button support
    window.history.pushState({ avatarViewerModal: true }, '');

    const handlePopState = () => {
      setIsModalOpen(false);
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isModalOpen]);

  const handlePhotoClick = (e: React.MouseEvent) => {
    if (isAdminBadge || disableEnlarge || !effectivePhoto) return;
    // Arkadaki sohbet satırına veya kullanıcı kartına tıklanmasını kesinlikle engelle
    e.stopPropagation();
    setIsModalOpen(true);
  };

  return (
    <>
      <div className={`relative inline-flex flex-shrink-0 items-center justify-center ${className}`}>
        {isAdminBadge ? (
          <div
            className={`${sizeStyles[size]} ${
              shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
            } overflow-hidden select-none flex items-center justify-center`}
          >
            <img
              src={ADMIN_BADGE_SRC}
              alt="YÖNETİCİ"
              className="w-full h-full object-contain pointer-events-none"
            />
          </div>
        ) : effectivePhoto ? (
          <div
            onClick={handlePhotoClick}
            className={`${sizeStyles[size]} ${
              shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
            } overflow-hidden shadow-sm select-none bg-slate-100 dark:bg-slate-800 flex items-center justify-center transition-transform hover:scale-105 border border-slate-200/50 dark:border-slate-700/60 ${
              !disableEnlarge ? 'cursor-pointer' : ''
            }`}
            title={!disableEnlarge ? 'Fotoğrafı büyütmek için dokunun' : undefined}
          >
            <img
              src={effectivePhoto}
              alt="Profil Fotoğrafı"
              className="w-full h-full object-cover pointer-events-none"
            />
          </div>
        ) : (
          <div
            className={`${sizeStyles[size]} ${colorConfig.bg} ${colorConfig.text} ${
              shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
            } flex items-center justify-center shadow-sm select-none transition-transform hover:scale-105`}
          >
            <IconComponent className={iconSizes[size]} />
          </div>
        )}

        {showOnlineStatus && !isAdminBadge && (
          <span
            className={`absolute rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center ${
              indicatorSizes[size] || indicatorSizes.md
            } ${
              isOnline
                ? 'bg-emerald-500 shadow-xs'
                : 'bg-rose-500 shadow-xs'
            }`}
            title={isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}
          />
        )}
      </div>

      {/* Büyük Fotoğraf Görüntüleme Modalı (Yalnızca fotoğraf yüklenmişse) */}
      {isModalOpen && !isAdminBadge && effectivePhoto && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in duration-150 select-none cursor-pointer"
          onClick={closeModal}
        >
          {/* Kapatma Butonu */}
          <button
            type="button"
            onClick={closeModal}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 text-white backdrop-blur-md transition-all cursor-pointer z-10 shadow-lg"
            title="Kapat (Esc)"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Orijinal Oranı Korunan Büyük Fotoğraf */}
          <div
            className="relative max-w-4xl max-h-[85vh] flex items-center justify-center overflow-hidden cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={effectivePhoto}
              alt="Büyük Profil Fotoğrafı"
              className="max-w-[92vw] max-h-[82vh] object-contain rounded-2xl shadow-2xl select-none"
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
