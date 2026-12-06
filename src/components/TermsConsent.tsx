import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronRight,
  Loader2,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SETTINGS_INFO_SECTIONS } from '../data/settingsInfoContent';
import { CURRENT_TERMS_VERSION } from '../types';
import { APP_LOGO_SRC } from './Navbar';

export type TermsReaderTarget = 'terms' | 'community-rules';

interface TermsReaderModalProps {
  isOpen: boolean;
  initialTarget: TermsReaderTarget;
  onClose: () => void;
}

const COMMUNITY_RULES_TITLE = 'Topluluk Kuralları ve Yasaklanan Davranışlar';

export const TermsReaderModal: React.FC<TermsReaderModalProps> = ({
  isOpen,
  initialTarget,
  onClose,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const communityRulesRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      if (initialTarget === 'community-rules' && communityRulesRef.current) {
        communityRulesRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialTarget]);

  if (!isOpen) return null;

  const termsSection = SETTINGS_INFO_SECTIONS.terms;
  const visibleSubsections = termsSection.subsections.filter(
    (sub) => Boolean(sub.paragraphs?.length) || Boolean(sub.bullets?.length)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-5 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-reader-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 rounded-[28px] border border-slate-200/80 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 bg-gradient-to-r from-sky-100/90 via-slate-50 to-cyan-100/80 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/50 border-b border-sky-200/70 dark:border-slate-800 flex items-center justify-between gap-2.5 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200/80 dark:border-sky-500/30 text-[#0b2545] dark:text-sky-200 flex items-center justify-center flex-shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="terms-reader-title"
                className="text-sm font-black text-[#0b2545] dark:text-slate-100 truncate"
              >
                {initialTarget === 'community-rules'
                  ? 'Topluluk Kuralları'
                  : 'Kullanım Şartları'}
              </h3>
              <span className="block text-[10px] font-semibold text-[#0b4f6c] dark:text-cyan-300">
                Sürüm: {CURRENT_TERMS_VERSION}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-9 h-9 rounded-xl bg-white/90 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3"
        >
          <p className="text-[12.5px] text-[#0b2545] dark:text-slate-200 leading-relaxed font-medium">
            {termsSection.intro}
          </p>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleSubsections.map((sub) => {
              const isCommunityRulesSection = sub.title === COMMUNITY_RULES_TITLE;
              const isHighlighted =
                initialTarget === 'community-rules' && isCommunityRulesSection;

              return (
                <section
                  key={sub.title}
                  ref={isCommunityRulesSection ? communityRulesRef : undefined}
                  className={`py-3.5 first:pt-2 last:pb-1 space-y-2 ${
                    isHighlighted
                      ? 'rounded-2xl bg-cyan-50/70 dark:bg-teal-500/10 px-3 my-1 border border-cyan-200/80 dark:border-teal-500/30'
                      : ''
                  }`}
                >
                  <h4 className="text-[13px] font-extrabold text-[#0b2545] dark:text-slate-100 leading-snug">
                    {sub.title}
                  </h4>

                  {sub.paragraphs?.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-[12.5px] text-slate-700 dark:text-slate-300 leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {sub.bullets && sub.bullets.length > 0 && (
                    <ul className="space-y-1.5 pl-4 list-disc marker:text-teal-600 dark:marker:text-teal-400">
                      {sub.bullets.map((bullet, bIdx) => (
                        <li
                          key={bIdx}
                          className="text-[12.5px] text-slate-700 dark:text-slate-300 leading-relaxed"
                        >
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-[#0b2545] via-[#0b4f6c] to-teal-700 hover:brightness-110 text-white font-bold text-xs transition-all cursor-pointer active:scale-98"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};

interface TermsConsentCheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  onOpenDocument: (target: TermsReaderTarget) => void;
}

export const TermsConsentCheckbox: React.FC<TermsConsentCheckboxProps> = ({
  id,
  checked,
  onChange,
  disabled = false,
  onOpenDocument,
}) => {
  return (
    <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
      <div className="flex items-start gap-2.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-teal-600 focus:ring-teal-500 focus:ring-offset-0 bg-white dark:bg-slate-900 cursor-pointer accent-teal-600 flex-shrink-0"
        />
        <div className="text-[11.5px] leading-relaxed text-slate-700 dark:text-slate-200 select-none">
          <button
            type="button"
            onClick={() => onOpenDocument('terms')}
            className="font-bold text-teal-700 dark:text-teal-300 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-800 dark:hover:text-teal-200 cursor-pointer"
          >
            Kullanım Şartları
          </button>
          <label htmlFor={id} className="cursor-pointer">
            &apos;nı ve{' '}
          </label>
          <button
            type="button"
            onClick={() => onOpenDocument('community-rules')}
            className="font-bold text-teal-700 dark:text-teal-300 underline decoration-teal-500/60 underline-offset-2 hover:text-teal-800 dark:hover:text-teal-200 cursor-pointer"
          >
            Topluluk Kuralları
          </button>
          <label htmlFor={id} className="cursor-pointer">
            &apos;nı okudum, kabul ediyorum.
          </label>
        </div>
      </div>
    </div>
  );
};

interface TermsAcceptanceGateProps {
  username?: string;
  onAccept: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const TermsAcceptanceGate: React.FC<TermsAcceptanceGateProps> = ({
  username,
  onAccept,
  onLogout,
}) => {
  const [accepted, setAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [readerTarget, setReaderTarget] = useState<TermsReaderTarget | null>(null);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accepted || isSubmitting) {
      if (!accepted) {
        setErrorMsg(
          'Devam etmek için Kullanım Şartları ve Topluluk Kuralları\'nı okuyup kabul etmelisiniz.'
        );
      }
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onAccept();
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      setErrorMsg(
        msg && !msg.startsWith('{')
          ? msg
          : 'Onay kaydedilemedi. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-5 bg-gradient-to-b from-cyan-100/80 via-sky-50 to-cyan-200/80 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 overflow-y-auto">
      <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 rounded-[28px] border border-white/90 dark:border-slate-800 shadow-[0_12px_36px_rgba(8,51,68,0.12)] dark:shadow-none p-5 sm:p-6 space-y-4">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl overflow-hidden bg-[#061c4e] shadow-md shadow-cyan-500/20">
            <img
              src={APP_LOGO_SRC}
              alt="Fethiye Anonim Sohbet Logosu"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <h2 className="text-lg font-black tracking-tight text-[#0b2545] dark:text-slate-100">
            Kullanım Şartları ve Topluluk Kuralları
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {username ? (
              <>
                <span className="font-bold text-[#0b2545] dark:text-white">@{username}</span>{' '}
                hesabınızla sohbet ve mesajlaşma özelliklerine devam edebilmek için güncel{' '}
              </>
            ) : (
              'Sohbet ve mesajlaşma özelliklerine devam edebilmek için güncel '
            )}
            Kullanım Şartları ve Topluluk Kuralları&apos;nı okuyup kabul etmeniz gerekmektedir.
          </p>
          <span className="inline-block text-[10px] font-bold text-[#0b4f6c] dark:text-cyan-300">
            Güncel Sürüm: {CURRENT_TERMS_VERSION}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setReaderTarget('terms')}
            className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer group"
          >
            <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 truncate">
              Kullanım Şartları
            </span>
            <ChevronRight className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => setReaderTarget('community-rules')}
            className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer group"
          >
            <span className="text-xs font-extrabold text-[#0b2545] dark:text-slate-100 truncate">
              Topluluk Kuralları
            </span>
            <ChevronRight className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        <div className="p-3 rounded-2xl bg-cyan-50/70 dark:bg-teal-500/10 border border-cyan-200/70 dark:border-teal-500/30 text-[11px] text-teal-950 dark:text-teal-200 flex items-start gap-2 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0 mt-0.5" />
          <span>
            Uygulamada paylaştığınız mesajlardan, fotoğraflardan, ses kayıtlarından ve
            davranışlarınızdan bizzat sorumlusunuz.
          </span>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleConfirm} className="space-y-3">
          <TermsConsentCheckbox
            id="existing-user-terms-consent"
            checked={accepted}
            disabled={isSubmitting}
            onChange={(next) => {
              setAccepted(next);
              if (errorMsg) setErrorMsg(null);
            }}
            onOpenDocument={(target) => setReaderTarget(target)}
          />

          <button
            type="submit"
            disabled={!accepted || isSubmitting}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-600 to-blue-900 hover:brightness-105 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-teal-700/20 transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Kaydediliyor...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Kabul Et ve Devam Et</span>
              </>
            )}
          </button>
        </form>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void onLogout()}
          className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          <LogOut className="w-4 h-4" />
          <span>Çıkış Yap</span>
        </button>
      </div>

      <TermsReaderModal
        isOpen={readerTarget !== null}
        initialTarget={readerTarget || 'terms'}
        onClose={() => setReaderTarget(null)}
      />
    </div>
  );
};
