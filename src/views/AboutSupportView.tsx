import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  FileText,
  Info,
  LifeBuoy,
} from 'lucide-react';
import {
  APP_INFO,
  InfoTone,
  SETTINGS_INFO_MENU_ORDER,
  SETTINGS_INFO_SECTIONS,
  SettingsInfoSectionId,
} from '../data/settingsInfoContent';
import { SettingsInfoView } from './SettingsInfoView';

interface AboutSupportViewProps {
  onBack: () => void;
}

const INFO_SECTION_ICONS: Record<
  SettingsInfoSectionId,
  React.ComponentType<{ className?: string }>
> = {
  help: LifeBuoy,
  'privacy-policy': FileText,
  terms: BookOpen,
  'contact-us': Info,
};

const INFO_TONE_CLASSES: Record<InfoTone, string> = {
  teal: 'bg-cyan-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300',
  navy: 'bg-sky-50 dark:bg-sky-500/15 text-[#0b2545] dark:text-sky-200',
  orange: 'bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-300',
};

export const AboutSupportView: React.FC<AboutSupportViewProps> = ({ onBack }) => {
  const [activeInfoSection, setActiveInfoSection] = useState<SettingsInfoSectionId | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const hasPushedHistoryRef = useRef(false);

  // Yalnızca ilk açılışta tarayıcı/Android geçmişine alt sayfa kaydı ekle
  useEffect(() => {
    if (!hasPushedHistoryRef.current) {
      window.history.pushState({ settingsAboutSupportHub: true }, '');
      hasPushedHistoryRef.current = true;
    }
  }, []);

  // Yalnızca liste görünümündeyken Escape ve geri tuşunu (popstate) dinle
  useEffect(() => {
    if (activeInfoSection) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBackRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const handlePopState = () => {
      onBackRef.current();
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [activeInfoSection]);

  if (activeInfoSection) {
    return (
      <SettingsInfoView
        sectionId={activeInfoSection}
        onBack={() => setActiveInfoSection(null)}
        onSelectSection={(nextId) => setActiveInfoSection(nextId)}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent">
      {/* Üst Sabit Başlık */}
      <div className="px-3 pt-3 pb-1 flex-shrink-0">
        <div className="bg-gradient-to-r from-cyan-100/90 via-teal-50 to-orange-50/80 dark:from-teal-950/60 dark:via-slate-900 dark:to-cyan-950/50 border border-cyan-200/80 dark:border-teal-800/60 rounded-[22px] px-3 py-2.5 shadow-xs flex items-center justify-between gap-2.5">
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
              <h2 className="text-[15px] sm:text-base font-black tracking-tight text-[#0b2545] dark:text-slate-100 truncate">
                Hakkında ve Destek
              </h2>
              <p className="text-[11px] font-medium text-[#0b4f6c] dark:text-cyan-300 truncate">
                Uygulama bilgileri, gizlilik ve yardım.
              </p>
            </div>
          </div>

          <div
            className="w-10 h-10 rounded-2xl bg-orange-50 dark:bg-orange-500/15 border border-orange-200/80 dark:border-orange-500/30 text-orange-600 dark:text-orange-300 flex items-center justify-center flex-shrink-0"
            aria-hidden="true"
          >
            <LifeBuoy className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 4 Bölümlük Kaydırılabilir Liste */}
      <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4">
        <div className="bg-white/95 dark:bg-slate-900/95 rounded-[26px] border border-white/90 dark:border-slate-800 shadow-[0_8px_28px_rgba(8,51,68,0.08)] dark:shadow-none p-3.5 space-y-2">
          {SETTINGS_INFO_MENU_ORDER.map((sectionId) => {
            const item = SETTINGS_INFO_SECTIONS[sectionId];
            const ItemIcon = INFO_SECTION_ICONS[sectionId];

            return (
              <button
                key={sectionId}
                type="button"
                onClick={() => setActiveInfoSection(sectionId)}
                className="w-full min-h-[54px] text-left bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_10px_rgba(8,51,68,0.05)] hover:border-cyan-200 dark:hover:border-slate-700 transition-all cursor-pointer flex items-center justify-between gap-3 group active:scale-99"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform ${INFO_TONE_CLASSES[item.tone]}`}
                  >
                    <ItemIcon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-extrabold text-[#0b2545] dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors truncate">
                      {item.title}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.shortDescription}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {sectionId === 'contact-us' && (
                    <span className="text-[11px] font-bold text-[#0b4f6c] dark:text-cyan-300 tabular-nums">
                      v{APP_INFO.versionName}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 text-[#0b2545]/70 dark:text-slate-500 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
