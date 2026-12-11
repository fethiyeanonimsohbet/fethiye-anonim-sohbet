import React, { useState, useEffect, useRef } from 'react';
import {
  Save,
  Check,
  Camera,
  Trash2,
  ImageIcon,
  User,
  UserPlus,
  Users,
  Pencil,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import { getDisplayUsername } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { UserProfile } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { ImageCropModal } from '../components/ImageCropModal';
import {
  deleteProfilePhotoByUrl,
  getResolvedProfilePhoto,
  isCustomPhotoUrlOrData,
  mapProfilePhotoStorageError,
  uploadProfilePhoto,
  validateProfilePhotoFile,
} from '../utils/profilePhotoStorage';

export const ProfileView: React.FC = () => {
  const {
    currentUser,
    profile,
    userStats,
    followingSet,
    updateUserProfile,
  } = useAuth();

  const [bio, setBio] = useState(profile?.bio || '');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [showUsernameNote, setShowUsernameNote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Photo upload, capture & staging states
  const [showPhotoOptions, setShowPhotoOptions] = useState(false);
  const [selectedFileForCrop, setSelectedFileForCrop] = useState<File | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [isMarkedForRemoval, setIsMarkedForRemoval] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Separate refs for camera capture and gallery picker
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Sync state if profile changes
  useEffect(() => {
    if (profile) {
      setBio(profile.bio || '');
    }
  }, [profile]);

  // Cihaz kamerasını başlat
  const handleOpenCamera = () => {
    setPhotoError(null);
    try {
      if (cameraInputRef.current) {
        cameraInputRef.current.click();
      } else {
        setPhotoError('Kamera bileşeni başlatılamadı. Lütfen galeri düğmesini kullanın.');
      }
    } catch (err) {
      console.warn('Kamera açma hatası:', err);
      setPhotoError('Cihaz kamerası açılamadı. Lütfen galeri düğmesini kullanarak bir fotoğraf seçin.');
    }
  };

  // Cihaz fotoğraf galerisini aç
  const handleOpenGallery = () => {
    setPhotoError(null);
    if (galleryInputRef.current) {
      galleryInputRef.current.click();
    }
  };

  // Kamera veya galeriden seçilen dosya doğrulama
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';

    const validation = validateProfilePhotoFile(file);
    if (!validation.valid) {
      setPhotoError(validation.error || 'Seçilen dosya geçerli bir fotoğraf değil.');
      return;
    }

    setSelectedFileForCrop(file);
  };

  // Kırpma tamamlandı
  const handleCropComplete = (croppedBase64: string) => {
    setSelectedFileForCrop(null);
    setPendingPhoto(croppedBase64);
    setIsMarkedForRemoval(false);
    setPhotoError(null);
    setSaveError(null);
  };

  // Fotoğrafı kaldırma
  const handleRemovePhoto = () => {
    setPhotoError(null);
    setSaveError(null);
    if (pendingPhoto) {
      setPendingPhoto(null);
    } else {
      setIsMarkedForRemoval(true);
    }
  };

  // Profil değişikliklerini kaydet
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setSaveError(null);

    const uid = currentUser?.uid || profile?.uid;
    const previousPhotoUrl = profile?.photoUrl;
    const hadLegacyImageIcon = isCustomPhotoUrlOrData(profile?.avatarIcon);

    try {
      const updateData: Partial<UserProfile> = {
        bio: bio.trim(),
      };

      let shouldDeleteOldStoragePhoto = false;

      if (isMarkedForRemoval) {
        updateData.photoUrl = '';
        if (hadLegacyImageIcon) {
          updateData.avatarIcon = 'Waves';
        }
        shouldDeleteOldStoragePhoto = Boolean(previousPhotoUrl);
      } else if (pendingPhoto) {
        if (!uid) {
          throw new Error('Kullanıcı oturumu bulunamadı. Lütfen tekrar giriş yapın.');
        }
        const downloadUrl = await uploadProfilePhoto(uid, pendingPhoto);
        updateData.photoUrl = downloadUrl;
        if (hadLegacyImageIcon) {
          updateData.avatarIcon = 'Waves';
        }
        shouldDeleteOldStoragePhoto = Boolean(previousPhotoUrl && previousPhotoUrl !== downloadUrl);
      }

      await updateUserProfile(updateData);

      if (shouldDeleteOldStoragePhoto && previousPhotoUrl && uid) {
        void deleteProfilePhotoByUrl(previousPhotoUrl, uid);
      }

      setPendingPhoto(null);
      setIsMarkedForRemoval(false);
      setIsEditingBio(false);

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      console.warn('Save profile failed:', err);
      const friendly = mapProfilePhotoStorageError(err);
      setSaveError(
        friendly && friendly !== 'Profil fotoğrafı yüklenemedi. Lütfen tekrar deneyin.'
          ? friendly
          : pendingPhoto
            ? friendly
            : 'Profil güncellenirken bir hata oluştu. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Gösterilecek geçerli fotoğraf (yeni photoUrl veya geriye dönük uyumlu avatarIcon)
  const savedPhoto = getResolvedProfilePhoto(profile);

  const effectivePhoto = isMarkedForRemoval
    ? null
    : pendingPhoto
    ? pendingPhoto
    : savedPhoto;

  const hasActivePhoto = Boolean(effectivePhoto);

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-transparent p-3.5 pb-28 space-y-4">
      {/* Profil Ana Kartı */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white/95 dark:bg-slate-900/95 p-5 rounded-[28px] border border-white/90 dark:border-slate-800 shadow-[0_8px_28px_rgba(8,51,68,0.09)] dark:shadow-none space-y-4"
      >
        {/* 1. Üst Başlık: @kullaniciadi */}
        <h2 className="text-xl font-black text-[#0c2344] dark:text-slate-100 text-center tracking-tight pt-0.5">
          @{getDisplayUsername(profile?.uid, profile?.username)}
        </h2>

        {/* 2. Takipçi ve Takip Edilen İstatistikleri */}
        <div className="grid grid-cols-2 gap-3 w-full">
          <div className="py-2.5 px-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 flex flex-col items-center justify-center">
            <div className="flex items-center gap-2">
              <UserPlus className="w-[18px] h-[18px] text-[#0c2344] dark:text-slate-300" />
              <span className="text-base font-black text-[#0c2344] dark:text-slate-100 leading-tight">
                {userStats?.followersCount ?? 0}
              </span>
            </div>
            <span className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
              Takipçi
            </span>
          </div>

          <div className="py-2.5 px-3 rounded-2xl bg-cyan-50/90 dark:bg-teal-500/15 border border-cyan-200/80 dark:border-teal-500/30 flex flex-col items-center justify-center">
            <div className="flex items-center gap-2">
              <Users className="w-[18px] h-[18px] text-teal-600 dark:text-teal-400" />
              <span className="text-base font-black text-teal-700 dark:text-teal-300 leading-tight">
                {followingSet.size}
              </span>
            </div>
            <span className="text-[11.5px] font-semibold text-teal-700 dark:text-teal-400 mt-0.5">
              Takip Edilen
            </span>
          </div>
        </div>

        {/* 3. Orta: Dairesel Profil Avatarı ve Fotoğraf Ekle Butonu */}
        <div className="flex flex-col items-center justify-center py-1">
          <div className="relative">
            <div
              onClick={() => setShowPhotoOptions((prev) => !prev)}
              className="cursor-pointer group relative"
              title="Fotoğraf seçmek için tıklayın"
            >
              <div className="w-24 h-24 rounded-full overflow-hidden border-[3px] border-cyan-100 dark:border-slate-700 shadow-[0_6px_22px_rgba(8,51,68,0.14)] bg-white dark:bg-slate-800 flex items-center justify-center transition-transform hover:scale-105">
                <AvatarIcon
                  iconName={
                    isMarkedForRemoval
                      ? isCustomPhotoUrlOrData(profile?.avatarIcon)
                        ? 'Waves'
                        : profile?.avatarIcon || 'Waves'
                      : pendingPhoto
                        ? 'Waves'
                        : profile?.avatarIcon || 'Waves'
                  }
                  colorName={profile?.avatarColor || 'bg-teal-500'}
                  size="xl"
                  shape="circle"
                  photoUrl={effectivePhoto || undefined}
                />
              </div>

              <div className="absolute inset-0 rounded-full bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <Camera className="w-6 h-6" />
              </div>
            </div>

            {hasActivePhoto && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="absolute -top-1 -right-1 w-7 h-7 bg-rose-500 hover:bg-rose-600 text-white rounded-full flex items-center justify-center shadow-md transition-colors cursor-pointer border-2 border-white dark:border-slate-900"
                title="Fotoğrafı Kaldır"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Fotoğraf Ekle / Değiştir Pill Butonu */}
          <div className="mt-3.5 relative flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowPhotoOptions((prev) => !prev)}
              className="px-5 py-1.5 rounded-full bg-cyan-50/90 dark:bg-teal-500/15 hover:bg-cyan-100 dark:hover:bg-teal-500/25 text-[#0c2344] dark:text-teal-300 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer active:scale-95 border border-cyan-200 dark:border-teal-500/30 shadow-2xs"
            >
              <Camera className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>{hasActivePhoto ? 'Fotoğrafı Değiştir' : 'Fotoğraf Ekle'}</span>
            </button>

            {/* Seçim Menüsü: Galeriden Seç / Kamerayla Çek */}
            {showPhotoOptions && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowPhotoOptions(false)}
                />
                <div className="absolute top-full mt-2 w-48 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700 p-1.5 z-50 flex flex-col gap-1 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPhotoOptions(false);
                      handleOpenGallery();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                    <span>Galeriden Seç</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowPhotoOptions(false);
                      handleOpenCamera();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-teal-50 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                      <Camera className="w-4 h-4" />
                    </div>
                    <span>Kamerayla Çek</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {photoError && (
            <p className="text-[11px] text-rose-500 dark:text-rose-400 mt-2 font-medium text-center">
              {photoError}
            </p>
          )}

          {pendingPhoto && (
            <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1.5 font-semibold text-center">
              Yeni fotoğraf seçildi. Kaydetmek için aşağıdaki butona basın.
            </p>
          )}

          {isMarkedForRemoval && (
            <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-1.5 font-semibold text-center">
              Fotoğraf kaldırılacak. Onaylamak için aşağıdaki butona basın.
            </p>
          )}

          {/* Gizli file inputları */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileSelect}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>

        {/* 4. İki Kompakt Yatay Kart: Kullanıcı Adı & Hakkımda */}
        <div className="space-y-2.5 pt-1">
          {/* Kullanıcı Adı Kartı */}
          <div>
            <button
              type="button"
              onClick={() => setShowUsernameNote((prev) => !prev)}
              className="w-full px-3.5 py-2.5 rounded-[22px] bg-white dark:bg-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(8,51,68,0.05)] dark:shadow-none flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
              aria-label="Kullanıcı Adı"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 leading-tight">
                    Kullanıcı Adı
                  </p>
                  <p className="text-sm font-extrabold text-[#0c2344] dark:text-slate-100 truncate mt-0.5">
                    @{getDisplayUsername(profile?.uid, profile?.username)}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#0c2344]/60 dark:text-slate-500 flex-shrink-0" />
            </button>
            {showUsernameNote && (
              <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5 px-2">
                Kullanıcı adı benzersizdir ve değiştirilemez.
              </p>
            )}
          </div>

          {/* Hakkımda Kartı (Dokunulduğunda Satır İçi Düzenleme) */}
          <div>
            {!isEditingBio ? (
              <button
                type="button"
                onClick={() => setIsEditingBio(true)}
                className="w-full px-3.5 py-2.5 rounded-[22px] bg-white dark:bg-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(8,51,68,0.05)] dark:shadow-none flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                aria-label="Hakkımda Düzenle"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0">
                    <Pencil className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 leading-tight">
                      Hakkımda
                    </p>
                    <p
                      className={`text-xs leading-snug line-clamp-2 break-words mt-0.5 ${
                        bio.trim() ? 'text-[#0c2344] dark:text-slate-200 font-medium' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {bio.trim() || 'Kendinizden veya ilgi alanlarınızdan bahsedin...'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#0c2344]/60 dark:text-slate-500 flex-shrink-0" />
              </button>
            ) : (
              <div className="rounded-[22px] bg-white dark:bg-slate-800/90 border border-teal-500 dark:border-teal-500/80 shadow-[0_3px_14px_rgba(13,148,136,0.1)] p-3.5 space-y-2">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Pencil className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 leading-tight mb-1">
                      Hakkımda
                    </p>
                    <textarea
                      autoFocus
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      aria-label="Hakkımda"
                      placeholder="Kendinizden veya ilgi alanlarınızdan bahsedin..."
                      rows={3}
                      maxLength={180}
                      className="w-full bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:outline-none resize-none font-medium leading-relaxed"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-700">
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">{bio.length} / 180</span>
                  <button
                    type="button"
                    onClick={() => setIsEditingBio(false)}
                    className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:text-teal-800 dark:hover:text-teal-200 px-2.5 py-1 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-500/15 transition-colors cursor-pointer"
                  >
                    Tamam
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {saveError && (
          <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center justify-center gap-1">
            <Check className="w-3.5 h-3.5" />
            <span>Değişiklikler kaydedildi</span>
          </div>
        )}

        {/* 5. Değişiklikleri Kaydet Pill Butonu */}
        <button
          type="submit"
          disabled={isSaving}
          className="w-full py-3 rounded-full bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-950 hover:brightness-105 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(8,76,97,0.28)] transition-all active:scale-98 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}</span>
        </button>
      </form>

      {/* Image Crop Modal */}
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
