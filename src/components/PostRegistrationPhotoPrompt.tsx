import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ImagePlus,
  Loader2,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { ImageCropModal } from './ImageCropModal';
import {
  mapProfilePhotoStorageError,
  uploadProfilePhoto,
  validateProfilePhotoFile,
} from '../utils/profilePhotoStorage';

interface PostRegistrationPhotoPromptProps {
  uid: string;
  username?: string;
  onPhotoSaved: (downloadUrl: string) => Promise<void>;
  onSkip: () => void;
}

export const PostRegistrationPhotoPrompt: React.FC<
  PostRegistrationPhotoPromptProps
> = ({ uid, username, onPhotoSaved, onSkip }) => {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileForCrop, setSelectedFileForCrop] = useState<File | null>(
    null
  );
  const [croppedPreview, setCroppedPreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleOpenGallery = () => {
    if (isUploading) return;
    setErrorMessage(null);
    if (galleryInputRef.current) {
      galleryInputRef.current.click();
    } else {
      setErrorMessage(
        'Galeri seçici açılamadı. Daha sonra profil ekranından tekrar deneyebilirsiniz.'
      );
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateProfilePhotoFile(file);
    if (!validation.valid) {
      setErrorMessage(
        validation.error || 'Seçilen dosya geçerli bir fotoğraf değil.'
      );
      return;
    }

    setSelectedFileForCrop(file);
  };

  const uploadAndPersistPhoto = async (dataUrl: string) => {
    setIsUploading(true);
    setErrorMessage(null);

    try {
      const downloadUrl = await uploadProfilePhoto(uid, dataUrl);
      await onPhotoSaved(downloadUrl);
    } catch (err) {
      console.warn('Post-registration profile photo upload failed:', err);
      setErrorMessage(mapProfilePhotoStorageError(err));
    } finally {
      setIsUploading(false);
    }
  };

  const handleCropComplete = (croppedDataUrl: string) => {
    setSelectedFileForCrop(null);
    setCroppedPreview(croppedDataUrl);
    void uploadAndPersistPhoto(croppedDataUrl);
  };

  return (
    <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-cyan-50/80 via-white to-slate-50 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 p-5 overflow-y-auto">
      <div className="max-w-md mx-auto w-full my-auto bg-white/95 dark:bg-slate-900/95 rounded-[28px] p-6 shadow-[0_14px_40px_rgba(8,51,68,0.1)] dark:shadow-none border border-white/80 dark:border-slate-800 space-y-5">
        {/* Başlık */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-teal-600 to-cyan-500 text-white shadow-lg shadow-teal-500/25 mb-1">
            <Camera className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black text-slate-800 dark:text-slate-100 tracking-tight">
            Profil Fotoğrafı Ekle
          </h1>
          {username && (
            <p className="text-xs font-bold text-teal-600 dark:text-teal-400">
              Hoş geldin @{username}
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
            İstersen telefon galerinden beğendiğin herhangi bir görseli seçebilirsin: manzara, çiçek, evcil hayvan, nesne ya da dilediğin bir kare.
          </p>
        </div>

        {/* Ön İzleme Alanı */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            disabled={isUploading}
            onClick={handleOpenGallery}
            className="w-28 h-28 rounded-full border-2 border-dashed border-teal-400/70 dark:border-teal-500/60 bg-cyan-50/70 dark:bg-slate-800 hover:bg-cyan-100/70 dark:hover:bg-slate-700/80 flex items-center justify-center overflow-hidden shadow-inner transition-all cursor-pointer disabled:opacity-70 group relative"
            aria-label="Galeriden fotoğraf seç"
          >
            {croppedPreview ? (
              <img
                src={croppedPreview}
                alt="Seçilen Profil Fotoğrafı"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-teal-700 dark:text-teal-300 gap-1">
                <ImagePlus className="w-8 h-8 transition-transform group-hover:scale-105" />
                <span className="text-[10px] font-bold">Galeriden Seç</span>
              </div>
            )}

            {isUploading && (
              <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center text-white">
                <Loader2 className="w-7 h-7 animate-spin" />
              </div>
            )}
          </button>

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>

        {/* Anonimlik Bilgi Notu */}
        <div className="p-3 rounded-2xl bg-cyan-50/80 dark:bg-teal-500/10 border border-cyan-200/70 dark:border-teal-500/30 flex items-start gap-2.5 text-[11px] text-teal-900 dark:text-teal-200">
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            Anonim başlattığın sohbetlerde gerçek profil fotoğrafın gizli tutulur. İstersen bu adımı geçip daha sonra Profil ekranından fotoğraf ekleyebilirsin.
          </span>
        </div>

        {/* Hata Mesajı */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
        )}

        {/* Eylem Butonları */}
        <div className="space-y-2.5 pt-1">
          {croppedPreview && !isUploading ? (
            <>
              <button
                type="button"
                onClick={() => void uploadAndPersistPhoto(croppedPreview)}
                className="w-full py-3 rounded-full bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-900 hover:brightness-105 text-white font-bold text-sm shadow-lg shadow-teal-700/25 transition-all active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Tekrar Yükle</span>
              </button>

              <button
                type="button"
                onClick={handleOpenGallery}
                className="w-full py-2.5 rounded-full border border-teal-200 dark:border-teal-500/40 bg-teal-50/60 dark:bg-teal-500/10 hover:bg-teal-100/70 dark:hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 font-bold text-xs transition-colors cursor-pointer"
              >
                Farklı Fotoğraf Seç
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isUploading}
              onClick={handleOpenGallery}
              className="w-full py-3 rounded-full bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-900 hover:brightness-105 text-white font-bold text-sm shadow-lg shadow-teal-700/25 transition-all active:scale-98 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Fotoğraf Yükleniyor...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="w-4 h-4" />
                  <span>Şimdi Ekle</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={isUploading}
            onClick={onSkip}
            className="w-full py-2.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            Daha Sonra
          </button>
        </div>
      </div>

      {selectedFileForCrop && (
        <ImageCropModal
          imageFile={selectedFileForCrop}
          onCropComplete={handleCropComplete}
          onCancel={() => setSelectedFileForCrop(null)}
        />
      )}
    </div>
  );
};
