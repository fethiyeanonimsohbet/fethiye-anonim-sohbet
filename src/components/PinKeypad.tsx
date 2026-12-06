import React, { useEffect } from 'react';
import { Delete } from 'lucide-react';
import { APP_LOCK_PIN_LENGTH } from '../utils/appLock';

interface PinKeypadProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  leftAction?: React.ReactNode;
  variant?: 'modal' | 'screen';
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const PinKeypad: React.FC<PinKeypadProps> = ({
  value,
  onChange,
  disabled = false,
  hasError = false,
  leftAction,
  variant = 'screen',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (disabled) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        if (value.length < APP_LOCK_PIN_LENGTH) {
          e.preventDefault();
          onChange(`${value}${e.key}`);
        }
        return;
      }

      if (e.key === 'Backspace') {
        if (value.length > 0) {
          e.preventDefault();
          onChange(value.slice(0, -1));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [value, onChange, disabled]);

  const handleDigitPress = (digit: string) => {
    if (disabled || value.length >= APP_LOCK_PIN_LENGTH) return;
    onChange(`${value}${digit}`);
  };

  const handleBackspace = () => {
    if (disabled || value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  const isScreen = variant === 'screen';

  const digitBtnClass = isScreen
    ? 'h-14 w-full rounded-2xl bg-white/12 hover:bg-white/20 active:scale-95 disabled:opacity-35 disabled:pointer-events-none text-white text-xl font-bold tabular-nums border border-white/15 transition-all cursor-pointer flex items-center justify-center select-none'
    : 'h-13 w-full rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-40 disabled:pointer-events-none text-[#0b2545] dark:text-slate-100 text-lg font-bold tabular-nums border border-slate-200/70 dark:border-slate-700 transition-all cursor-pointer flex items-center justify-center select-none';

  return (
    <div className="w-full space-y-5">
      {/* 4 Haneli PIN Nokta Göstergesi */}
      <div
        className="flex items-center justify-center gap-4"
        aria-label={`Girilen PIN uzunluğu: ${value.length} / ${APP_LOCK_PIN_LENGTH}`}
      >
        {Array.from({ length: APP_LOCK_PIN_LENGTH }).map((_, idx) => {
          const isFilled = idx < value.length;
          return (
            <span
              key={idx}
              className={`w-4 h-4 rounded-full transition-all duration-150 ${
                hasError
                  ? isFilled
                    ? 'bg-rose-400 scale-110 ring-4 ring-rose-500/25'
                    : isScreen
                    ? 'bg-white/15 border border-rose-400/60'
                    : 'bg-slate-200 dark:bg-slate-700 border border-rose-400'
                  : isFilled
                  ? isScreen
                    ? 'bg-teal-300 scale-110 ring-4 ring-teal-400/25'
                    : 'bg-teal-600 dark:bg-teal-400 scale-110 ring-4 ring-teal-500/20'
                  : isScreen
                  ? 'bg-white/15 border border-white/30'
                  : 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600'
              }`}
            />
          );
        })}
      </div>

      {/* Sayısal Tuş Takımı */}
      <div className="grid grid-cols-3 gap-2.5 max-w-[270px] mx-auto">
        {KEYPAD_DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => handleDigitPress(digit)}
            className={digitBtnClass}
          >
            {digit}
          </button>
        ))}

        <div className="flex items-center justify-center">
          {leftAction || <span aria-hidden="true" className="h-13 w-full" />}
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handleDigitPress('0')}
          className={digitBtnClass}
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          aria-label="Son rakamı sil"
          title="Sil"
          className={
            isScreen
              ? 'h-14 w-full rounded-2xl bg-white/8 hover:bg-white/16 active:scale-95 disabled:opacity-30 disabled:pointer-events-none text-white/90 border border-white/10 transition-all cursor-pointer flex items-center justify-center select-none'
              : 'h-13 w-full rounded-2xl bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 disabled:opacity-35 disabled:pointer-events-none text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 transition-all cursor-pointer flex items-center justify-center select-none'
          }
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
