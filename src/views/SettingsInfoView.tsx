import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Info,
  LifeBuoy,
  Mail,
  Send,
} from 'lucide-react';
import {
  InfoTone,
  SETTINGS_INFO_SECTIONS,
  SUPPORT_EMAIL,
  SettingsInfoSectionId,
} from '../data/settingsInfoContent';

interface SettingsInfoViewProps {
  sectionId: SettingsInfoSectionId;
  onBack: () => void;
  onSelectSection: (nextSectionId: SettingsInfoSectionId) => void;
}

const SECTION_ICONS: Record<
  SettingsInfoSectionId,
  React.ComponentType<{ className?: string }>
> = {
  help: LifeBuoy,
  'privacy-policy': FileText,
  terms: BookOpen,
  'contact-us': Info,
};

const TONE_ICON_BOX: Record<InfoTone, string> = {
  teal: 'bg-cyan-50 text-teal-700 border-cyan-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
  navy: 'bg-sky-50 text-[#0b2545] border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/30',
  orange:
    'bg-orange-50 text-orange-600 border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
};

const TONE_HEADER_BAR: Record<InfoTone, string> = {
  teal: 'from-cyan-100/90 via-teal-50 to-sky-100/80 border-cyan-200/80 dark:from-teal-950/60 dark:via-slate-900 dark:to-cyan-950/50 dark:border-teal-800/60',
  navy: 'from-sky-100/90 via-slate-50 to-cyan-100/80 border-sky-200/80 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/50 dark:border-slate-700/70',
  orange:
    'from-orange-50/95 via-amber-50/80 to-cyan-50/80 border-orange-200/80 dark:from-slate-900 dark:via-slate-900 dark:to-orange-950/35 dark:border-orange-500/30',
};

const SHOW_INCOMPLETE_INFO_NOTICES = false;

export const SettingsInfoView: React.FC<SettingsInfoViewProps> = ({
  sectionId,
  onBack,
  onSelectSection,
}) => {
  const section = SETTINGS_INFO_SECTIONS[sectionId];
  const Icon = SECTION_ICONS[sectionId];
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const [copiedEmail, setCopiedEmail] = useState(false);

  // Bölüm değiştiğinde sayfa başına kaydır
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [sectionId]);

  // Escape tuşu ve Android/tarayıcı geri tuşu (popstate) desteği
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBackRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    window.history.pushState({ settingsInfoSection: true }, '');
    const handlePopState = () => {
      onBackRef.current();
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const handleCopyEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SUPPORT_EMAIL);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = SUPPORT_EMAIL;
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      // Pano erişimi kısıtlıysa sessizce yoksay; mailto bağlantısı alternatiftir
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent">
      {/* Üst Sabit Başlık Çubuğu */}
      <div className="px-3 pt-3 pb-1 flex-shrink-0">
        <div
          className={`bg-gradient-to-r ${TONE_HEADER_BAR[section.tone]} border rounded-[22px] px-3 py-2.5 shadow-xs flex items-center justify-between gap-2.5`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl bg-white/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-800 text-[#0b2545] dark:text-cyan-300 border border-cyan-200/80 dark:border-slate-700 flex items-center justify-center transition-colors cursor-pointer flex-shrink-0 shadow-2xs active:scale-95"
              title="Ayarlara Dön"
              aria-label="Ayarlara Dön"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <span className="block text-[11px] font-bold text-[#0b4f6c] dark:text-cyan-300 truncate">
                Ayarlar · {section.categoryLabel}
              </span>
              <h2 className="text-[15px] sm:text-base font-black tracking-tight text-[#0b2545] dark:text-slate-100 truncate">
                {section.title}
              </h2>
            </div>
          </div>

          <div
            className={`w-10 h-10 rounded-2xl border flex items-center justify-center flex-shrink-0 ${TONE_ICON_BOX[section.tone]}`}
            aria-hidden="true"
          >
            <Icon className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Kaydırılabilir İçerik Alanı */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-3 pt-2 pb-4 space-y-3"
      >
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-[26px] border border-white/90 dark:border-slate-800 shadow-[0_8px_28px_rgba(8,51,68,0.08)] dark:shadow-none p-4 sm:p-5 space-y-4">
          {/* Bize Ulaşın: Doğrudan E-posta Kartı */}
          {section.id === 'contact-us' && (
            <div className="rounded-2xl bg-gradient-to-br from-[#0b2545] via-[#0e3f6e] to-teal-700 p-4 text-white shadow-md space-y-3.5">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-orange-500 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold text-cyan-200">
                    Destek ve Başvuru Adresi
                  </span>
                  <p className="text-sm sm:text-base font-black text-white break-all select-all mt-0.5">
                    {SUPPORT_EMAIL}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    'Fethiye Anonim Sohbet - Destek / Bilgilendirme'
                  )}`}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs active:scale-98"
                >
                  <Send className="w-4 h-4 flex-shrink-0" />
                  <span>E-posta Uygulamasında Aç</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyEmail()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-98"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-4 h-4 text-cyan-200 flex-shrink-0" />
                      <span>Adres Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 flex-shrink-0" />
                      <span>E-postayı Kopyala</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Taslak / Hukuki Onay Bekleyen Belge Uyarısı (şimdilik arayüzde gizli) */}
          {SHOW_INCOMPLETE_INFO_NOTICES && section.draftNotice && (
            <div className="rounded-2xl bg-orange-50/90 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/30 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-orange-600 dark:text-orange-400 flex-shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-extrabold text-orange-900 dark:text-orange-200">
                  Taslak Bilgilendirme · Hukuki Onay Bekliyor
                </p>
                <p className="text-xs text-orange-900/90 dark:text-orange-200/90 leading-relaxed">
                  {section.draftNotice}
                </p>
              </div>
            </div>
          )}

          {/* Giriş Metni */}
          <p className="text-[13px] text-[#0b2545] dark:text-slate-200 leading-relaxed font-medium">
            {section.intro}
          </p>

          {/* Alt Bölümler */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {section.subsections
              .filter(
                (sub) =>
                  Boolean(sub.paragraphs?.length) ||
                  Boolean(sub.bullets?.length) ||
                  (SHOW_INCOMPLETE_INFO_NOTICES && Boolean(sub.pendingNote))
              )
              .map((sub) => (
                <section key={sub.title} className="py-4 first:pt-2 last:pb-1 space-y-2.5">
                  <h3 className="text-sm font-extrabold text-[#0b2545] dark:text-slate-100 leading-snug">
                    {sub.title}
                  </h3>

                  {sub.paragraphs?.map((paragraph, pIdx) => (
                    <p
                      key={pIdx}
                      className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {sub.bullets && sub.bullets.length > 0 && (
                    <ul className="space-y-1.5 pl-4 list-disc marker:text-teal-600 dark:marker:text-teal-400">
                      {sub.bullets.map((item, bIdx) => (
                        <li
                          key={bIdx}
                          className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}

                  {SHOW_INCOMPLETE_INFO_NOTICES && sub.pendingNote && (
                    <div className="mt-2 rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                        {sub.pendingNote}
                      </p>
                    </div>
                  )}
                </section>
              ))}
          </div>

          {/* İlgili Sayfalara Geçiş ve Alt Geri Dönüş */}
          {section.relatedSections && section.relatedSections.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <span className="block text-[11px] font-extrabold text-[#0b4f6c] dark:text-slate-400 uppercase tracking-wider">
                İLGİLİ BÖLÜMLER
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {section.relatedSections.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectSection(rel.id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800/80 hover:bg-cyan-50/80 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                  >
                    <span className="text-xs font-bold text-[#0b2545] dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 truncate">
                      {rel.label}
                    </span>
                    <ChevronRight className="w-4 h-4 text-teal-600 dark:text-teal-400 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={onBack}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#0b2545] via-[#0b4f6c] to-teal-700 hover:brightness-110 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Ayarlara Dön</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
