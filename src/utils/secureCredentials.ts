import { Capacitor, registerPlugin } from '@capacitor/core';

export interface StoredCredentialsResult {
  hasCredentials: boolean;
  email?: string;
  password?: string;
}

interface SecureCredentialsPlugin {
  saveCredentials(options: { email: string; password: string }): Promise<{ saved: boolean }>;
  getCredentials(): Promise<StoredCredentialsResult>;
  clearCredentials(): Promise<{ cleared: boolean }>;
}

const SecureCredentialsNative =
  registerPlugin<SecureCredentialsPlugin>('SecureCredentials');

export const isNativeAndroidCredentialsSupported = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

/**
 * Yalnızca Android yerel ortamında Android Keystore (AES/GCM) ile şifreleyerek saklar.
 * Web ortamında hiçbir tarayıcı depolamasına (localStorage, sessionStorage, IndexedDB)
 * şifre veya hassas kimlik bilgisi yazılmaz.
 */
export const saveSecureCredentials = async (
  email: string,
  password: string
): Promise<boolean> => {
  if (!isNativeAndroidCredentialsSupported()) {
    return false;
  }

  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) {
    return false;
  }

  try {
    const res = await SecureCredentialsNative.saveCredentials({
      email: trimmedEmail,
      password,
    });
    return Boolean(res?.saved);
  } catch (err) {
    console.warn('Güvenli kimlik bilgisi kaydedilemedi:', err);
    return false;
  }
};

export const loadSecureCredentials = async (): Promise<StoredCredentialsResult> => {
  if (!isNativeAndroidCredentialsSupported()) {
    return { hasCredentials: false };
  }

  try {
    const res = await SecureCredentialsNative.getCredentials();
    if (res?.hasCredentials && res.email && res.password) {
      return {
        hasCredentials: true,
        email: res.email,
        password: res.password,
      };
    }
    return { hasCredentials: false };
  } catch (err) {
    console.warn('Güvenli kimlik bilgisi okunamadı:', err);
    return { hasCredentials: false };
  }
};

export const clearSecureCredentials = async (): Promise<void> => {
  if (!isNativeAndroidCredentialsSupported()) {
    return;
  }

  try {
    await SecureCredentialsNative.clearCredentials();
  } catch (err) {
    console.warn('Güvenli kimlik bilgisi temizlenemedi:', err);
  }
};

/**
 * Kullanıcı şifresini değiştirdiğinde, yalnızca aynı e-posta için halihazırda
 * "Beni Hatırla" kaydı varsa yeni şifreyi Android Keystore içinde günceller.
 */
export const updateStoredPasswordIfRemembered = async (
  email: string,
  newPassword: string
): Promise<void> => {
  if (!isNativeAndroidCredentialsSupported()) {
    return;
  }

  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !newPassword) {
    return;
  }

  try {
    const stored = await loadSecureCredentials();
    if (
      stored.hasCredentials &&
      stored.email &&
      stored.email.trim().toLowerCase() === trimmedEmail
    ) {
      await saveSecureCredentials(stored.email.trim(), newPassword);
    }
  } catch (err) {
    console.warn('Güncellenen şifre güvenli depoda senkronize edilemedi:', err);
  }
};
