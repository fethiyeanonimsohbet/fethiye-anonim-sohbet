import React, { useState } from 'react';
import {
  Sparkles,
  Lock,
  Mail,
  User,
  UserPlus,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  Trash2,
  LogOut,
  Loader2,
  Info,
  CheckCircle2,
  X,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isProtectedAccountUid } from '../firebase';
import { AVATAR_COLORS, AVATAR_ICONS, isForbiddenUsername } from '../types';
import { AvatarIcon } from '../components/AvatarIcon';
import { APP_LOGO_SRC } from '../components/Navbar';
import { validatePasswordWithConfirmation } from '../utils/password';
import {
  clearSecureCredentials,
  loadSecureCredentials,
  saveSecureCredentials,
} from '../utils/secureCredentials';
import {
  TermsConsentCheckbox,
  TermsReaderModal,
  TermsReaderTarget,
} from '../components/TermsConsent';

const VERTICAL_AUTH_SCENERY_SRC =
  '/assets/aistudio/file_000000001c58820aaa49cdd529aaa3a6_e325dbf2.png';

/**
 * Onaylı Giriş / Kayıt tasarımındaki dikey Fethiye koyu arka plan fotoğrafı.
 */
const CoastalAuthBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-0 overflow-hidden select-none bg-[#083066] dark:bg-slate-950"
  >
    <img
      src={VERTICAL_AUTH_SCENERY_SRC}
      alt=""
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover object-center"
    />
    {/* Karanlık mod ve alt/üst beyaz yazılar için hafif okunabilirlik geçişi */}
    <div className="absolute inset-0 bg-gradient-to-b from-slate-950/15 via-transparent to-slate-950/30 dark:from-slate-950/65 dark:via-slate-950/50 dark:to-slate-950/75 pointer-events-none" />
  </div>
);

export const AuthView: React.FC = () => {
  const {
    currentUser,
    registerWithEmail,
    loginWithEmail,
    sendPasswordReset,
    completeProfileSetup,
    needsProfileSetup,
    hasLocalDeletionHint,
    hasPasswordProvider,
    deleteOrphanAuthAccount,
    checkUsernameAvailable,
    deletionSuccessMessage,
    clearDeletionSuccessMessage,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showRegisterConfirmPassword, setShowRegisterConfirmPassword] = useState(false);

  // Profile fields
  const [username, setUsername] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0].name);
  const [avatarIcon, setAvatarIcon] = useState(AVATAR_ICONS[0]);
  const [bio, setBio] = useState('');

  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showOrphanDeleteModal, setShowOrphanDeleteModal] = useState(false);
  const [orphanDeletePassword, setOrphanDeletePassword] = useState('');
  const [showOrphanPassword, setShowOrphanPassword] = useState(false);
  const [isDeletingOrphan, setIsDeletingOrphan] = useState(false);
  const [orphanDeleteError, setOrphanDeleteError] = useState<string | null>(null);

  const [rememberMe, setRememberMe] = useState(false);
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [termsReaderTarget, setTermsReaderTarget] = useState<TermsReaderTarget | null>(null);
  const hasUserEditedLoginRef = React.useRef(false);

  // Android Keystore içinde saklı kimlik bilgileri varsa giriş formunu otomatik doldur
  React.useEffect(() => {
    let isCancelled = false;
    loadSecureCredentials().then((stored) => {
      if (isCancelled || hasUserEditedLoginRef.current) {
        return;
      }
      if (stored.hasCredentials && stored.email && stored.password) {
        setEmail(stored.email);
        setPassword(stored.password);
        setRememberMe(true);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, []);

  // Debounced username availability check
  React.useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (clean.length < 3) {
      setUsernameStatus('idle');
      return;
    }
    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const avail = await checkUsernameAvailable(clean);
        setUsernameStatus(avail ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [username, checkUsernameAvailable]);

  const handleRememberMeChange = (checked: boolean) => {
    setRememberMe(checked);
    if (!checked) {
      void clearSecureCredentials();
    }
  };

  const handleOpenForgotPassword = () => {
    setResetEmail(email.trim());
    setResetError(null);
    setResetSuccess(null);
    setShowForgotPasswordModal(true);
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingReset) return;
    setResetError(null);
    setResetSuccess(null);
    setIsSendingReset(true);

    try {
      await sendPasswordReset(resetEmail);
      setResetSuccess(
        'Eğer bu e-posta adresine kayıtlı bir hesabınız varsa şifre sıfırlama bağlantısı gönderildi. Lütfen gelen kutunuzu ve spam klasörünüzü kontrol edin.'
      );
    } catch (err: unknown) {
      setResetError(
        (err as Error)?.message ||
          'Şifre sıfırlama e-postası gönderilemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    clearDeletionSuccessMessage();
    setIsLoading(true);

    const cleanEmail = email.trim();
    try {
      await loginWithEmail(cleanEmail, password);
      if (rememberMe) {
        await saveSecureCredentials(cleanEmail, password);
      } else {
        await clearSecureCredentials();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
        setErrorMsg('E-posta veya şifre hatalı. Lütfen kontrol edip tekrar deneyin.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('Lütfen geçerli bir e-posta adresi girin.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Çok fazla başarısız giriş denemesi yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('E-posta ve şifre ile giriş şu anda kullanılamıyor.');
      } else {
        console.warn('Login issue:', err);
        setErrorMsg('Giriş yapılırken bir hata oluştu: ' + ((err as Error)?.message || 'Bilinmeyen hata'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmPasswordError(null);
    clearDeletionSuccessMessage();

    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername.length < 3) {
      setErrorMsg('Kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }

    const passwordValidation = validatePasswordWithConfirmation(password, confirmPassword);
    if (!passwordValidation.isValid) {
      if (passwordValidation.policyErrorMessage) {
        setErrorMsg(passwordValidation.policyErrorMessage);
      }
      if (!passwordValidation.doMatch) {
        const mismatchMsg =
          passwordValidation.matchErrorMessage || 'Girdiğiniz şifreler birbiriyle eşleşmiyor.';
        setConfirmPasswordError(mismatchMsg);
        if (!passwordValidation.policyErrorMessage) {
          setErrorMsg(mismatchMsg);
        }
      }
      return;
    }

    if (!isAdultConfirmed) {
      setErrorMsg('Kayıt olmak için 18 yaşında veya daha büyük olduğunuzu onaylamalısınız.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMsg(
        "Kayıt olmak için Kullanım Şartları'nı ve Topluluk Kuralları'nı okuyup kabul etmelisiniz."
      );
      return;
    }

    setIsLoading(true);

    try {
      await registerWithEmail(
        email.trim(),
        password,
        cleanUsername,
        `@${cleanUsername}`,
        avatarColor,
        avatarIcon,
        bio,
        undefined,
        acceptedTerms,
        isAdultConfirmed
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/email-already-in-use') {
        setErrorMsg('Bu e-posta adresi ile zaten bir hesap açılmış.');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('E-posta ve şifre ile kayıt şu anda kullanılamıyor.');
      } else {
        console.warn('Register issue:', err);
        const rawMsg = (err as Error)?.message || 'Kayıt sırasında bir hata oluştu.';
        if (rawMsg.includes('koleksiyonuna') || rawMsg.includes('permission') || rawMsg.includes('Firestore')) {
          setErrorMsg(`Firestore Hatası: ${rawMsg}`);
        } else {
          setErrorMsg(rawMsg);
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompleteProfileSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername.length < 3) {
      setErrorMsg('Kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }

    if (!isAdultConfirmed) {
      setErrorMsg('Devam etmek için 18 yaşında veya daha büyük olduğunuzu onaylamalısınız.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMsg(
        "Devam etmek için Kullanım Şartları'nı ve Topluluk Kuralları'nı okuyup kabul etmelisiniz."
      );
      return;
    }

    setIsLoading(true);
    try {
      await completeProfileSetup(
        cleanUsername,
        `@${cleanUsername}`,
        avatarColor,
        avatarIcon,
        bio,
        undefined,
        acceptedTerms,
        isAdultConfirmed
      );
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Profil oluşturulurken hata oluştu.');
    } finally {
      setIsLoading(false);
    }
  };

  // Profile setup needed (account without Firestore profile)
  if (needsProfileSetup) {
    const canDeleteOrphanAuth = Boolean(
      hasPasswordProvider &&
      currentUser?.emailVerified &&
      !isProtectedAccountUid(currentUser?.uid)
    );

    const handleConfirmOrphanDelete = async (e: React.FormEvent) => {
      e.preventDefault();
      if (isDeletingOrphan) return;
      if (!orphanDeletePassword.trim()) {
        setOrphanDeleteError('Lütfen mevcut şifrenizi girin.');
        return;
      }
      setOrphanDeleteError(null);
      setIsDeletingOrphan(true);
      try {
        await deleteOrphanAuthAccount(orphanDeletePassword);
        setShowOrphanDeleteModal(false);
        setOrphanDeletePassword('');
      } catch (err: unknown) {
        const msg = (err as Error)?.message || '';
        setOrphanDeleteError(
          msg && !msg.startsWith('{')
            ? msg
            : 'Giriş hesabı silinemedi. Lütfen tekrar deneyin.'
        );
      } finally {
        setIsDeletingOrphan(false);
      }
    };

    return (
      <div className="relative flex-1 overflow-y-auto p-5 flex flex-col justify-center">
        <CoastalAuthBackdrop />
        <div className="relative z-10 max-w-md mx-auto w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-6 rounded-[28px] shadow-2xl border border-white/70 dark:border-slate-800">
          <div className="text-center mb-5">
            <div className="w-14 h-14 mx-auto rounded-2xl overflow-hidden bg-[#061c4e] shadow-lg shadow-cyan-500/25 mb-3">
              <img
                src={APP_LOGO_SRC}
                alt="Fethiye Anonim Sohbet Logosu"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <h2 className="text-xl font-black text-slate-800 dark:text-slate-100">Anonim Profilini Tamamla</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Hesabın doğrulandı. Şimdi Fethiye sohbetlerinde seni temsil edecek anonim kimliğini seç!
            </p>
          </div>

          {hasLocalDeletionHint && (
            <div className="mb-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <span className="leading-snug">
                Bu tarayıcıda daha önce başlatılmış bir hesap silme izi görünüyor; ancak sunucuda aktif bir silme kilidi veya profil bulunmadı. İsterseniz yeni bir profil oluşturabilir ya da yalnızca giriş hesabınızı silebilirsiniz.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-transparent dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleCompleteProfileSetup} className="space-y-4">
            {/* Live Avatar Preview */}
            <div className="flex items-center justify-center gap-4 py-2.5 px-3 bg-cyan-50/70 dark:bg-slate-800 rounded-2xl border border-cyan-100 dark:border-slate-700">
              <AvatarIcon
                iconName={avatarIcon}
                colorName={avatarColor}
                size="lg"
                shape="circle"
                showOnlineStatus
                isOnline
              />
              <div className="text-left">
                <span className="text-[10px] font-semibold text-slate-400 block uppercase tracking-wider">
                  Önizleme
                </span>
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100 block">
                  @{username || 'kullanici'}
                </span>
                <span className="text-[11px] text-teal-600 dark:text-teal-400 font-medium flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  Anonim Üye
                </span>
              </div>
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Kullanıcı Adı *
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 font-bold text-sm">
                  @
                </span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="deniz_yolcusu"
                  maxLength={25}
                  className="w-full pl-8 pr-10 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs font-medium focus:ring-2 focus:ring-teal-500 outline-none"
                />
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                  {usernameStatus === 'checking' && <span className="text-[10px] text-slate-400">Kontrol ediliyor...</span>}
                  {usernameStatus === 'available' && <Check className="w-4 h-4 text-emerald-500" />}
                  {usernameStatus === 'taken' && (
                    <span className="text-[10px] text-rose-500 font-bold">
                      {isForbiddenUsername(username) ? 'Ayrılmış ad' : 'Kullanımda'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Avatar Color Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Profil Rengi
              </label>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setAvatarColor(c.name)}
                    className={`w-7 h-7 rounded-full flex-shrink-0 transition-transform ${c.bg} ${
                      avatarColor === c.name ? 'ring-2 ring-offset-2 dark:ring-offset-slate-900 ring-teal-500 scale-110' : 'opacity-80 hover:opacity-100'
                    }`}
                    title={c.name}
                  />
                ))}
              </div>
            </div>

            {/* Avatar Icon Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Anonim Simge
              </label>
              <div className="grid grid-cols-6 gap-2">
                {AVATAR_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setAvatarIcon(ic)}
                    className={`p-2 rounded-xl flex items-center justify-center border transition-all ${
                      avatarIcon === ic
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <AvatarIcon iconName={ic} colorName={avatarColor} size="sm" shape="circle" />
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
              <label
                htmlFor="setup-age-consent"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="setup-age-consent"
                  type="checkbox"
                  checked={isAdultConfirmed}
                  disabled={isLoading}
                  onChange={(e) => {
                    setIsAdultConfirmed(e.target.checked);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-600 focus:ring-teal-500 focus:ring-offset-0 bg-white dark:bg-slate-900 cursor-pointer accent-teal-600 flex-shrink-0"
                />
                <span className="text-[11.5px] font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
                  18 yaşında veya daha büyüğüm.
                </span>
              </label>
            </div>

            <TermsConsentCheckbox
              id="setup-terms-consent"
              checked={acceptedTerms}
              disabled={isLoading}
              onChange={(checked) => {
                setAcceptedTerms(checked);
                if (errorMsg) setErrorMsg(null);
              }}
              onOpenDocument={(target) => setTermsReaderTarget(target)}
            />

            <button
              type="submit"
              disabled={isLoading || usernameStatus === 'taken' || !acceptedTerms || !isAdultConfirmed}
              className="w-full py-3 bg-gradient-to-r from-cyan-400 via-teal-600 to-sky-900 hover:brightness-105 text-white rounded-full font-bold text-sm shadow-lg shadow-teal-700/25 transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? 'Kaydediliyor...' : 'Sohbete Başla!'}
            </button>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
            {canDeleteOrphanAuth && (
              <button
                type="button"
                onClick={() => {
                  setOrphanDeleteError(null);
                  setOrphanDeletePassword('');
                  setShowOrphanPassword(false);
                  setShowOrphanDeleteModal(true);
                }}
                className="w-full py-2.5 rounded-full bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yalnızca Giriş Hesabını Sil</span>
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="w-full py-2.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıkış Yap</span>
            </button>
          </div>
        </div>

        {showOrphanDeleteModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs">
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100">Yetim Giriş Hesabını Sil</h3>
                  <p className="text-[11px] text-slate-400">Yalnızca Firebase Authentication kaydı</p>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
                Bu işlem yalnızca giriş (Firebase Authentication) hesabınızı kalıcı olarak siler. Varsa veritabanında geride kalmış eski kayıtlar olabilir; bu işlem onları doğrulamaz veya temizlemez.
              </div>

              <form onSubmit={handleConfirmOrphanDelete} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Mevcut Şifre
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showOrphanPassword ? 'text' : 'password'}
                      value={orphanDeletePassword}
                      onChange={(e) => {
                        setOrphanDeletePassword(e.target.value);
                        if (orphanDeleteError) setOrphanDeleteError(null);
                      }}
                      disabled={isDeletingOrphan}
                      placeholder="Mevcut şifrenizi girin"
                      autoFocus
                      className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-rose-500 outline-none"
                    />
                    <button
                      type="button"
                      disabled={isDeletingOrphan}
                      onClick={() => setShowOrphanPassword((prev) => !prev)}
                      className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showOrphanPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {orphanDeleteError && (
                  <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{orphanDeleteError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isDeletingOrphan}
                    onClick={() => {
                      setShowOrphanDeleteModal(false);
                      setOrphanDeleteError(null);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={isDeletingOrphan}
                    className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    {isDeletingOrphan ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Siliniyor...</span>
                      </>
                    ) : (
                      <span>Giriş Hesabını Sil</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <TermsReaderModal
          isOpen={termsReaderTarget !== null}
          initialTarget={termsReaderTarget || 'terms'}
          onClose={() => setTermsReaderTarget(null)}
        />
      </div>
    );
  }

  return (
    <div className="relative flex-1 overflow-y-auto px-4 py-5 flex flex-col justify-between">
      <CoastalAuthBackdrop />

      {/* Header & Orijinal Logo */}
      <div className="relative z-10 text-center pt-2 pb-3">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl overflow-hidden bg-[#061c4e] shadow-[0_10px_28px_rgba(34,211,238,0.38)] border border-cyan-300/40 mb-2.5">
          <img
            src={APP_LOGO_SRC}
            alt="Fethiye Anonim Sohbet Logosu"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]">
          Fethiye Anonim{' '}
          <span className="text-cyan-300 italic">Sohbet</span>
        </h1>
        <p className="text-xs font-medium text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)] mt-1 max-w-xs mx-auto">
          Kimliğini gizleyerek özgürce ve güvenle birebir sohbet et.
        </p>
      </div>

      {/* Auth Card */}
      <div className="relative z-10 max-w-md mx-auto w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-5 rounded-[28px] shadow-[0_16px_44px_rgba(4,24,62,0.35)] dark:shadow-none border border-white/80 dark:border-slate-800 my-auto">
        {/* Pill Tab Switch */}
        <div className="flex p-1 bg-slate-100/90 dark:bg-slate-800 rounded-full mb-4 border border-slate-200/70 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
              setConfirmPasswordError(null);
              clearDeletionSuccessMessage();
            }}
            className={`flex-1 py-2 px-3 text-xs font-bold rounded-full transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'login'
                ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-900 text-white shadow-md shadow-teal-700/25'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Giriş Yap</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
              setConfirmPasswordError(null);
              clearDeletionSuccessMessage();
            }}
            className={`flex-1 py-2 px-3 text-xs font-bold rounded-full transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'register'
                ? 'bg-gradient-to-r from-teal-400 via-teal-600 to-sky-900 text-white shadow-md shadow-teal-700/25'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Yeni Kayıt</span>
          </button>
        </div>

        {deletionSuccessMessage && (
          <div className="mb-4 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="font-semibold leading-snug">{deletionSuccessMessage}</span>
            </div>
            <button
              type="button"
              onClick={clearDeletionSuccessMessage}
              aria-label="Bildirimi kapat"
              className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 cursor-pointer flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5"
              >
                E-posta Adresiniz
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-sky-900 dark:text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    hasUserEditedLoginRef.current = true;
                    setEmail(e.target.value);
                  }}
                  placeholder="ornek@posta.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none shadow-2xs"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Şifreniz
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-sky-900 dark:text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    hasUserEditedLoginRef.current = true;
                    setPassword(e.target.value);
                  }}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none shadow-2xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  className="absolute right-3.5 top-2.5 text-sky-900/70 dark:text-slate-400 hover:text-sky-950 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none group">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => handleRememberMeChange(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-teal-500 focus:ring-offset-0 bg-white dark:bg-slate-800 cursor-pointer accent-emerald-600"
                />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-slate-950 dark:group-hover:text-white transition-colors">
                  Beni Hatırla
                </span>
              </label>
              <button
                type="button"
                onClick={handleOpenForgotPassword}
                className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 transition-colors cursor-pointer shrink-0 leading-none py-1"
              >
                Şifremi Unuttum?
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-cyan-400 via-teal-600 to-blue-900 hover:brightness-105 text-white rounded-full font-bold text-sm shadow-lg shadow-teal-700/25 transition-all active:scale-98 disabled:opacity-50 mt-2 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{isLoading ? 'Giriş Yapılıyor...' : 'Giriş Yap'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3">
            {/* Privacy notice banner */}
            <div className="p-2.5 bg-cyan-50/80 dark:bg-teal-500/10 border border-cyan-200/70 dark:border-teal-500/30 rounded-2xl flex items-center gap-2 text-teal-900 dark:text-teal-200 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0" />
              <span>E-posta adresiniz diğer kullanıcılara <b>asla</b> görünmez.</span>
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                E-posta Adresi *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-sky-900 dark:text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@posta.com"
                  className="w-full pl-10 pr-3.5 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                />
              </div>
            </div>

            {/* Username */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Kullanıcı Adı *
                </label>
                {usernameStatus === 'available' && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-0.5">
                    <Check className="w-3 h-3" /> Kullanılabilir
                  </span>
                )}
                {usernameStatus === 'taken' && (
                  <span className="text-[10px] text-rose-500 font-bold">
                    {isForbiddenUsername(username) ? 'Ayrılmış ad' : 'Zaten alınmış'}
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-sky-900 dark:text-slate-400 font-bold text-xs">
                  @
                </span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="fethiyeli_48"
                  maxLength={25}
                  className="w-full pl-8 pr-3.5 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs font-medium focus:ring-2 focus:ring-teal-500 outline-none"
                />
              </div>
            </div>

            {/* Passwords */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Şifre *
                  </label>
                  <div className="relative">
                    <input
                      type={showRegisterPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-3.5 pr-9 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword((prev) => !prev)}
                      aria-label={showRegisterPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      title={showRegisterPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showRegisterPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Şifre Tekrarı *
                  </label>
                  <div className="relative">
                    <input
                      type={showRegisterConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Tekrar yazın"
                      className="w-full pl-3.5 pr-9 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegisterConfirmPassword((prev) => !prev)}
                      aria-label={
                        showRegisterConfirmPassword ? 'Şifre tekrarını gizle' : 'Şifre tekrarını göster'
                      }
                      title={showRegisterConfirmPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showRegisterConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {confirmPasswordError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{confirmPasswordError}</span>
                </p>
              )}
            </div>

            <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
              <label
                htmlFor="register-age-consent"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="register-age-consent"
                  type="checkbox"
                  checked={isAdultConfirmed}
                  disabled={isLoading}
                  onChange={(e) => {
                    setIsAdultConfirmed(e.target.checked);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-600 focus:ring-teal-500 focus:ring-offset-0 bg-white dark:bg-slate-900 cursor-pointer accent-teal-600 flex-shrink-0"
                />
                <span className="text-[11.5px] font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
                  18 yaşında veya daha büyüğüm.
                </span>
              </label>
            </div>

            <TermsConsentCheckbox
              id="register-terms-consent"
              checked={acceptedTerms}
              disabled={isLoading}
              onChange={(checked) => {
                setAcceptedTerms(checked);
                if (errorMsg) setErrorMsg(null);
              }}
              onOpenDocument={(target) => setTermsReaderTarget(target)}
            />

            <button
              type="submit"
              disabled={isLoading || usernameStatus === 'taken' || !acceptedTerms || !isAdultConfirmed}
              className="w-full py-2.5 bg-gradient-to-r from-cyan-400 via-teal-600 to-blue-900 hover:brightness-105 text-white rounded-full font-bold text-sm shadow-lg shadow-teal-700/25 transition-all active:scale-98 disabled:opacity-50 mt-1 cursor-pointer"
            >
              {isLoading ? 'Hesap Oluşturuluyor...' : 'Kaydı Tamamla'}
            </button>
          </form>
        )}
      </div>

      {/* Footer Info */}
      <div className="relative z-10 pt-3 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
        <ShieldCheck className="w-3.5 h-3.5 text-cyan-200 flex-shrink-0" />
        <span>Fethiye Anonim Sohbet • Güvenli ve Birebir İletişim</span>
      </div>

      {/* Şifremi Unuttum Modal */}
      {showForgotPasswordModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-[28px] p-5 shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-cyan-50 dark:bg-teal-500/15 border border-cyan-100 dark:border-teal-500/30 flex items-center justify-center flex-shrink-0">
                  <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                </div>
                <div>
                  <h2
                    id="forgot-password-title"
                    className="text-sm font-bold text-slate-900 dark:text-white"
                  >
                    Şifremi Sıfırla
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    E-posta ile şifre yenileme bağlantısı al
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isSendingReset) {
                    setShowForgotPasswordModal(false);
                  }
                }}
                aria-label="Kapat"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-transparent dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span className="leading-snug">{resetError}</span>
              </div>
            )}

            {resetSuccess && (
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                <span className="leading-snug">{resetSuccess}</span>
              </div>
            )}

            <form onSubmit={handleForgotPasswordSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  E-posta Adresiniz
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="reset-email"
                    name="resetEmail"
                    type="email"
                    autoComplete="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="ornek@posta.com"
                    className="w-full pl-10 pr-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Gelen kutunuzda göremezseniz spam/gereksiz klasörünü kontrol edin.
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSendingReset}
                  onClick={() => setShowForgotPasswordModal(false)}
                  className="flex-1 py-2.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {resetSuccess ? 'Girişe Dön' : 'Vazgeç'}
                </button>
                <button
                  type="submit"
                  disabled={isSendingReset}
                  className="flex-1 py-2.5 bg-gradient-to-r from-cyan-500 via-teal-600 to-sky-900 hover:brightness-105 text-white rounded-full font-bold text-xs shadow-md shadow-teal-600/25 transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isSendingReset && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSendingReset ? 'Gönderiliyor...' : 'Bağlantı Gönder'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <TermsReaderModal
        isOpen={termsReaderTarget !== null}
        initialTarget={termsReaderTarget || 'terms'}
        onClose={() => setTermsReaderTarget(null)}
      />
    </div>
  );
};
