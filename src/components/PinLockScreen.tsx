import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Link2,
  Loader2,
  Lock,
  Mail,
  Send,
} from 'lucide-react';
import { useAppLock } from '../context/AppLockContext';
import { APP_LOCK_PIN_LENGTH } from '../utils/appLock';
import { acquireScreenSecurity, releaseScreenSecurity } from '../utils/screenSecurity';
import { APP_LOGO_SRC } from './Navbar';
import { PinKeypad } from './PinKeypad';
import { PinSetupModal } from './PinSetupModal';

const formatCooldown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const PinLockScreen: React.FC = () => {
  const {
    lockoutUntil,
    hasPendingEmailRecovery,
    isPinRecoveryVerified,
    autoRecoveryError,
    clearAutoRecoveryError,
    verifyAndUnlock,
    requestPinResetEmail,
    verifyPinResetEmailLink,
    completePinReset,
    cancelPinReset,
  } = useAppLock();

  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [remainingCooldownSec, setRemainingCooldownSec] = useState<number>(() =>
    lockoutUntil > Date.now() ? Math.ceil((lockoutUntil - Date.now()) / 1000) : 0
  );

  // PIN sıfırlama akışı state'leri
  const [recoveryStep, setRecoveryStep] = useState<'unlock' | 'email' | 'sent'>('unlock');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [pastedLink, setPastedLink] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryInfo, setRecoveryInfo] = useState<string | null>(null);
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [isVerifyingLink, setIsVerifyingLink] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Android üzerinde kilit ekranı açıkken ekran görüntüsünü engelle
  useEffect(() => {
    acquireScreenSecurity('app-lock-screen');
    return () => {
      releaseScreenSecurity('app-lock-screen');
    };
  }, []);

  useEffect(() => {
    const updateRemaining = () => {
      if (lockoutUntil > Date.now()) {
        setRemainingCooldownSec(Math.ceil((lockoutUntil - Date.now()) / 1000));
      } else {
        setRemainingCooldownSec(0);
      }
    };

    updateRemaining();
    if (lockoutUntil <= Date.now()) return;

    const timer = window.setInterval(updateRemaining, 500);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (autoRecoveryError) {
      setRecoveryStep('sent');
      setRecoveryError(autoRecoveryError);
    }
  }, [autoRecoveryError]);

  const isCoolingDown = remainingCooldownSec > 0;

  const handlePinChange = async (nextPin: string) => {
    if (isVerifying || isCoolingDown || isPinRecoveryVerified) return;
    setErrorMsg(null);
    setPin(nextPin);

    if (nextPin.length !== APP_LOCK_PIN_LENGTH) {
      return;
    }

    setIsVerifying(true);
    try {
      const result = await verifyAndUnlock(nextPin);
      if (result.success) {
        setPin('');
        setErrorMsg(null);
        return;
      }

      if (result.cooldownSeconds && result.cooldownSeconds > 0) {
        setErrorMsg(
          `Çok fazla hatalı deneme. Lütfen ${result.cooldownSeconds} saniye bekleyin.`
        );
      } else if (result.failedAttempts && result.failedAttempts < 4) {
        const leftBeforeWait = 4 - result.failedAttempts;
        setErrorMsg(
          `Hatalı PIN. Bekleme süresi başlamadan önce ${leftBeforeWait} deneme hakkınız kaldı.`
        );
      } else {
        setErrorMsg('Hatalı PIN. Lütfen tekrar deneyin.');
      }

      setTimeout(() => {
        setPin('');
      }, 220);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleOpenForgotPin = () => {
    clearAutoRecoveryError();
    setRecoveryError(null);
    setRecoveryInfo(null);
    setPastedLink('');
    setRecoveryStep(hasPendingEmailRecovery ? 'sent' : 'email');
  };

  const handleBackToUnlock = () => {
    clearAutoRecoveryError();
    setRecoveryError(null);
    setRecoveryInfo(null);
    setRecoveryStep('unlock');
  };

  const handleSendRecoveryEmail = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSendingLink || resendCooldownSec > 0) return;
    setRecoveryError(null);
    setRecoveryInfo(null);
    clearAutoRecoveryError();

    setIsSendingLink(true);
    try {
      await requestPinResetEmail(recoveryEmail);
      setResendCooldownSec(60);
      setRecoveryInfo(
        'Doğrulama bağlantısı kayıtlı e-posta adresinize gönderildi. Lütfen gelen kutunuzu ve spam klasörünüzü kontrol edin.'
      );
      setRecoveryStep('sent');
    } catch (err: unknown) {
      setRecoveryError((err as Error)?.message || 'Doğrulama bağlantısı gönderilemedi.');
    } finally {
      setIsSendingLink(false);
    }
  };

  const handleVerifyLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingLink) return;
    setRecoveryError(null);
    clearAutoRecoveryError();

    if (!pastedLink.trim()) {
      setRecoveryError('Lütfen e-postadaki doğrulama bağlantısını yapıştırın.');
      return;
    }

    setIsVerifyingLink(true);
    try {
      await verifyPinResetEmailLink(pastedLink);
      setPastedLink('');
      setRecoveryError(null);
    } catch (err: unknown) {
      setRecoveryError((err as Error)?.message || 'Doğrulama bağlantısı onaylanamadı.');
    } finally {
      setIsVerifyingLink(false);
    }
  };

  return (
    <div
      className="flex-1 flex flex-col items-center justify-between px-6 py-10 bg-gradient-to-b from-[#06244b] via-[#093568] to-[#062140] text-white select-none overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama Kilidi"
    >
      {/* Üst Başlık ve Kimlik Alanı */}
      <div className="w-full max-w-xs flex flex-col items-center text-center pt-4 space-y-3">
        <div className="relative">
          <img
            src={APP_LOGO_SRC}
            alt="Fethiye Anonim Sohbet"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-white/20"
          />
          <span className="w-7 h-7 rounded-xl bg-teal-500 text-white flex items-center justify-center shadow-md border-2 border-[#083066] absolute -bottom-1.5 -right-1.5">
            <Lock className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="space-y-1 pt-1">
          <h1 className="text-lg font-extrabold tracking-tight text-white">
            {recoveryStep === 'unlock' ? 'Uygulama Kilitli' : 'PIN Sıfırlama'}
          </h1>
          <p className="text-xs text-cyan-100/85 leading-relaxed">
            {recoveryStep === 'unlock'
              ? 'Devam etmek için 4 haneli PIN kodunuzu girin.'
              : recoveryStep === 'email'
              ? 'Mevcut Firebase hesabınıza ait e-posta adresinizi doğrulayın.'
              : 'E-postanızdaki bağlantıyı kopyalayıp aşağıya yapıştırın.'}
          </p>
        </div>
      </div>

      {/* Orta Alan: PIN Tuş Takımı veya PIN Sıfırlama Adımları */}
      {recoveryStep === 'unlock' ? (
        <div className="w-full max-w-xs space-y-5 my-auto py-6">
          {isCoolingDown ? (
            <div className="px-3.5 py-2.5 rounded-2xl bg-amber-500/20 border border-amber-300/35 text-amber-100 text-xs font-semibold flex items-center justify-center gap-2 text-center">
              <Clock className="w-4 h-4 text-amber-300 flex-shrink-0" />
              <span className="tabular-nums">
                Çok fazla hatalı deneme. Tekrar denemek için{' '}
                <strong>{formatCooldown(remainingCooldownSec)}</strong> bekleyin.
              </span>
            </div>
          ) : errorMsg ? (
            <div className="px-3.5 py-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-100 text-xs font-semibold flex items-center justify-center gap-2 text-center">
              <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : (
            <div className="h-[38px]" aria-hidden="true" />
          )}

          <PinKeypad
            variant="screen"
            value={pin}
            onChange={(next) => void handlePinChange(next)}
            disabled={isVerifying || isCoolingDown || isPinRecoveryVerified}
            hasError={Boolean(errorMsg) || isCoolingDown}
          />

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={handleOpenForgotPin}
              className="text-xs font-semibold text-cyan-200/90 hover:text-white underline underline-offset-4 py-2 px-3 rounded-xl hover:bg-white/8 transition-colors cursor-pointer"
            >
              PIN'imi Unuttum / PIN'i Sıfırla
            </button>
          </div>
        </div>
      ) : recoveryStep === 'email' ? (
        <form
          onSubmit={(e) => void handleSendRecoveryEmail(e)}
          className="w-full max-w-xs bg-white/10 border border-white/15 rounded-3xl p-4 space-y-3.5 my-auto backdrop-blur-xs select-text"
        >
          <p className="text-[11px] text-cyan-100/85 leading-relaxed">
            Güvenliğiniz için mevcut oturumdaki Firebase hesabınıza kayıtlı e-posta adresini kendiniz girin. Adres eşleşirse gelen kutunuza tek kullanımlık doğrulama bağlantısı gönderilir.
          </p>

          <div>
            <label className="block text-[11px] font-bold text-cyan-100 mb-1">
              Kayıtlı E-posta Adresi
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-cyan-200/70 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                autoComplete="email"
                value={recoveryEmail}
                onChange={(e) => {
                  setRecoveryEmail(e.target.value);
                  if (recoveryError) setRecoveryError(null);
                }}
                disabled={isSendingLink}
                placeholder="ornek@eposta.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-white/20 bg-white/10 focus:bg-white/15 text-xs text-white placeholder:text-cyan-200/45 focus:ring-2 focus:ring-teal-400 outline-none disabled:opacity-60"
              />
            </div>
          </div>

          {recoveryError && (
            <div className="p-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-100 text-[11px] font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0 mt-0.5" />
              <span className="leading-snug">{recoveryError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSendingLink || !recoveryEmail.trim()}
            className="w-full py-2.5 rounded-2xl bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSendingLink ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gönderiliyor...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Doğrulama Bağlantısı Gönder</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSendingLink}
            onClick={handleBackToUnlock}
            className="w-full py-2 rounded-xl text-xs font-semibold text-cyan-100/80 hover:text-white hover:bg-white/10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>PIN Girişine Dön</span>
          </button>
        </form>
      ) : (
        <div className="w-full max-w-sm bg-white/10 border border-white/15 rounded-3xl p-4 space-y-4 my-auto backdrop-blur-xs select-text">
          {recoveryInfo && (
            <div className="p-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-100 text-xs font-medium flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 flex-shrink-0 mt-0.5" />
              <span className="leading-snug">{recoveryInfo}</span>
            </div>
          )}

          <div className="p-3.5 rounded-2xl bg-teal-500/20 border border-teal-300/60 shadow-sm space-y-1.5">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-teal-300 flex-shrink-0 mt-0.5" />
              <p className="text-xs font-extrabold tracking-wide text-teal-200 leading-snug">
                ÖNEMLİ: E-POSTA BAĞLANTISINA TIKLAMAYIN
              </p>
            </div>
            <p className="text-xs text-cyan-50 leading-relaxed">
              E-postanıza gelen doğrulama bağlantısına uzun basarak bağlantı adresini kopyalayın. Ardından uygulamaya dönüp aşağıdaki alana yapıştırın.
            </p>
          </div>

          <form onSubmit={(e) => void handleVerifyLinkSubmit(e)} className="space-y-3">
            <div>
              <label
                htmlFor="pin-reset-link-input"
                className="block text-xs font-extrabold tracking-wide text-teal-200 mb-1.5"
              >
                E-POSTADAKİ BAĞLANTIYI BURAYA YAPIŞTIRIN
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-teal-300 absolute left-3 top-3" />
                <input
                  id="pin-reset-link-input"
                  type="url"
                  value={pastedLink}
                  onChange={(e) => {
                    setPastedLink(e.target.value);
                    if (recoveryError) setRecoveryError(null);
                  }}
                  disabled={isVerifyingLink}
                  placeholder="https://...oobCode=..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-teal-300/45 bg-white/10 focus:bg-white/15 text-xs text-white placeholder:text-cyan-200/50 focus:ring-2 focus:ring-teal-400 outline-none disabled:opacity-60"
                />
              </div>
              <p className="mt-1.5 text-xs text-cyan-100/90 leading-relaxed">
                Bağlantıyı kopyaladıktan sonra buraya yapıştırın ve "Bağlantıyı Doğrula ve Yeni PIN Belirle" düğmesine basın.
              </p>
            </div>

            {recoveryError && (
              <div className="p-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-100 text-[11px] font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0 mt-0.5" />
                <span className="leading-snug">{recoveryError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifyingLink || !pastedLink.trim()}
              className="w-full py-2.5 rounded-2xl bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer disabled:opacity-50"
            >
              {isVerifyingLink ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Bağlantı Doğrulanıyor...</span>
                </>
              ) : (
                <span>Bağlantıyı Doğrula ve Yeni PIN Belirle</span>
              )}
            </button>
          </form>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={isSendingLink || isVerifyingLink || resendCooldownSec > 0}
              onClick={() => {
                if (recoveryEmail.trim()) {
                  void handleSendRecoveryEmail();
                } else {
                  setRecoveryError(null);
                  setRecoveryStep('email');
                }
              }}
              className="text-[11px] font-semibold text-cyan-200 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              {resendCooldownSec > 0
                ? `Yeniden Gönder (${resendCooldownSec} sn)`
                : recoveryEmail.trim()
                ? 'Bağlantıyı Yeniden Gönder'
                : 'E-postayı Tekrar Gir'}
            </button>

            <button
              type="button"
              disabled={isVerifyingLink}
              onClick={handleBackToUnlock}
              className="text-[11px] font-semibold text-cyan-100/80 hover:text-white flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Geri Dön</span>
            </button>
          </div>
        </div>
      )}

      <div className="text-[11px] text-cyan-200/60 text-center pb-2">
        Fethiye Anonim Sohbet
      </div>

      <PinSetupModal
        isOpen={isPinRecoveryVerified}
        mode="reset"
        onClose={() => {
          cancelPinReset();
          setRecoveryStep('unlock');
        }}
        onConfirmPin={completePinReset}
      />
    </div>
  );
};
