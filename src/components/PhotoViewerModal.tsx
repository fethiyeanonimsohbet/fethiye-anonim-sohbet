import React, { useEffect } from 'react';
import { X, Download, Flame, Camera, Image as ImageIcon } from 'lucide-react';
import { PhotoSourceType } from '../types';
import { acquireScreenSecurity, releaseScreenSecurity } from '../utils/screenSecurity';

interface PhotoViewerModalProps {
  src: string | null;
  isOneTime?: boolean;
  photoSource?: PhotoSourceType;
  onClose: () => void;
}

export const PhotoViewerModal: React.FC<PhotoViewerModalProps> = ({
  src,
  isOneTime = false,
  photoSource,
  onClose,
}) => {
  useEffect(() => {
    if (!src) return;
    acquireScreenSecurity('photo-viewer-modal');
    return () => {
      releaseScreenSecurity('photo-viewer-modal');
    };
  }, [src]);

  if (!src) return null;

  const handleDownload = () => {
    if (isOneTime) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = `fethiye-anonim-foto-${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in duration-200 select-none"
      onClick={onClose}
      onContextMenu={(e) => {
        if (isOneTime) e.preventDefault();
      }}
    >
      <div
        className="absolute top-4 left-4 right-4 flex items-center justify-between gap-3 z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          {isOneTime && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold backdrop-blur-sm">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>Tek Seferlik Fotoğraf</span>
            </span>
          )}
          {photoSource && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-white/90 text-xs font-medium backdrop-blur-sm">
              {photoSource === 'camera' ? (
                <Camera className="w-3.5 h-3.5" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              <span>{photoSource === 'camera' ? 'Kamera' : 'Galeri'}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isOneTime && (
            <button
              type="button"
              onClick={handleDownload}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-sm transition-colors"
              title="Fotoğrafı İndir"
            >
              <Download className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-sm transition-colors"
            title="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        className="max-w-4xl max-h-[85vh] flex items-center justify-center overflow-hidden rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={src}
          alt={isOneTime ? 'Tek seferlik fotoğraf' : 'Sohbet fotoğrafı'}
          draggable={false}
          onContextMenu={(e) => {
            if (isOneTime) e.preventDefault();
          }}
          className="max-w-full max-h-[85vh] object-contain rounded-xl select-none"
        />
      </div>
    </div>
  );
};
