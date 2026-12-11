import React, { useState, useRef, useEffect } from 'react';
import { ZoomIn, ZoomOut, Check, X, RotateCcw, AlertCircle } from 'lucide-react';

interface ImageCropModalProps {
  imageFile: File;
  onCropComplete: (base64DataUrl: string) => void;
  onCancel: () => void;
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  imageFile,
  onCropComplete,
  onCancel,
}) => {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [cropError, setCropError] = useState<string | null>(null);

  const imageRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Load image file to data URL
  useEffect(() => {
    setCropError(null);
    setImageSrc(null);
    const reader = new FileReader();
    reader.onerror = () => {
      setCropError('Seçilen fotoğraf okunamadı. Lütfen başka bir görsel seçin.');
    };
    reader.onload = (e) => {
      setImageSrc(e.target?.result as string);
    };
    reader.readAsDataURL(imageFile);
  }, [imageFile]);

  // Handle Drag / Pan with Mouse
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPosition({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Handle Drag / Pan with Touch
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      setDragStart({
        x: e.touches[0].clientX - position.x,
        y: e.touches[0].clientY - position.y,
      });
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || e.touches.length !== 1) return;
    setPosition({
      x: e.touches[0].clientX - dragStart.x,
      y: e.touches[0].clientY - dragStart.y,
    });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setCropError(null);
  };

  const handleCrop = () => {
    if (!imageRef.current || !containerRef.current) return;
    setCropError(null);
    setIsProcessing(true);

    try {
      const targetSize = 480; // 480x480 crisp avatar resolution for Storage upload
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('Canvas context could not be created');
      }

      // Fill white background for transparent PNG/WebP
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetSize, targetSize);

      const containerRect = containerRef.current.getBoundingClientRect();
      const img = imageRef.current;

      // Calculate relative position and scale
      const displayedWidth = img.width * scale;
      const displayedHeight = img.height * scale;

      const viewportCenterX = containerRect.width / 2;
      const viewportCenterY = containerRect.height / 2;

      const imgLeftInContainer = viewportCenterX - displayedWidth / 2 + position.x;
      const imgTopInContainer = viewportCenterY - displayedHeight / 2 + position.y;

      const ratio = targetSize / containerRect.width;

      ctx.save();
      ctx.drawImage(
        img,
        imgLeftInContainer * ratio,
        imgTopInContainer * ratio,
        displayedWidth * ratio,
        displayedHeight * ratio
      );
      ctx.restore();

      // Compress to high quality JPEG/WebP base64 (~20-30 KB)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      onCropComplete(dataUrl);
    } catch (err) {
      console.error('Crop error:', err);
      setCropError('Fotoğraf kırpılırken bir sorun oluştu.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">Profil Fotoğrafını Ayarla</h3>
            <p className="text-[11px] text-slate-400">Fotoğrafı sürükleyerek ortalayın</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Square Viewport */}
        <div className="flex flex-col items-center">
          <div
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="w-64 h-64 relative overflow-hidden rounded-3xl border-2 border-dashed border-teal-500 bg-slate-900 flex items-center justify-center cursor-move select-none shadow-inner"
          >
            {imageSrc ? (
              <img
                ref={imageRef}
                src={imageSrc}
                alt="Kırpılacak Görsel"
                draggable={false}
                onError={() =>
                  setCropError('Bu görsel formatı cihazda açılamadı. Lütfen JPG, PNG veya WebP bir fotoğraf seçin.')
                }
                style={{
                  transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                  transformOrigin: 'center center',
                  maxHeight: '100%',
                  maxWidth: '100%',
                  objectFit: 'contain',
                }}
                className="transition-transform duration-75 pointer-events-none"
              />
            ) : cropError ? (
              <div className="text-xs text-rose-300 px-4 text-center">{cropError}</div>
            ) : (
              <div className="text-xs text-slate-400">Yükleniyor...</div>
            )}

            {/* Circular Guide overlay */}
            <div className="absolute inset-0 border-2 border-white/60 rounded-full pointer-events-none" />
          </div>

          <p className="text-[10px] text-slate-400 mt-2">
            İpucu: Fotoğrafı sürükleyip daire içine hizalayabilirsiniz.
          </p>
        </div>

        {/* Zoom & Reset Controls */}
        <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-2xl border border-slate-100 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1">
              <ZoomIn className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Yakınlaştırma</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">{Math.round(scale * 100)}%</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(1, s - 0.15))}
              className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100"
              title="Uzaklaştır"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={scale}
              onChange={(e) => setScale(parseFloat(e.target.value))}
              className="flex-1 accent-teal-600 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
            />

            <button
              type="button"
              onClick={() => setScale((s) => Math.min(3, s + 0.15))}
              className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100"
              title="Yakınlaştır"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-400 dark:text-slate-300 hover:text-slate-700 dark:hover:text-slate-100 ml-1"
              title="Konumu Sıfırla"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {cropError && (
          <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{cropError}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleCrop}
            className="px-4 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isProcessing ? 'Kaydediliyor...' : 'Kırp ve Kaydet'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
