import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Users,
  ShieldCheck,
  CheckCircle2,
  LogOut,
  AlertCircle,
  Loader2,
  Lock,
  KeyRound,
  Mail,
  Info,
  Settings,
  UserX,
  ChevronRight,
  ChevronDown,
  Compass,
  CheckCheck,
  Bell,
  PauseCircle,
  Trash2,
  Moon,
  LifeBuoy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useAppLock } from '../context/AppLockContext';
import { isProtectedAccountUid, getDisplayUsername } from '../firebase';
import { ACCOUNT_DELETION_REASONS, AccountDeletionReason } from '../types';
import { validatePasswordWithConfirmation } from '../utils/password';
import { BlockedUsersView } from './BlockedUsersView';
import { AboutSupportView } from './AboutSupportView';
import { PinSetupModal } from '../components/PinSetupModal';

interface SettingsViewProps {
  onBack?: () => void;
  onOpenNotifications?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onBack, onOpenNotifications }) => {
  const {
    currentUser,
    profile,
    userStats,
    blockedUserIds,
    showReadReceipts,
    hasPasswordProvider,
    hasUnreadNotifications,
    toggleGhostMode,
    toggleFollowersVisibility,
    toggleShowInDiscover,
    toggleShowReadReceipts,
    changePassword,
    freezeAccount,
    deleteAccount,
    logout,
  } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const {
    isAppLockLoaded,
    isAppLockEnabled,
    hasPinConfigured,
    lockoutUntil,
    setupAndEnablePin,
    setAppLockEnabled,
    verifyCurrentPin,
    changePin,
  } = useAppLock();

  const [showBlockedUsers, setShowBlockedUsers] = useState(false);
  const [showAboutSupport, setShowAboutSupport] = useState(false);
  const [showFreezeModal, setShowFreezeModal] = useState(false);
  const [isFreezing, setIsFreezing] = useState(false);
  const [freezeError, setFreezeError] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState<'warning' | 'reason' | 'password' | null>(null);
  const [selectedDeleteReason, setSelectedDeleteReason] = useState<AccountDeletionReason | null>(null);
  const [deleteReasonDetails, setDeleteReasonDetails] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isGhost, setIsGhost] = useState(profile?.isGhostMode || false);
  const [isTogglingGhost, setIsTogglingGhost] = useState(false);
  const [ghostError, setGhostError] = useState<string | null>(null);
  const [showInDiscover, setShowInDiscover] = useState(profile?.showInDiscover ?? true);
  const [isTogglingDiscover, setIsTogglingDiscover] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [readReceipts, setReadReceipts] = useState(showReadReceipts);
  const [isTogglingReadReceipts, setIsTogglingReadReceipts] = useState(false);
  const [readReceiptsError, setReadReceiptsError] = useState<string | null>(null);
  const [isTogglingVisibility, setIsTogglingVisibility] = useState(false);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);

  // Şifre değiştirme state'leri
  const [isPasswordSectionOpen, setIsPasswordSectionOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Uygulama kilidi state'leri
  const [pinModalMode, setPinModalMode] = useState<'setup' | 'change' | null>(null);
  const [isTogglingAppLock, setIsTogglingAppLock] = useState(false);
  const [appLockError, setAppLockError] = useState<string | null>(null);
  const [appLockSuccess, setAppLockSuccess] = useState<string | null>(null);

  React.useEffect(() => {
    if (profile?.isGhostMode !== undefined) {
      setIsGhost(profile.isGhostMode);
    }
  }, [profile?.isGhostMode]);

  React.useEffect(() => {
    if (profile?.showInDiscover !== undefined) {
      setShowInDiscover(profile.showInDiscover);
    }
  }, [profile?.showInDiscover]);

  React.useEffect(() => {
    setReadReceipts(showReadReceipts);
  }, [showReadReceipts]);

  // Engellenen kullanıcılar ekranı açıksa göster
  if (showBlockedUsers) {
    return <BlockedUsersView onBack={() => setShowBlockedUsers(false)} />;
  }

  // Hakkında ve Destek alt sayfası açıksa göster
  if (showAboutSupport) {
    return <AboutSupportView onBack={() => setShowAboutSupport(false)} />;
  }

  const handleGhostToggle = async () => {
    if (isTogglingGhost) return;
    setGhostError(null);
    const nextVal = !isGhost;
    setIsGhost(nextVal);
    setIsTogglingGhost(true);
    try {
      await toggleGhostMode(nextVal);
    } catch (err: unknown) {
      console.error('Ghost mode toggle error:', err);
      setIsGhost(!nextVal);
      setGhostError('Ayar güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsTogglingGhost(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (isTogglingVisibility) return;
    setVisibilityError(null);
    setIsTogglingVisibility(true);
    try {
      const current = userStats?.showFollowersCount ?? true;
      await toggleFollowersVisibility(!current);
    } catch (err: unknown) {
      console.error('Visibility toggle error:', err);
      setVisibilityError('Ayar güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsTogglingVisibility(false);
    }
  };

  const handleDiscoverToggle = async () => {
    if (isTogglingDiscover) return;
    setDiscoverError(null);
    const nextVal = !showInDiscover;
    setShowInDiscover(nextVal);
    setIsTogglingDiscover(true);
    try {
      await toggleShowInDiscover(nextVal);
    } catch (err: unknown) {
      console.error('Discover toggle error:', err);
      setShowInDiscover(!nextVal);
      setDiscoverError('Ayar güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsTogglingDiscover(false);
    }
  };

  const handleReadReceiptsToggle = async () => {
    if (isTogglingReadReceipts) return;
    setReadReceiptsError(null);
    const nextVal = !readReceipts;
    setReadReceipts(nextVal);
    setIsTogglingReadReceipts(true);
    try {
      await toggleShowReadReceipts(nextVal);
    } catch (err: unknown) {
      console.error('Read receipts toggle error:', err);
      setReadReceipts(!nextVal);
      setReadReceiptsError('Ayar güncellenemedi. Lütfen tekrar deneyin.');
    } finally {
      setIsTogglingReadReceipts(false);
    }
  };

  const handleAppLockToggle = async () => {
    if (isTogglingAppLock || !isAppLockLoaded) return;
    setAppLockError(null);
    setAppLockSuccess(null);

    if (isAppLockEnabled) {
      setIsTogglingAppLock(true);
      try {
        await setAppLockEnabled(false);
      } catch (err: unknown) {
        console.error('App lock disable error:', err);
        setAppLockError((err as Error)?.message || 'Uygulama kilidi kapatılamadı.');
      } finally {
        setIsTogglingAppLock(false);
      }
      return;
    }

    if (!hasPinConfigured) {
      setPinModalMode('setup');
      return;
    }

    setIsTogglingAppLock(true);
    try {
      const outcome = await setAppLockEnabled(true);
      if (outcome === 'needs_setup') {
        setPinModalMode('setup');
      }
    } catch (err: unknown) {
      console.error('App lock enable error:', err);
      setAppLockError((err as Error)?.message || 'Uygulama kilidi etkinleştirilemedi.');
    } finally {
      setIsTogglingAppLock(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPassword) return;

    setPasswordError(null);
    setConfirmPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError('Lütfen mevcut şifrenizi girin.');
      return;
    }

    const passwordValidation = validatePasswordWithConfirmation(newPassword, confirmNewPassword);
    if (!passwordValidation.isValid) {
      if (passwordValidation.policyErrorMessage) {
        setPasswordError(passwordValidation.policyErrorMessage);
      }
      if (!passwordValidation.doMatch) {
        const mismatchMsg = 'Yeni şifreler birbiriyle eşleşmiyor.';
        setConfirmPasswordError(mismatchMsg);
        if (!passwordValidation.policyErrorMessage) {
          setPasswordError(mismatchMsg);
        }
      }
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError('Yeni şifreniz mevcut şifrenizle aynı olamaz.');
      return;
    }

    setIsChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setPasswordSuccess('Şifreniz başarıyla güncellendi.');
    } catch (err: unknown) {
      setPasswordError((err as Error)?.message || 'Şifre değiştirilirken bir hata oluştu.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleConfirmFreeze = async () => {
    if (isFreezing) return;
    setFreezeError(null);
    setIsFreezing(true);
    try {
      await freezeAccount();
      setShowFreezeModal(false);
    } catch (err: unknown) {
      console.error('Freeze account error:', err);
      setFreezeError(
        (err as Error)?.message && !(err as Error).message.startsWith('{')
          ? (err as Error).message
          : 'Hesap dondurulurken bir hata oluştu. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsFreezing(false);
    }
  };

  const isProtectedAccount = isProtectedAccountUid(currentUser?.uid);

  const resetDeleteFlow = () => {
    if (isDeletingAccount) return;
    setDeleteStep(null);
    setSelectedDeleteReason(null);
    setDeleteReasonDetails('');
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError(null);
  };

  const handleContinueFromWarning = () => {
    if (isProtectedAccount) {
      setDeleteError('Bu korunan hesap kalıcı olarak silinemez.');
      return;
    }
    setDeleteError(null);
    setDeleteStep('reason');
  };

  const handleContinueFromReason = () => {
    if (!selectedDeleteReason) {
      setDeleteError('Lütfen devam etmek için bir silme nedeni seçin.');
      return;
    }
    setDeleteError(null);
    setDeleteStep('password');
  };

  const handleConfirmPermanentDelete = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    if (isDeletingAccount) return;

    if (isProtectedAccount) {
      setDeleteError('Bu korunan hesap kalıcı olarak silinemez.');
      return;
    }

    if (!selectedDeleteReason) {
      setDeleteError('Lütfen bir silme nedeni seçin.');
      setDeleteStep('reason');
      return;
    }

    if (!hasPasswordProvider) {
      setDeleteError(
        'Bu hesap yalnızca Google ile giriş yaptığı için mevcut şifre doğrulaması yapılamıyor.'
      );
      return;
    }

    if (!deletePassword.trim()) {
      setDeleteError('Lütfen mevcut hesap şifrenizi girin.');
      return;
    }

    setDeleteError(null);
    setIsDeletingAccount(true);
    try {
      await deleteAccount(deletePassword, selectedDeleteReason, deleteReasonDetails);
      setDeleteStep(null);
      setSelectedDeleteReason(null);
      setDeleteReasonDetails('');
      setDeletePassword('');
      setShowDeletePassword(false);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      setDeleteError(
        msg && !msg.startsWith('{')
          ? msg
          : 'Hesap silinirken bir hata oluştu. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-transparent p-3 pb-28">
      {/* Ana Beyaz Çerçeve Kartı */}
      <div className="bg-white/95 dark:bg-slate-900/95 rounded-[28px] border border-white/90 dark:border-slate-800 shadow-[0_8px_28px_rgba(8,51,68,0.09)] dark:shadow-none p-4 space-y-4">
        {/* 1. Üst Açık Turkuaz Başlık Kutusu */}
        <div className="bg-gradient-to-r from-cyan-100/90 via-teal-50 to-cyan-100/80 dark:from-teal-950/60 dark:via-slate-900 dark:to-cyan-950/50 border border-cyan-200/80 dark:border-teal-800/60 rounded-[20px] px-3.5 py-3 shadow-2xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="w-10 h-10 rounded-xl bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-800 text-teal-700 dark:text-teal-300 border border-cyan-200/80 dark:border-teal-700/60 flex items-center justify-center transition-colors cursor-pointer flex-shrink-0 shadow-2xs"
                title="Geri Dön"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-white/90 dark:bg-slate-800/90 text-teal-700 dark:text-teal-400 border border-cyan-200/80 dark:border-teal-700/60 flex items-center justify-center flex-shrink-0 shadow-2xs">
                <Settings className="w-5 h-5" />
              </div>
            )}
            <h2 className="text-lg font-black tracking-tight text-[#0b2545] dark:text-slate-100 truncate">
              Ayarlar
            </h2>
          </div>
        </div>

        {/* 2. BİLDİRİMLER */}
        {onOpenNotifications && (
          <div>
            <span className="text-[11px] font-extrabold text-[#0b4f6c] dark:text-slate-400 uppercase tracking-wider px-1">
              BİLDİRİMLER
            </span>
            <div className="mt-1.5">
              <button
                type="button"
                onClick={onOpenNotifications}
                className="w-full text-left bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-cyan-200 dark:hover:border-slate-700 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-9 h-9 rounded-full bg-cyan-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                    <Bell className="w-[18px] h-[18px]" />
                    {hasUnreadNotifications && (
                      <span
                        aria-label="Okunmamış bildirim var"
                        className="w-2 h-2 rounded-full bg-rose-500 absolute top-1.5 right-1.5 ring-2 ring-white dark:ring-slate-900"
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors truncate">
                      Bildirimler
                    </span>
                    {hasUnreadNotifications && (
                      <span className="w-2 h-2 rounded-full bg-rose-500 inline-block flex-shrink-0" />
                    )}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* 3. GİZLİLİK VE GÖRÜNÜRLÜK */}
        <div>
          <span className="text-[11px] font-extrabold text-[#0b4f6c] dark:text-slate-400 uppercase tracking-wider px-1">
            GİZLİLİK VE GÖRÜNÜRLÜK
          </span>

          <div className="mt-1.5 space-y-2">
            {/* A. Hayalet Modu */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      isGhost
                        ? 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300'
                        : 'bg-slate-100 text-[#0b2545] dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <EyeOff className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">Hayalet Modu</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isGhost
                          ? 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300'
                          : 'bg-slate-100 text-[#0b4f6c] dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {isGhost ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isTogglingGhost}
                  onClick={handleGhostToggle}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer disabled:opacity-60 ${
                    isGhost ? 'bg-purple-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  {isTogglingGhost ? (
                    <span className="w-5 h-5 absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-3 h-3 text-white animate-spin" />
                    </span>
                  ) : (
                    <span
                      className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                        isGhost ? 'right-0.5' : 'left-0.5'
                      }`}
                    />
                  )}
                </button>
              </div>

              {ghostError && (
                <div className="mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{ghostError}</span>
                </div>
              )}
            </div>

            {/* A2. Karanlık Mod */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      isDarkMode
                        ? 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300'
                        : 'bg-slate-100 text-[#0b2545] dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Moon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">Karanlık Mod</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isDarkMode
                          ? 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300'
                          : 'bg-slate-100 text-[#0b4f6c] dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {isDarkMode ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isDarkMode}
                  aria-label="Karanlık Mod"
                  onClick={toggleDarkMode}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer ${
                    isDarkMode ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                      isDarkMode ? 'right-0.5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* B. Takipçi Sayımı Göster */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      (userStats?.showFollowersCount ?? true)
                        ? 'bg-cyan-50 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Users className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">Takipçi Sayımı Göster</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        (userStats?.showFollowersCount ?? true)
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-teal-500/20 dark:text-teal-300'
                          : 'bg-slate-100 text-[#0b4f6c] dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {(userStats?.showFollowersCount ?? true) ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isTogglingVisibility}
                  onClick={handleToggleVisibility}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer disabled:opacity-60 ${
                    (userStats?.showFollowersCount ?? true) ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  {isTogglingVisibility ? (
                    <span className="w-5 h-5 absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-3 h-3 text-white animate-spin" />
                    </span>
                  ) : (
                    <span
                      className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                        (userStats?.showFollowersCount ?? true) ? 'right-0.5' : 'left-0.5'
                      }`}
                    />
                  )}
                </button>
              </div>

              {visibilityError && (
                <div className="mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{visibilityError}</span>
                </div>
              )}
            </div>

            {/* C. Profilimi Keşfet'te Göster */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      showInDiscover
                        ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Compass className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">
                      Profilimi Keşfet&apos;te Göster
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        showInDiscover
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-blue-500/20 dark:text-blue-300'
                          : 'bg-slate-100 text-[#0b4f6c] dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {showInDiscover ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isTogglingDiscover}
                  onClick={handleDiscoverToggle}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer disabled:opacity-60 ${
                    showInDiscover ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  {isTogglingDiscover ? (
                    <span className="w-5 h-5 absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-3 h-3 text-white animate-spin" />
                    </span>
                  ) : (
                    <span
                      className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                        showInDiscover ? 'right-0.5' : 'left-0.5'
                      }`}
                    />
                  )}
                </button>
              </div>

              {discoverError && (
                <div className="mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{discoverError}</span>
                </div>
              )}
            </div>

            {/* D. Mesaj Görüldü Bilgisi */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      readReceipts
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <CheckCheck className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">Mesaj Görüldü Bilgisi</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        readReceipts
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-slate-100 text-[#0b4f6c] dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {readReceipts ? 'Açık' : 'Kapalı'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isTogglingReadReceipts}
                  onClick={handleReadReceiptsToggle}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer disabled:opacity-60 ${
                    readReceipts ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  {isTogglingReadReceipts ? (
                    <span className="w-5 h-5 absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-3 h-3 text-white animate-spin" />
                    </span>
                  ) : (
                    <span
                      className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                        readReceipts ? 'right-0.5' : 'left-0.5'
                      }`}
                    />
                  )}
                </button>
              </div>

              {readReceiptsError && (
                <div className="mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{readReceiptsError}</span>
                </div>
              )}
            </div>

            {/* E. Engellenen Kullanıcılar */}
            <div
              onClick={() => setShowBlockedUsers(true)}
              className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-rose-200 dark:hover:border-slate-700 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-500 dark:text-rose-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                  <UserX className="w-[18px] h-[18px]" />
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors truncate">
                    Engellenen Kullanıcılar
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex-shrink-0">
                    {blockedUserIds.length}
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
            </div>
          </div>
        </div>

        {/* 4. HESAP VE GÜVENLİK */}
        <div>
          <span className="text-[11px] font-extrabold text-[#0b4f6c] dark:text-slate-400 uppercase tracking-wider px-1">
            HESAP VE GÜVENLİK
          </span>

          <div className="mt-1.5 space-y-2">
            {/* Kayıtlı E-posta — TAM, MASKESİZ */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-[#0b2545] dark:text-slate-300 flex items-center justify-center flex-shrink-0">
                  <Mail className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 leading-tight">
                    Kayıtlı E-posta
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span className="text-[12px] font-medium text-[#0b4f6c] dark:text-slate-200 break-all">
                      {currentUser?.email}
                    </span>
                    {currentUser?.emailVerified && (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 border border-emerald-200/70 dark:border-emerald-500/30 flex-shrink-0">
                        <ShieldCheck className="w-3 h-3" /> Doğrulandı
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Şifremi Değiştir */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <button
                type="button"
                onClick={() => {
                  setIsPasswordSectionOpen((prev) => !prev);
                  setPasswordError(null);
                  setConfirmPasswordError(null);
                  setPasswordSuccess(null);
                }}
                className="w-full flex items-center justify-between gap-3 text-left cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0 ${
                      isPasswordSectionOpen
                        ? 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300'
                        : 'bg-slate-100 text-[#0b2545] dark:bg-slate-800 dark:text-slate-300 group-hover:bg-teal-50 dark:group-hover:bg-teal-500/15 group-hover:text-teal-600 dark:group-hover:text-teal-400'
                    }`}
                  >
                    <KeyRound className="w-[18px] h-[18px]" />
                  </div>
                  <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 truncate">
                    Şifremi Değiştir
                  </span>
                </div>
                {isPasswordSectionOpen ? (
                  <ChevronDown className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 flex-shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
                )}
              </button>

              {isPasswordSectionOpen && (
                <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 animate-in fade-in">
                  {!hasPasswordProvider ? (
                    <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 text-sky-900 dark:text-sky-200 text-xs flex items-start gap-2.5">
                      <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-sky-950 dark:text-sky-100">Google Hesabı ile Giriş Yapıldı</p>
                        <p className="text-[11px] text-sky-800 dark:text-sky-300 leading-relaxed">
                          Bu hesap Google ile giriş yöntemiyle bağlandığı için şifreniz ve güvenlik ayarlarınız doğrudan Google hesabınız üzerinden yönetilmektedir. Şifrenizi değiştirmek için Google Hesabım ayarlarını kullanabilirsiniz.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handlePasswordSubmit} className="space-y-3">
                      {passwordSuccess && (
                        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2 animate-in fade-in">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                          <span className="font-semibold">{passwordSuccess}</span>
                        </div>
                      )}

                      {passwordError && (
                        <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 animate-in fade-in">
                          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                          <span className="leading-snug">{passwordError}</span>
                        </div>
                      )}

                      {/* Mevcut Şifre */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          Mevcut Şifre
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                          <input
                            type={showCurrentPassword ? 'text' : 'password'}
                            required
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Mevcut şifrenizi girin"
                            className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-teal-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword((prev) => !prev)}
                            className="absolute right-3 top-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            title={showCurrentPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                          >
                            {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Yeni Şifre */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          Yeni Şifre
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                          <input
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Yeni şifrenizi girin"
                            className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-teal-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((prev) => !prev)}
                            className="absolute right-3 top-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            title={showNewPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                          >
                            {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Yeni Şifre Tekrarı */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          Yeni Şifre Tekrarı
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                          <input
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Yeni şifrenizi tekrar girin"
                            className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-teal-500 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                            className="absolute right-3 top-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            title={showConfirmPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                          >
                            {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {confirmPasswordError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 flex-shrink-0" />
                            <span>{confirmPasswordError}</span>
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={isChangingPassword}
                        className="w-full py-2.5 rounded-full bg-gradient-to-r from-teal-500 to-sky-900 hover:brightness-105 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98 cursor-pointer disabled:opacity-60 mt-1"
                      >
                        {isChangingPassword ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Şifre Güncelleniyor...</span>
                          </>
                        ) : (
                          <>
                            <KeyRound className="w-4 h-4" />
                            <span>Şifreyi Güncelle</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* Uygulama Kilidi */}
            <div className="bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)]">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                      isAppLockEnabled
                        ? 'bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300'
                        : 'bg-slate-100 text-[#0b2545] dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Lock className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100">
                        Uygulama Kilidi
                      </span>
                      <span className="text-[11px] font-semibold text-[#0b4f6c] dark:text-slate-400">
                        · {isAppLockEnabled ? 'Açık' : 'Kapalı'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {isAppLockEnabled
                        ? 'Arka plandan dönüşte ve açılışta 4 haneli PIN ister.'
                        : hasPinConfigured
                        ? "Kayıtlı PIN'iniz korunur; tekrar açıldığında geçerli olur."
                        : 'İlk kez etkinleştirdiğinizde 4 haneli PIN belirleyin.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isAppLockEnabled}
                  aria-label="Uygulama Kilidi"
                  disabled={isTogglingAppLock || !isAppLockLoaded}
                  onClick={() => void handleAppLockToggle()}
                  className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 cursor-pointer disabled:opacity-60 ${
                    isAppLockEnabled ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  {isTogglingAppLock ? (
                    <span className="w-5 h-5 absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-3 h-3 text-white animate-spin" />
                    </span>
                  ) : (
                    <span
                      className={`w-5 h-5 bg-white rounded-full absolute top-0.5 shadow-xs transition-transform ${
                        isAppLockEnabled ? 'right-0.5' : 'left-0.5'
                      }`}
                    />
                  )}
                </button>
              </div>

              {appLockError && (
                <div className="mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{appLockError}</span>
                </div>
              )}

              {appLockSuccess && (
                <div className="mt-2 p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] flex items-center gap-1.5 animate-in fade-in">
                  <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{appLockSuccess}</span>
                </div>
              )}

              {hasPinConfigured && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={!isAppLockLoaded || isTogglingAppLock}
                    onClick={() => {
                      setAppLockError(null);
                      setAppLockSuccess(null);
                      setPinModalMode('change');
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left py-1 px-1 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer disabled:opacity-60 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <KeyRound className="w-4 h-4 text-[#0b4f6c] dark:text-teal-400 flex-shrink-0" />
                      <span className="text-xs font-bold text-[#0b2545] dark:text-slate-100">
                        PIN Değiştir
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#0b2545]/60 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* Hesabı Dondur */}
            <button
              type="button"
              onClick={() => {
                setFreezeError(null);
                setShowFreezeModal(true);
              }}
              className="w-full text-left bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-rose-200 dark:hover:border-rose-500/40 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-500 dark:text-rose-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                  <PauseCircle className="w-[18px] h-[18px]" />
                </div>
                <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors truncate">
                  Hesabı Dondur
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
            </button>

            {/* Hesabı Sil */}
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setSelectedDeleteReason(null);
                setDeleteReasonDetails('');
                setDeletePassword('');
                setShowDeletePassword(false);
                setDeleteStep('warning');
              }}
              className="w-full text-left bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-rose-200 dark:hover:border-rose-500/40 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-500 dark:text-rose-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                  <Trash2 className="w-[18px] h-[18px]" />
                </div>
                <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors truncate">
                  Hesabı Sil
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

        {/* 5. HAKKINDA VE DESTEK */}
        <div>
          <span className="text-[11px] font-extrabold text-[#0b4f6c] dark:text-slate-400 uppercase tracking-wider px-1">
            DESTEK VE BİLGİ
          </span>

          <div className="mt-1.5">
            <button
              type="button"
              onClick={() => setShowAboutSupport(true)}
              className="w-full min-h-[56px] text-left bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-cyan-200 dark:hover:border-slate-700 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-300 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                  <LifeBuoy className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors truncate">
                    Hakkında ve Destek
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    Uygulama bilgileri, gizlilik ve yardım.
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

        {/* Oturumu Kapat */}
        <div className="pt-1">
          <button
            type="button"
            onClick={logout}
            className="w-full py-3 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/75 dark:bg-rose-500/10 hover:bg-rose-100/80 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 font-extrabold text-xs flex items-center justify-center gap-2 transition-colors active:scale-98 cursor-pointer shadow-2xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Oturumu Kapat</span>
          </button>
        </div>
      </div>

      {/* Hesabı Dondur Onay Modalı */}
      {showFreezeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                <PauseCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">Hesabı Dondur</h3>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">@{getDisplayUsername(profile?.uid, profile?.username, 'kullanici')}</p>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>Hesabınızı dondurduğunuzda:</p>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                <li>Profiliniz Keşfet ve kullanıcı aramasında görünmez.</li>
                <li>Çevrimiçi durumunuz gizlenir.</li>
                <li>Hesabınız, sohbetleriniz ve verileriniz silinmez.</li>
                <li>Tekrar giriş yaptığınızda hesabınızı yeniden etkinleştirebilirsiniz.</li>
              </ul>
            </div>

            {freezeError && (
              <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{freezeError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isFreezing}
                onClick={() => {
                  setShowFreezeModal(false);
                  setFreezeError(null);
                }}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isFreezing}
                onClick={handleConfirmFreeze}
                className="px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isFreezing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Donduruluyor...</span>
                  </>
                ) : (
                  <span>Hesabı Dondur</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hesabı Sil 3 Aşamalı Modal */}
      {deleteStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">
                  {deleteStep === 'warning'
                    ? 'Hesabı Kalıcı Olarak Sil'
                    : deleteStep === 'reason'
                    ? 'Ayrılma Nedeniniz'
                    : 'Şifre Doğrulaması'}
                </h3>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                  @{getDisplayUsername(profile?.uid, profile?.username, 'kullanici')}
                </p>
              </div>
            </div>

            {deleteStep === 'warning' && (
              <>
                <div className="p-3.5 rounded-2xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/30 space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="font-bold text-rose-700 dark:text-rose-400">
                    Bu işlem geri alınamaz!
                  </p>
                  <p>
                    Hesabınızı sildiğinizde kullanıcı hesabınız, profiliniz, gönderdiğiniz
                    mesajlar, takip kayıtlarınız ve duyuru okunma kayıtlarınız kalıcı olarak
                    silinecektir; katıldığınız sohbetler yeni mesajlara kapatılır.
                  </p>
                </div>

                {isProtectedAccount && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>Bu hesap sistem güvenliği için korumalıdır ve kalıcı olarak silinemez.</span>
                  </div>
                )}

                {deleteError && (
                  <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{deleteError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetDeleteFlow}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={isProtectedAccount}
                    onClick={handleContinueFromWarning}
                    className="px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs cursor-pointer"
                  >
                    Devam Et
                  </button>
                </div>
              </>
            )}

            {deleteStep === 'reason' && (
              <>
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Hesabınızı neden silmek istiyorsunuz?
                  </p>
                  <div className="space-y-1.5">
                    {ACCOUNT_DELETION_REASONS.map((reason) => {
                      const isSelected = selectedDeleteReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => {
                            setSelectedDeleteReason(reason);
                            setDeleteError(null);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 rounded-2xl border text-xs font-medium transition-all flex items-center gap-2.5 cursor-pointer ${
                            isSelected
                              ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200 font-semibold'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/80'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 ${
                              isSelected ? 'border-rose-600 dark:border-rose-400' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {isSelected && <span className="w-2 h-2 rounded-full bg-rose-600 dark:bg-rose-400" />}
                          </span>
                          <span>{reason}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Ek Açıklama (İsteğe Bağlı)
                  </label>
                  <textarea
                    value={deleteReasonDetails}
                    onChange={(e) => setDeleteReasonDetails(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="Dilerseniz kısaca belirtebilirsiniz..."
                    className="w-full px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-rose-500 outline-none resize-none"
                  />
                </div>

                {deleteError && (
                  <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{deleteError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetDeleteFlow}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    onClick={handleContinueFromReason}
                    className="px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs cursor-pointer"
                  >
                    Hesabımı Sil
                  </button>
                </div>
              </>
            )}

            {deleteStep === 'password' && (
              <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Kalıcı silme işlemini onaylamak için mevcut hesap şifrenizi girin.
                </p>

                {!hasPasswordProvider && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>
                      Bu hesap yalnızca Google ile giriş yaptığı için şifre doğrulaması
                      yapılamıyor.
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Mevcut Şifre
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type={showDeletePassword ? 'text' : 'password'}
                      value={deletePassword}
                      onChange={(e) => {
                        setDeletePassword(e.target.value);
                        if (deleteError) setDeleteError(null);
                      }}
                      disabled={isDeletingAccount || !hasPasswordProvider}
                      placeholder="Mevcut şifrenizi girin"
                      autoFocus
                      className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-rose-500 outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={() => setShowDeletePassword((prev) => !prev)}
                      className="absolute right-3 top-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                      title={showDeletePassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    >
                      {showDeletePassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {deleteError && (
                  <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span className="leading-snug">{deleteError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isDeletingAccount}
                    onClick={resetDeleteFlow}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmPermanentDelete()}
                    disabled={isDeletingAccount || !hasPasswordProvider || isProtectedAccount}
                    className="px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {isDeletingAccount ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Siliniyor...</span>
                      </>
                    ) : (
                      <span>Hesabımı Kalıcı Olarak Sil</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <PinSetupModal
        isOpen={pinModalMode !== null}
        mode={pinModalMode || 'setup'}
        lockoutUntil={lockoutUntil}
        onClose={() => setPinModalMode(null)}
        onConfirmPin={setupAndEnablePin}
        onVerifyCurrentPin={verifyCurrentPin}
        onChangePin={changePin}
        onSuccess={() => {
          if (pinModalMode === 'change') {
            setAppLockSuccess("4 haneli uygulama kilidi PIN'iniz güncellendi.");
          }
        }}
      />
    </div>
  );
};
