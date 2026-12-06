import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Clock, Lock, X } from 'lucide-react';
import { APP_LOCK_PIN_LENGTH } from '../utils/appLock';
import type { VerifyPinResult } from '../context/AppLockContext';
import { PinKeypad } from './PinKeypad';

interface PinSetupModalProps {
  isOpen: boolean;
  mode?: 'setup' | 'change' | 'reset';
  lockoutUntil?: number;
  onClose: () => void;
  onConfirmPin?: (pin: string) => Promise<void>;
  onVerifyCurrentPin?: (pin: string) => Promise<VerifyPinResult>;
  onChangePin?: (currentPin: string, newPin: string) => Promise<void>;
  onSuccess?: () => void;
}

const formatCooldown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const PinSetupModal: React.FC<PinSetupModalProps> = ({
  isOpen,
  mode = 'setup',
  lockoutUntil = 0,
  onClose,
  onConfirmPin,
  onVerifyCurrentPin,
  onChangePin,
  onSuccess,
}) => {
  const [step, setStep] = useState<'current' | 'create' | 'confirm'>(
    mode === 'change' ? 'current' : 'create'
  );
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [verifiedCurrentPin, setVerifiedCurrentPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [remainingCooldownSec, setRemainingCooldownSec] = useState<number>(() =>
    lockoutUntil > Date.now() ? Math.ceil((lockoutUntil - Date.now()) / 1000) : 0
  );

  useEffect(() => {
    if (isOpen) {
      setStep(mode === 'change' ? 'current' : 'create');
      setCurrentPinInput('');
      setVerifiedCurrentPin('');
      setFirstPin('');
      setConfirmPin('');
      setErrorMsg(null);
      setIsSaving(false);
    }
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen || step !== 'current') {
      setRemainingCooldownSec(0);
      return;
    }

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
  }, [isOpen, step, lockoutUntil]);

  if (!isOpen) return null;

  const isCurrentStepLockedOut = step === 'current' && remainingCooldownSec > 0;

  const handlePinInput = async (nextVal: string) => {
    if (isSaving || isCurrentStepLockedOut) return;
    setErrorMsg(null);

    if (step === 'current') {
      setCurrentPinInput(nextVal);
      if (nextVal.length !== APP_LOCK_PIN_LENGTH) return;

      if (!onVerifyCurrentPin) {
        setErrorMsg('Mevcut PIN doğrulama işlevi kullanılamıyor.');
        return;
      }

      setIsSaving(true);
      try {
        const result = await onVerifyCurrentPin(nextVal);
        if (result.success) {
          setVerifiedCurrentPin(nextVal);
          setCurrentPinInput('');
          setErrorMsg(null);
          setStep('create');
          return;
        }

        if (result.cooldownSeconds && result.cooldownSeconds > 0) {
          setErrorMsg(
            `Çok fazla hatalı deneme. Lütfen ${result.cooldownSeconds} saniye bekleyin.`
          );
        } else if (result.failedAttempts && result.failedAttempts < 4) {
          const leftBeforeWait = 4 - result.failedAttempts;
          setErrorMsg(
            `Mevcut PIN hatalı. Bekleme süresi başlamadan önce ${leftBeforeWait} deneme hakkınız kaldı.`
          );
        } else {
          setErrorMsg('Mevcut PIN hatalı. Lütfen tekrar deneyin.');
        }

        setTimeout(() => {
          setCurrentPinInput('');
        }, 220);
      } catch (err: unknown) {
        setErrorMsg((err as Error)?.message || 'Mevcut PIN doğrulanamadı.');
        setCurrentPinInput('');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (step === 'create') {
      setFirstPin(nextVal);
      if (nextVal.length === APP_LOCK_PIN_LENGTH) {
        if (mode === 'change' && nextVal === verifiedCurrentPin) {
          setErrorMsg('Yeni PIN mevcut PIN ile aynı olamaz.');
          setTimeout(() => {
            setFirstPin('');
          }, 220);
          return;
        }
        setTimeout(() => {
          setStep('confirm');
          setConfirmPin('');
        }, 120);
      }
      return;
    }

    setConfirmPin(nextVal);
    if (nextVal.length === APP_LOCK_PIN_LENGTH) {
      if (nextVal !== firstPin) {
        setErrorMsg("Girdiğiniz PIN'ler eşleşmiyor. Lütfen tekrar girin.");
        setTimeout(() => {
          setConfirmPin('');
        }, 260);
        return;
      }

      setIsSaving(true);
      try {
        if (mode === 'change') {
          if (!onChangePin) {
            throw new Error('PIN değiştirme işlevi kullanılamıyor.');
          }
          await onChangePin(verifiedCurrentPin, nextVal);
        } else {
          if (!onConfirmPin) {
            throw new Error('PIN kaydetme işlevi kullanılamıyor.');
          }
          await onConfirmPin(nextVal);
        }
        onSuccess?.();
        onClose();
      } catch (err: unknown) {
        setErrorMsg(
          (err as Error)?.message || 'PIN kaydedilirken bir hata oluştu. Lütfen tekrar deneyin.'
        );
        setConfirmPin('');
      } finally {
        setIsSaving(false);
      }
    }
  };

  const getTitle = () => {
    if (step === 'current') return "Mevcut PIN'i Girin";
    if (step === 'create') {
      return mode === 'setup' ? '4 Haneli PIN Belirle' : 'Yeni 4 Haneli PIN Belirle';
    }
    return mode === 'setup' ? "PIN'i Tekrar Girin" : "Yeni PIN'i Tekrar Girin";
  };

  const getSubtitle = () => {
    if (step === 'current') {
      return 'PIN değiştirmek için önce mevcut 4 haneli PIN kodunuzu girin.';
    }
    if (step === 'create') {
      return mode === 'setup'
        ? 'Uygulama kilidi için 4 rakamlı bir PIN oluşturun.'
        : 'Uygulama kilidiniz için yeni 4 rakamlı PIN belirleyin.';
    }
    return 'Doğrulamak için aynı 4 haneli PIN kodunu tekrar girin.';
  };

  const stepLabel =
    mode === 'change'
      ? `Adım ${step === 'current' ? '1 / 3' : step === 'create' ? '2 / 3' : '3 / 3'}`
      : `Adım ${step === 'create' ? '1 / 2' : '2 / 2'}`;

  const activeValue =
    step === 'current' ? currentPinInput : step === 'create' ? firstPin : confirmPin;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 dark:bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 max-w-sm w-full shadow-2xl border border-slate-100 dark:border-slate-800 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center flex-shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-[#0b2545] dark:text-slate-100 truncate">
                {getTitle()}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {getSubtitle()}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isCurrentStepLockedOut ? (
          <div className="p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center gap-2">
            <Clock className="w-4 h-4 flex-shrink-0" />
            <span className="tabular-nums">
              Çok fazla hatalı deneme. Tekrar denemek için{' '}
              <strong>{formatCooldown(remainingCooldownSec)}</strong> bekleyin.
            </span>
          </div>
        ) : errorMsg ? (
          <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <PinKeypad
          variant="modal"
          value={activeValue}
          onChange={(nextVal) => void handlePinInput(nextVal)}
          disabled={isSaving || isCurrentStepLockedOut}
          hasError={Boolean(errorMsg) || isCurrentStepLockedOut}
          leftAction={
            step === 'confirm' ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setStep('create');
                  setFirstPin('');
                  setConfirmPin('');
                  setErrorMsg(null);
                }}
                aria-label="Önceki adıma dön"
                title="Başa dön"
                className="h-13 w-full rounded-2xl bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : undefined
          }
        />

        <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 px-1">
          <span>{stepLabel}</span>
          <span>{isSaving ? 'İşlem yapılıyor...' : '4 rakam girin'}</span>
        </div>
      </div>
    </div>
  );
};
