import React, { useState } from 'react';
import { Smartphone, Monitor, ShieldCheck, Wifi, Battery, Signal } from 'lucide-react';

interface DeviceFrameProps {
  children: React.ReactNode;
}

export const DeviceFrame: React.FC<DeviceFrameProps> = ({ children }) => {
  const [deviceMode, setDeviceMode] = useState<'phone' | 'full'>('phone');

  // Simulated status bar time
  const [currentTime, setCurrentTime] = useState(() => {
    const d = new Date();
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  });

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-0 md:p-6 selection:bg-teal-500 selection:text-white">
      {/* Desktop mode switcher bar */}
      <div className="hidden md:flex items-center justify-between w-full max-w-md mb-3 px-3 py-1.5 bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-800 text-xs text-slate-300 shadow-md">
        <div className="flex items-center gap-1.5 font-medium text-teal-400">
          <ShieldCheck className="w-4 h-4" />
          <span>Fethiye Anonim Sohbet v1.0</span>
        </div>
        <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-xl border border-slate-700/60">
          <button
            onClick={() => setDeviceMode('phone')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all ${
              deviceMode === 'phone'
                ? 'bg-teal-600 text-white font-semibold shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Telefon Çerçevesi"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Mobil</span>
          </button>
          <button
            onClick={() => setDeviceMode('full')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all ${
              deviceMode === 'full'
                ? 'bg-teal-600 text-white font-semibold shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Geniş Ekran"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Tam Boyut</span>
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div
        className={`w-full transition-[max-width,border-radius,background-color] duration-300 overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 relative ${
          deviceMode === 'phone'
            ? 'md:max-w-[430px] md:h-[890px] md:rounded-[44px] md:border-[10px] md:border-slate-800 md:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] md:ring-1 md:ring-slate-700'
            : 'max-w-3xl min-h-screen md:min-h-[850px] md:rounded-3xl md:shadow-2xl md:border md:border-slate-800'
        } h-screen md:h-auto`}
      >
        {/* Simulated Mobile Status Bar (Visible on Desktop Phone Frame) */}
        <div className="hidden md:flex items-center justify-between px-7 pt-3.5 pb-1 text-slate-800 dark:text-slate-200 text-[13px] font-semibold select-none flex-shrink-0 z-20 bg-inherit">
          <span>{currentTime}</span>
          {/* Dynamic Island / Speaker Pill */}
          <div className="w-24 h-4 bg-slate-900 dark:bg-black rounded-full flex items-center justify-center border border-transparent dark:border-slate-800">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-800/80 mr-3" />
            <span className="w-2 h-2 rounded-full bg-slate-700" />
          </div>
          <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <Signal className="w-3.5 h-3.5" />
            <Wifi className="w-3.5 h-3.5" />
            <Battery className="w-4 h-4" />
          </div>
        </div>

        {/* Inner App Content */}
        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          {children}
        </div>

        {/* Mobile Home Indicator bar */}
        <div className="w-full flex justify-center py-2 bg-inherit z-20 flex-shrink-0">
          <div className="w-32 h-1 bg-slate-300 dark:bg-slate-700 rounded-full" />
        </div>
      </div>
    </div>
  );
};
