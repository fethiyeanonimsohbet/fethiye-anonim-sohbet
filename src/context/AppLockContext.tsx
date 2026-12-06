import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ActionCodeSettings,
  EmailAuthProvider,
  isSignInWithEmailLink,
  reauthenticateWithCredential,
  sendSignInLinkToEmail,
} from 'firebase/auth';
import { auth } from '../firebase';
import { useAuth } from './AuthContext';
import {
  addNativeAppBackgroundListener,
  clearPendingPinRecovery,
  createHashedAppLockRecord,
  extractVerifiedActionLinkInput,
  getCooldownSecondsForFailedAttempts,
  isEmailMatchingCurrentUser,
  isValidFourDigitPin,
  loadAppLockRecord,
  loadPendingPinRecovery,
  saveAppLockRecord,
  savePendingPinRecovery,
  StoredAppLockRecord,
  stripFirebaseActionParamsFromUrl,
  verifyPinAgainstRecord,
} from '../utils/appLock';

export interface VerifyPinResult {
  success: boolean;
  cooldownSeconds?: number;
  failedAttempts?: number;
}

export interface RequestPinResetResult {
  continueMode: 'auto-or-paste' | 'paste-link';
}

interface AppLockContextType {
  isAppLockLoaded: boolean;
  isAppLockEnabled: boolean;
  hasPinConfigured: boolean;
  isAppLocked: boolean;
  failedAttempts: number;
  lockoutUntil: number;
  hasPendingEmailRecovery: boolean;
  isPinRecoveryVerified: boolean;
  autoRecoveryError: string | null;
  clearAutoRecoveryError: () => void;
  setupAndEnablePin: (pin: string) => Promise<void>;
  setAppLockEnabled: (enabled: boolean) => Promise<'toggled' | 'needs_setup'>;
  verifyAndUnlock: (pin: string) => Promise<VerifyPinResult>;
  verifyCurrentPin: (pin: string) => Promise<VerifyPinResult>;
  changePin: (currentPin: string, newPin: string) => Promise<void>;
  requestPinResetEmail: (enteredEmail: string) => Promise<RequestPinResetResult>;
  verifyPinResetEmailLink: (rawLinkInput: string) => Promise<void>;
  completePinReset: (newPin: string) => Promise<void>;
  cancelPinReset: () => void;
}

const AppLockContext = createContext<AppLockContextType | undefined>(undefined);

export const AppLockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    profile,
    isLoading: isAuthLoading,
    needsProfileSetup,
    isDeletionPending,
    isAccountFrozen,
  } = useAuth();

  const uid = currentUser?.uid || null;
  const isAuthenticatedSessionReady = Boolean(
    currentUser &&
      currentUser.emailVerified &&
      !isAuthLoading &&
      !needsProfileSetup &&
      !isDeletionPending &&
      !profile?.isBanned &&
      !isAccountFrozen
  );

  const [isAppLockLoaded, setIsAppLockLoaded] = useState<boolean>(false);
  const [record, setRecord] = useState<StoredAppLockRecord | null>(null);
  const [isAppLocked, setIsAppLocked] = useState<boolean>(false);
  const [hasPendingEmailRecovery, setHasPendingEmailRecovery] = useState<boolean>(false);
  const [isPinRecoveryVerified, setIsPinRecoveryVerified] = useState<boolean>(false);
  const [autoRecoveryError, setAutoRecoveryError] = useState<string | null>(null);

  const recordRef = useRef<StoredAppLockRecord | null>(null);
  const isSessionReadyRef = useRef<boolean>(isAuthenticatedSessionReady);
  const isLoadedRef = useRef<boolean>(isAppLockLoaded);
  const verifiedRecoveryUidRef = useRef<string | null>(null);
  const isHandlingAutoLinkRef = useRef<boolean>(false);

  useEffect(() => {
    recordRef.current = record;
  }, [record]);

  useEffect(() => {
    isSessionReadyRef.current = isAuthenticatedSessionReady;
  }, [isAuthenticatedSessionReady]);

  useEffect(() => {
    isLoadedRef.current = isAppLockLoaded;
  }, [isAppLockLoaded]);

  useEffect(() => {
    let isCancelled = false;
    verifiedRecoveryUidRef.current = null;
    setIsPinRecoveryVerified(false);
    setAutoRecoveryError(null);

    if (!uid) {
      recordRef.current = null;
      setRecord(null);
      setIsAppLocked(false);
      setHasPendingEmailRecovery(false);
      setIsAppLockLoaded(true);
      return;
    }

    setIsAppLockLoaded(false);
    setHasPendingEmailRecovery(Boolean(loadPendingPinRecovery(uid)));
    loadAppLockRecord(uid)
      .then((loaded) => {
        if (isCancelled) return;
        recordRef.current = loaded;
        setRecord(loaded);
        setIsAppLocked(Boolean(loaded?.enabled));
        setIsAppLockLoaded(true);
      })
      .catch(() => {
        if (isCancelled) return;
        recordRef.current = null;
        setRecord(null);
        setIsAppLocked(false);
        setIsAppLockLoaded(true);
      });

    return () => {
      isCancelled = true;
    };
  }, [uid]);

  const lockAppIfEnabled = useCallback(() => {
    const activeRecord = recordRef.current;
    if (
      isLoadedRef.current &&
      isSessionReadyRef.current &&
      activeRecord?.enabled
    ) {
      verifiedRecoveryUidRef.current = null;
      setIsPinRecoveryVerified(false);
      setIsAppLocked(true);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticatedSessionReady || !isAppLockLoaded || !record?.enabled) {
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lockAppIfEnabled();
      }
    };

    const handlePageHide = () => {
      lockAppIfEnabled();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    const removeNativeListener = addNativeAppBackgroundListener(lockAppIfEnabled);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      removeNativeListener();
    };
  }, [isAuthenticatedSessionReady, isAppLockLoaded, record?.enabled, lockAppIfEnabled]);

  const setupAndEnablePin = useCallback(
    async (pin: string) => {
      if (!uid) {
        throw new Error('Oturum açık değil.');
      }
      const nextRecord = await createHashedAppLockRecord(pin, true);
      await saveAppLockRecord(uid, nextRecord);
      recordRef.current = nextRecord;
      setRecord(nextRecord);
      setIsAppLocked(false);
    },
    [uid]
  );

  const setAppLockEnabled = useCallback(
    async (enabled: boolean): Promise<'toggled' | 'needs_setup'> => {
      if (!uid) {
        throw new Error('Oturum açık değil.');
      }
      const currentRecord = recordRef.current;
      if (!currentRecord) {
        return enabled ? 'needs_setup' : 'toggled';
      }

      const nextRecord: StoredAppLockRecord = {
        ...currentRecord,
        enabled,
        updatedAt: new Date().toISOString(),
      };
      await saveAppLockRecord(uid, nextRecord);
      recordRef.current = nextRecord;
      setRecord(nextRecord);
      if (!enabled) {
        setIsAppLocked(false);
      }
      return 'toggled';
    },
    [uid]
  );

  const verifyPinWithCooldown = useCallback(
    async (pin: string, unlockOnSuccess: boolean): Promise<VerifyPinResult> => {
      const currentRecord = recordRef.current;
      if (!uid || !currentRecord) {
        if (unlockOnSuccess) setIsAppLocked(false);
        return { success: true };
      }

      if (unlockOnSuccess && !currentRecord.enabled) {
        setIsAppLocked(false);
        return { success: true };
      }

      const now = Date.now();
      if (currentRecord.lockoutUntil > now) {
        return {
          success: false,
          cooldownSeconds: Math.ceil((currentRecord.lockoutUntil - now) / 1000),
          failedAttempts: currentRecord.failedAttempts,
        };
      }

      const isMatch = await verifyPinAgainstRecord(pin, currentRecord);
      if (isMatch) {
        if (currentRecord.failedAttempts > 0 || currentRecord.lockoutUntil > 0) {
          const resetRecord: StoredAppLockRecord = {
            ...currentRecord,
            failedAttempts: 0,
            lockoutUntil: 0,
            updatedAt: new Date().toISOString(),
          };
          await saveAppLockRecord(uid, resetRecord);
          recordRef.current = resetRecord;
          setRecord(resetRecord);
        }
        if (unlockOnSuccess) {
          setIsAppLocked(false);
        }
        return { success: true };
      }

      const nextAttempts = currentRecord.failedAttempts + 1;
      const cooldownSeconds = getCooldownSecondsForFailedAttempts(nextAttempts);
      const nextLockoutUntil =
        cooldownSeconds > 0 ? Date.now() + cooldownSeconds * 1000 : 0;

      const updatedRecord: StoredAppLockRecord = {
        ...currentRecord,
        failedAttempts: nextAttempts,
        lockoutUntil: nextLockoutUntil,
        updatedAt: new Date().toISOString(),
      };
      await saveAppLockRecord(uid, updatedRecord);
      recordRef.current = updatedRecord;
      setRecord(updatedRecord);

      return {
        success: false,
        cooldownSeconds,
        failedAttempts: nextAttempts,
      };
    },
    [uid]
  );

  const verifyAndUnlock = useCallback(
    async (pin: string): Promise<VerifyPinResult> => verifyPinWithCooldown(pin, true),
    [verifyPinWithCooldown]
  );

  const verifyCurrentPin = useCallback(
    async (pin: string): Promise<VerifyPinResult> => verifyPinWithCooldown(pin, false),
    [verifyPinWithCooldown]
  );

  const changePin = useCallback(
    async (currentPin: string, newPin: string): Promise<void> => {
      if (!uid) {
        throw new Error('Oturum açık değil.');
      }
      const currentRecord = recordRef.current;
      if (!currentRecord) {
        throw new Error('Kayıtlı bir uygulama kilidi PIN kodu bulunamadı.');
      }
      if (!isValidFourDigitPin(newPin)) {
        throw new Error('Yeni PIN yalnızca 4 rakamdan oluşmalıdır.');
      }
      if (currentPin === newPin) {
        throw new Error('Yeni PIN mevcut PIN ile aynı olamaz.');
      }

      const now = Date.now();
      if (currentRecord.lockoutUntil > now) {
        const waitSec = Math.ceil((currentRecord.lockoutUntil - now) / 1000);
        throw new Error(`Çok fazla hatalı deneme. Lütfen ${waitSec} saniye bekleyin.`);
      }

      const isCurrentValid = await verifyPinAgainstRecord(currentPin, currentRecord);
      if (!isCurrentValid) {
        throw new Error('Mevcut PIN doğrulanamadı.');
      }

      const nextRecord = await createHashedAppLockRecord(newPin, currentRecord.enabled);
      await saveAppLockRecord(uid, nextRecord);
      recordRef.current = nextRecord;
      setRecord(nextRecord);
    },
    [uid]
  );

  const requestPinResetEmail = useCallback(
    async (enteredEmail: string): Promise<RequestPinResetResult> => {
      const activeUser = auth.currentUser;
      if (!uid || !activeUser || activeUser.uid !== uid || !activeUser.email) {
        throw new Error('Aktif Firebase oturumu bulunamadı.');
      }
      if (!activeUser.emailVerified) {
        throw new Error('PIN sıfırlamak için Firebase hesabınızın e-posta adresi doğrulanmış olmalıdır.');
      }

      const trimmedEmail = enteredEmail.trim();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        throw new Error('Lütfen geçerli bir e-posta adresi girin.');
      }

      if (!isEmailMatchingCurrentUser(trimmedEmail, activeUser.email)) {
        throw new Error('Girilen e-posta adresi mevcut oturumdaki Firebase hesabıyla eşleşmiyor.');
      }

      const authDomain = auth.app.options.authDomain;
      const isNative = Capacitor.isNativePlatform();
      const webOrigin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : '';
      const canTryWebOrigin = !isNative && Boolean(webOrigin) && webOrigin.startsWith('http');

      const buildSettings = (useAuthDomain: boolean): ActionCodeSettings => ({
        url:
          useAuthDomain || !canTryWebOrigin
            ? `https://${authDomain}/?appLockReset=1`
            : `${webOrigin}/?appLockReset=1`,
        handleCodeInApp: true,
      });

      const mapSendError = (err: unknown): Error => {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          return new Error(
            "Firebase Authentication üzerinde 'E-posta bağlantısı (şifresiz giriş)' yöntemi etkinleştirilmediği için doğrulama bağlantısı gönderilemiyor. Güvenlik gereği e-posta doğrulaması olmadan PIN sıfırlanamaz."
          );
        }
        if (code === 'auth/too-many-requests') {
          return new Error('Çok sık doğrulama bağlantısı istendi. Lütfen birkaç dakika bekleyip tekrar deneyin.');
        }
        if (code === 'auth/network-request-failed') {
          return new Error('Ağ bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol edin.');
        }
        return new Error('Doğrulama bağlantısı gönderilemedi. Lütfen tekrar deneyin.');
      };

      auth.languageCode = 'tr';
      let continueMode: 'auto-or-paste' | 'paste-link' = canTryWebOrigin
        ? 'auto-or-paste'
        : 'paste-link';

      try {
        await sendSignInLinkToEmail(auth, activeUser.email, buildSettings(false));
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/unauthorized-continue-uri' && canTryWebOrigin && authDomain) {
          try {
            continueMode = 'paste-link';
            await sendSignInLinkToEmail(auth, activeUser.email, buildSettings(true));
          } catch (fallbackErr) {
            throw mapSendError(fallbackErr);
          }
        } else {
          throw mapSendError(err);
        }
      }

      verifiedRecoveryUidRef.current = null;
      setIsPinRecoveryVerified(false);
      setAutoRecoveryError(null);
      savePendingPinRecovery(uid);
      setHasPendingEmailRecovery(true);

      return { continueMode };
    },
    [uid]
  );

  const verifyPinResetEmailLink = useCallback(
    async (rawLinkInput: string): Promise<void> => {
      const activeUser = auth.currentUser;
      if (!uid || !activeUser || activeUser.uid !== uid || !activeUser.email) {
        throw new Error('Aktif Firebase oturumu bulunamadı.');
      }
      if (!activeUser.emailVerified) {
        throw new Error('Hesabınızın e-posta adresi doğrulanmış olmalıdır.');
      }

      const cleanLink = extractVerifiedActionLinkInput(rawLinkInput);
      if (!cleanLink || !isSignInWithEmailLink(auth, cleanLink)) {
        throw new Error('Geçerli bir Firebase e-posta doğrulama bağlantısı girin.');
      }

      try {
        const credential = EmailAuthProvider.credentialWithLink(activeUser.email, cleanLink);
        const reauthResult = await reauthenticateWithCredential(activeUser, credential);
        if (!reauthResult?.user || reauthResult.user.uid !== uid) {
          throw new Error('Doğrulama bağlantısı mevcut oturumdaki kullanıcıya ait değil.');
        }
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/invalid-action-code') {
          throw new Error('Doğrulama bağlantısı geçersiz veya daha önce kullanılmış. Lütfen yeni bir bağlantı isteyin.');
        }
        if (code === 'auth/expired-action-code') {
          throw new Error('Doğrulama bağlantısının süresi dolmuş. Lütfen yeni bir bağlantı isteyin.');
        }
        if (code === 'auth/user-mismatch' || code === 'auth/invalid-email') {
          throw new Error('Bu doğrulama bağlantısı mevcut Firebase hesabınıza ait değil.');
        }
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          throw new Error("Firebase Authentication üzerinde 'E-posta bağlantısı' yöntemi etkinleştirilmemiş.");
        }
        if (code === 'auth/network-request-failed') {
          throw new Error('Ağ bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol edin.');
        }
        throw new Error((err as Error)?.message || 'E-posta bağlantısı doğrulanamadı.');
      }

      clearPendingPinRecovery(uid);
      setHasPendingEmailRecovery(false);
      setAutoRecoveryError(null);
      verifiedRecoveryUidRef.current = uid;
      setIsPinRecoveryVerified(true);
    },
    [uid]
  );

  // Web ortamında aynı origin'e dönen doğrulama bağlantısını otomatik yakala ve sunucuda doğrula
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !uid ||
      !isAuthenticatedSessionReady ||
      !isAppLockLoaded ||
      !record?.enabled ||
      !isAppLocked ||
      isPinRecoveryVerified ||
      isHandlingAutoLinkRef.current
    ) {
      return;
    }

    const currentHref = window.location.href;
    if (!isSignInWithEmailLink(auth, currentHref)) {
      return;
    }

    const pending = loadPendingPinRecovery(uid);
    if (!pending) {
      return;
    }

    isHandlingAutoLinkRef.current = true;
    void verifyPinResetEmailLink(currentHref)
      .catch((err: unknown) => {
        setAutoRecoveryError((err as Error)?.message || 'E-posta doğrulama bağlantısı doğrulanamadı.');
      })
      .finally(() => {
        isHandlingAutoLinkRef.current = false;
        try {
          const cleanedPath = stripFirebaseActionParamsFromUrl(window.location.href);
          window.history.replaceState({}, document.title, cleanedPath);
        } catch {
          // ignore history errors
        }
      });
  }, [
    uid,
    isAuthenticatedSessionReady,
    isAppLockLoaded,
    record?.enabled,
    isAppLocked,
    isPinRecoveryVerified,
    verifyPinResetEmailLink,
  ]);

  const completePinReset = useCallback(
    async (newPin: string): Promise<void> => {
      if (!uid || !isPinRecoveryVerified || verifiedRecoveryUidRef.current !== uid) {
        throw new Error('Yeni PIN oluşturmak için önce e-posta doğrulaması tamamlanmalıdır.');
      }
      if (!isValidFourDigitPin(newPin)) {
        throw new Error('PIN yalnızca 4 rakamdan oluşmalıdır.');
      }

      const nextRecord = await createHashedAppLockRecord(newPin, true);
      await saveAppLockRecord(uid, nextRecord);
      recordRef.current = nextRecord;
      setRecord(nextRecord);
      verifiedRecoveryUidRef.current = null;
      setIsPinRecoveryVerified(false);
      clearPendingPinRecovery(uid);
      setHasPendingEmailRecovery(false);
      setAutoRecoveryError(null);
      setIsAppLocked(false);
    },
    [uid, isPinRecoveryVerified]
  );

  const cancelPinReset = useCallback(() => {
    verifiedRecoveryUidRef.current = null;
    setIsPinRecoveryVerified(false);
    setAutoRecoveryError(null);
  }, []);

  const clearAutoRecoveryError = useCallback(() => {
    setAutoRecoveryError(null);
  }, []);

  return (
    <AppLockContext.Provider
      value={{
        isAppLockLoaded,
        isAppLockEnabled: Boolean(record?.enabled),
        hasPinConfigured: Boolean(record),
        isAppLocked: Boolean(isAuthenticatedSessionReady && isAppLockLoaded && record?.enabled && isAppLocked),
        failedAttempts: record?.failedAttempts ?? 0,
        lockoutUntil: record?.lockoutUntil ?? 0,
        hasPendingEmailRecovery,
        isPinRecoveryVerified,
        autoRecoveryError,
        clearAutoRecoveryError,
        setupAndEnablePin,
        setAppLockEnabled,
        verifyAndUnlock,
        verifyCurrentPin,
        changePin,
        requestPinResetEmail,
        verifyPinResetEmailLink,
        completePinReset,
        cancelPinReset,
      }}
    >
      {children}
    </AppLockContext.Provider>
  );
};

export const useAppLock = () => {
  const context = useContext(AppLockContext);
  if (!context) {
    throw new Error('useAppLock must be used within an AppLockProvider');
  }
  return context;
};
