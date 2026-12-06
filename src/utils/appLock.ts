import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export const APP_LOCK_PIN_LENGTH = 4;
const PBKDF2_ITERATIONS = 100_000;
const WEB_STORAGE_KEY_PREFIX = 'fethiye_app_lock_v1_';
const RECOVERY_STORAGE_KEY_PREFIX = 'fethiye_app_lock_recovery_v1_';
export const PIN_RECOVERY_TTL_MS = 15 * 60 * 1000;

export interface StoredAppLockRecord {
  version: 1;
  enabled: boolean;
  salt: string;
  pinHash: string;
  iterations: number;
  failedAttempts: number;
  lockoutUntil: number;
  updatedAt: string;
}

interface AppLockPlugin {
  saveLockState(options: { uid: string; payloadJson: string }): Promise<{ saved: boolean }>;
  getLockState(options: { uid: string }): Promise<{ found: boolean; payloadJson?: string }>;
  clearLockState(options: { uid: string }): Promise<{ cleared: boolean }>;
  addListener(
    eventName: 'appBackgrounded',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const AppLockNative = registerPlugin<AppLockPlugin>('AppLock');

export const isNativeAndroidAppLockSupported = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export const isValidFourDigitPin = (pin: string): boolean => /^[0-9]{4}$/.test(pin);

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const base64ToBytes = (b64: string): Uint8Array => {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const generateRandomSaltBase64 = (): string => {
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Bu cihazda güvenli rastgele sayı üretimi desteklenmiyor.');
  }
  return bytesToBase64(bytes);
};

const constantTimeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

const derivePinHash = async (
  pin: string,
  saltBase64: string,
  iterations: number
): Promise<string> => {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('PIN yalnızca 4 rakamdan oluşmalıdır.');
  }
  const subtle = globalThis?.crypto?.subtle;
  if (!subtle) {
    throw new Error('Güvenli özetleme (Web Crypto API) bu ortamda kullanılamıyor.');
  }

  const encoder = new TextEncoder();
  const pinBytes = encoder.encode(pin);
  const saltBytes = base64ToBytes(saltBase64);
  const saltBuffer = new Uint8Array(saltBytes).buffer;

  const keyMaterial = await subtle.importKey(
    'raw',
    pinBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToBase64(new Uint8Array(derivedBits));
};

export const getCooldownSecondsForFailedAttempts = (failedAttempts: number): number => {
  if (failedAttempts <= 3) return 0;
  if (failedAttempts === 4) return 15;
  if (failedAttempts === 5) return 30;
  if (failedAttempts === 6) return 60;
  if (failedAttempts === 7) return 120;
  return 300;
};

const parseStoredRecord = (rawJson: string | null): StoredAppLockRecord | null => {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Partial<StoredAppLockRecord>;
    if (
      parsed.version !== 1 ||
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.salt !== 'string' ||
      !parsed.salt ||
      typeof parsed.pinHash !== 'string' ||
      !parsed.pinHash ||
      typeof parsed.iterations !== 'number' ||
      parsed.iterations < 1000
    ) {
      return null;
    }
    return {
      version: 1,
      enabled: parsed.enabled,
      salt: parsed.salt,
      pinHash: parsed.pinHash,
      iterations: parsed.iterations,
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
          ? Math.floor(parsed.failedAttempts)
          : 0,
      lockoutUntil:
        typeof parsed.lockoutUntil === 'number' && parsed.lockoutUntil >= 0
          ? parsed.lockoutUntil
          : 0,
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
};

export const loadAppLockRecord = async (
  uid: string
): Promise<StoredAppLockRecord | null> => {
  if (!uid) return null;

  if (isNativeAndroidAppLockSupported()) {
    try {
      const res = await AppLockNative.getLockState({ uid });
      if (res?.found && res.payloadJson) {
        return parseStoredRecord(res.payloadJson);
      }
      return null;
    } catch (err) {
      console.warn('Android güvenli uygulama kilidi okunamadı:', err);
      return null;
    }
  }

  try {
    const raw = localStorage.getItem(`${WEB_STORAGE_KEY_PREFIX}${uid}`);
    return parseStoredRecord(raw);
  } catch {
    return null;
  }
};

export const saveAppLockRecord = async (
  uid: string,
  record: StoredAppLockRecord
): Promise<void> => {
  if (!uid) {
    throw new Error('Kullanıcı kimliği olmadan uygulama kilidi kaydedilemez.');
  }

  const serialized = JSON.stringify(record);

  if (isNativeAndroidAppLockSupported()) {
    const res = await AppLockNative.saveLockState({
      uid,
      payloadJson: serialized,
    });
    if (!res?.saved) {
      throw new Error('Uygulama kilidi Android güvenli depoya kaydedilemedi.');
    }
    return;
  }

  try {
    localStorage.setItem(`${WEB_STORAGE_KEY_PREFIX}${uid}`, serialized);
  } catch {
    throw new Error('Uygulama kilidi yerel depolamaya kaydedilemedi.');
  }
};

export const createHashedAppLockRecord = async (
  pin: string,
  enabled = true
): Promise<StoredAppLockRecord> => {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('PIN 4 rakamdan oluşmalıdır.');
  }
  const salt = generateRandomSaltBase64();
  const pinHash = await derivePinHash(pin, salt, PBKDF2_ITERATIONS);
  return {
    version: 1,
    enabled,
    salt,
    pinHash,
    iterations: PBKDF2_ITERATIONS,
    failedAttempts: 0,
    lockoutUntil: 0,
    updatedAt: new Date().toISOString(),
  };
};

export const verifyPinAgainstRecord = async (
  pin: string,
  record: StoredAppLockRecord
): Promise<boolean> => {
  if (!isValidFourDigitPin(pin)) {
    return false;
  }
  const candidateHash = await derivePinHash(pin, record.salt, record.iterations);
  return constantTimeEqual(candidateHash, record.pinHash);
};

export const addNativeAppBackgroundListener = (
  onBackground: () => void
): (() => void) => {
  if (!isNativeAndroidAppLockSupported()) {
    return () => {};
  }

  let isDisposed = false;
  let listenerHandle: PluginListenerHandle | null = null;

  AppLockNative.addListener('appBackgrounded', () => {
    if (!isDisposed) {
      onBackground();
    }
  })
    .then((handle) => {
      if (isDisposed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch((err) => {
      console.warn('Android arka plan dinleyicisi bağlanamadı:', err);
    });

  return () => {
    isDisposed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
      listenerHandle = null;
    }
  };
};

export interface PendingPinRecoveryRecord {
  uid: string;
  requestedAt: number;
}

export const isEmailMatchingCurrentUser = (
  enteredEmail: string,
  sessionEmail?: string | null
): boolean => {
  const normalizedInput = enteredEmail.trim().toLowerCase();
  const normalizedSession = (sessionEmail || '').trim().toLowerCase();
  if (!normalizedInput || !normalizedSession) return false;
  return constantTimeEqual(normalizedInput, normalizedSession);
};

export const savePendingPinRecovery = (uid: string, nowMs = Date.now()): void => {
  if (!uid) return;
  try {
    const payload: PendingPinRecoveryRecord = {
      uid,
      requestedAt: nowMs,
    };
    localStorage.setItem(`${RECOVERY_STORAGE_KEY_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
};

export const loadPendingPinRecovery = (
  uid: string,
  nowMs = Date.now()
): PendingPinRecoveryRecord | null => {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${RECOVERY_STORAGE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPinRecoveryRecord>;
    if (
      parsed.uid !== uid ||
      typeof parsed.requestedAt !== 'number' ||
      !Number.isFinite(parsed.requestedAt)
    ) {
      return null;
    }
    if (nowMs - parsed.requestedAt > PIN_RECOVERY_TTL_MS || parsed.requestedAt > nowMs + 60_000) {
      localStorage.removeItem(`${RECOVERY_STORAGE_KEY_PREFIX}${uid}`);
      return null;
    }
    return { uid: parsed.uid, requestedAt: parsed.requestedAt };
  } catch {
    return null;
  }
};

export const clearPendingPinRecovery = (uid: string): void => {
  if (!uid) return;
  try {
    localStorage.removeItem(`${RECOVERY_STORAGE_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
};

export const extractVerifiedActionLinkInput = (rawInput: string): string => {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  return urlMatch ? urlMatch[0] : trimmed;
};

export const stripFirebaseActionParamsFromUrl = (currentHref: string): string => {
  try {
    const url = new URL(currentHref);
    ['apiKey', 'oobCode', 'mode', 'lang', 'continueUrl', 'appLockReset'].forEach((param) => {
      url.searchParams.delete(param);
    });
    const searchStr = url.searchParams.toString();
    return `${url.pathname}${searchStr ? `?${searchStr}` : ''}${url.hash}`;
  } catch {
    return '/';
  }
};

