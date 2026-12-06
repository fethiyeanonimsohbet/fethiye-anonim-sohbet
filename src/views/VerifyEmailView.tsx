import React, { useState, useEffect } from 'react';
import {
  Mail,
  RefreshCw,
  Send,
  LogOut,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const VerifyEmailView: React.FC = () => {
  const { currentUser, reloadUserVerification, sendVerificationEmail, logout } = useAuth();

  const [isChecking, setIsChecking] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cooldown countdown
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleCheckAgain = async () => {
    setIsChecking(true);
    setErrorMessage(null);
    setInfoMessage(null);

    console.log('[VerifyEmailView] Doğrulama durumu kontrol ediliyor:', {
      uid: currentUser?.uid,
      email: currentUser?.email,
      currentEmailVerified: currentUser?.emailVerified,
    });

    try {
      const isVerified = await reloadUserVerification();
      console.log('[VerifyEmailView] Doğrulama kontrol sonucu:', {
        uid: currentUser?.uid,
        email: currentUser?.email,
        isVerified,
        timestamp: new Date().toISOString(),
      });
      if (isVerified) {
        setInfoMessage('E-posta adresiniz başarıyla doğrulandı! Uygulama açılıyor...');
      } else {
        setErrorMessage('E-posta henüz doğrulanmamış görünüyor. Lütfen gelen kutunuzdaki doğrulama bağlantısına tıkladığınızdan emin olun (Spam klasörünü de kontrol ediniz).');
      }
    } catch (err: unknown) {
      const fbErr = err as { code?: string; message?: string; cause?: unknown };
      console.log('[VerifyEmailView] Doğrulama kontrol HATA:', {
        code: fbErr?.code ?? 'unknown',
        message: fbErr?.message ?? String(err),
        rawError: err,
      });
      setErrorMessage(fbErr?.message || 'Doğrulama durumu kontrol edilirken bir hata oluştu.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setIsSending(true);
    setErrorMessage(null);
    setInfoMessage(null);

    console.log('[VerifyEmailView] Yeniden gönderim başlatılıyor:', {
      uid: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
    });

    try {
      await sendVerificationEmail();
      console.log('[VerifyEmailView] sendEmailVerification() sonucu: BAŞARILI', {
        uid: currentUser?.uid,
        email: currentUser?.email,
        timestamp: new Date().toISOString(),
      });
      setInfoMessage('Doğrulama bağlantısı e-posta adresinize tekrar gönderildi. Lütfen gelen kutunuzu ve spam klasörünüzü kontrol edin.');
      setCooldown(60); // 60 seconds cooldown to avoid rate-limits
    } catch (err: unknown) {
      const fbErr = err as { code?: string; message?: string; cause?: unknown };
      console.log('[VerifyEmailView] sendEmailVerification() sonucu: HATA', {
        code: fbErr?.code ?? 'unknown',
        message: fbErr?.message ?? String(err),
        cause: fbErr?.cause,
        rawError: err,
      });
      setErrorMessage(fbErr?.message || 'Doğrulama e-postası gönderilemedi. Lütfen biraz bekleyip tekrar deneyin.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-teal-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 p-6 overflow-y-auto">
      {/* Header */}
      <div className="text-center pt-4">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-tr from-teal-600 to-cyan-500 text-white shadow-xl shadow-teal-500/25 mb-4 animate-in zoom-in duration-300">
          <Mail className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100 tracking-tight">
          E-posta Doğrulaması
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
          Fethiye Anonim Sohbet'in güvenli ve kaliteli topluluk ortamını korumak için hesabınızı doğrulamanız gerekmektedir.
        </p>
      </div>

      {/* Main Card */}
      <div className="max-w-md mx-auto w-full bg-white dark:bg-slate-900 p-6 rounded-3xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-100 dark:border-slate-800 my-auto space-y-4">
        {/* Email Address Display */}
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700 text-center">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Doğrulama Bağlantısı Gönderilen Adres
          </span>
          <span className="text-sm font-black text-slate-800 dark:text-slate-100 break-all select-all">
            {currentUser?.email || 'E-posta adresi'}
          </span>
        </div>

        {/* Status Messages */}
        {infoMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2.5 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
            <span className="leading-snug">{infoMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
        )}

        {/* Instructions */}
        <div className="bg-teal-50/60 dark:bg-teal-500/10 rounded-2xl p-3.5 border border-teal-100 dark:border-teal-500/30 space-y-2 text-xs text-teal-900 dark:text-teal-200">
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center text-[10px] flex-shrink-0 mt-0.5">
              1
            </span>
            <span>Gelen kutunuza (ve gerekiyorsa Spam/Önemsiz klasörüne) gidin.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center text-[10px] flex-shrink-0 mt-0.5">
              2
            </span>
            <span>Firebase tarafından gönderilen e-postadaki onay bağlantısına tıklayın.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center text-[10px] flex-shrink-0 mt-0.5">
              3
            </span>
            <span>Bağlantıya tıkladıktan sonra aşağıdaki <b>"Doğruladım, Tekrar Kontrol Et"</b> butonuna basın.</span>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2.5 pt-1">
          {/* Check Verification Button */}
          <button
            type="button"
            onClick={handleCheckAgain}
            disabled={isChecking}
            className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl font-bold text-sm shadow-md shadow-teal-600/25 transition-transform active:scale-98 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Kontrol Ediliyor...' : 'Doğruladım, Tekrar Kontrol Et'}</span>
          </button>

          {/* Resend Verification Email Button */}
          <button
            type="button"
            onClick={handleResend}
            disabled={isSending || cooldown > 0}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>
              {isSending
                ? 'Gönderiliyor...'
                : cooldown > 0
                ? `Yeniden Gönder (${cooldown} sn)`
                : 'Doğrulama E-postasını Yeniden Gönder'}
            </span>
          </button>
        </div>
      </div>

      {/* Footer & Logout */}
      <div className="text-center pt-4 space-y-3">
        <button
          type="button"
          onClick={logout}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-semibold inline-flex items-center gap-1.5 transition-colors py-1 px-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <LogOut className="w-3.5 h-3.5 text-slate-400" />
          <span>Farklı Bir Hesapla Giriş Yap / Çıkış Yap</span>
        </button>

        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Fethiye Anonim Sohbet • Güvenli Topluluk Doğrulaması
        </p>
      </div>
    </div>
  );
};
