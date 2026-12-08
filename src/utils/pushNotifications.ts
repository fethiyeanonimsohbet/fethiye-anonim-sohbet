import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ensureNotificationChannel, requestNotificationPermissionOnce } from './localNotifications';

const ACTIVE_FCM_TOKEN_STORAGE_KEY = 'fethiye_active_fcm_token_record_v1';

interface StoredFcmTokenRecord {
  uid: string;
  tokenId: string;
}

let activeRegisteredUid: string | null = null;
let activeRegisteredTokenId: string | null = null;

const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

const readStoredTokenRecord = (): StoredFcmTokenRecord | null => {
  try {
    const raw = localStorage.getItem(ACTIVE_FCM_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredFcmTokenRecord>;
    if (
      typeof parsed?.uid === 'string' &&
      parsed.uid.trim().length > 0 &&
      typeof parsed?.tokenId === 'string' &&
      parsed.tokenId.trim().length > 0
    ) {
      return {
        uid: parsed.uid.trim(),
        tokenId: parsed.tokenId.trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
};

const writeStoredTokenRecord = (record: StoredFcmTokenRecord | null): void => {
  try {
    if (!record) {
      localStorage.removeItem(ACTIVE_FCM_TOKEN_STORAGE_KEY);
      return;
    }
    localStorage.setItem(ACTIVE_FCM_TOKEN_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Depolama kota hatalarını yoksay
  }
};

const sha256Hex = async (input: string): Promise<string> => {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback deterministic ASCII-safe hash (only if WebCrypto subtle is unavailable)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
};

export const computeFcmTokenId = async (token: string): Promise<string> => {
  const hex = await sha256Hex(token.trim());
  return `and_${hex.slice(0, 40)}`;
};

export const isPushRegistrationActiveForUid = (uid?: string | null): boolean => {
  if (!isNativeAndroid() || !uid) return false;
  return activeRegisteredUid === uid && Boolean(activeRegisteredTokenId);
};

const saveFcmTokenForUser = async (uid: string, rawToken: string): Promise<void> => {
  const token = rawToken.trim();
  if (!token || token.length < 20 || token.length > 4096) {
    return;
  }
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return;
  }

  const tokenId = await computeFcmTokenId(token);
  const prevRecord = readStoredTokenRecord();

  // Aynı cihazda eski token döndüyse (token refresh) eski token belgesini temizle
  if (prevRecord && prevRecord.uid === uid && prevRecord.tokenId !== tokenId) {
    try {
      await deleteDoc(doc(db, 'user_private', uid, 'fcmTokens', prevRecord.tokenId));
    } catch {
      // Eski token zaten silinmiş olabilir
    }
  }

  const tokenRef = doc(db, 'user_private', uid, 'fcmTokens', tokenId);
  const nowIso = new Date().toISOString();

  try {
    const existingSnap = await getDoc(tokenRef);
    if (existingSnap.exists() && existingSnap.data()?.token === token) {
      await updateDoc(tokenRef, {
        platform: 'android',
        updatedAt: nowIso,
      });
    } else {
      await setDoc(tokenRef, {
        tokenId,
        userId: uid,
        token,
        platform: 'android',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    activeRegisteredUid = uid;
    activeRegisteredTokenId = tokenId;
    writeStoredTokenRecord({ uid, tokenId });
  } catch (err) {
    console.warn('FCM token Firestore kaydı güncellenemedi:', err);
  }
};

export const initPushNotificationsForUser = (params: {
  uid: string;
  onTapChat: (chatId: string) => void;
}): (() => void) => {
  if (!isNativeAndroid() || !params.uid) {
    return () => {};
  }

  const { uid, onTapChat } = params;
  let isDisposed = false;
  const handles: PluginListenerHandle[] = [];

  const registerHandle = (promise: Promise<PluginListenerHandle>) => {
    promise
      .then((handle) => {
        if (isDisposed) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      })
      .catch((err) => {
        console.warn('FCM dinleyicisi bağlanamadı:', err);
      });
  };

  registerHandle(
    PushNotifications.addListener('registration', (token) => {
      if (isDisposed || !token?.value) return;
      void saveFcmTokenForUser(uid, token.value);
    })
  );

  registerHandle(
    PushNotifications.addListener('registrationError', (err) => {
      if (isDisposed) return;
      console.warn('FCM kayıt hatası:', err?.error || err);
    })
  );

  registerHandle(
    PushNotifications.addListener('pushNotificationReceived', () => {
      // Ön planda bildirim gösterimi App.tsx içindeki anlık dinleyici tarafından
      // çift bildirim olmadan ve açık sohbet kontrolüyle yönetilir.
    })
  );

  registerHandle(
    PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      if (isDisposed) return;
      const rawData = action?.notification?.data as Record<string, unknown> | undefined;
      const chatId =
        typeof rawData?.chatId === 'string' ? rawData.chatId.trim() : '';
      if (chatId) {
        onTapChat(chatId);
      }
    })
  );

  void (async () => {
    try {
      await ensureNotificationChannel();
      const grantedViaLocal = await requestNotificationPermissionOnce(uid);
      if (isDisposed) return;

      let canRegister = grantedViaLocal;
      if (!canRegister) {
        try {
          const perm = await PushNotifications.checkPermissions();
          canRegister = perm.receive === 'granted';
        } catch {
          canRegister = false;
        }
      }

      if (!canRegister || isDisposed) {
        return;
      }

      await PushNotifications.register();
    } catch (err) {
      console.warn('FCM başlatma sırasında uyarı:', err);
    }
  })();

  return () => {
    isDisposed = true;
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        void handle.remove();
      }
    }
  };
};

export const clearDeliveredPushNotificationsForChat = async (
  chatId: string
): Promise<void> => {
  if (!isNativeAndroid() || !chatId) return;
  try {
    const delivered = await PushNotifications.getDeliveredNotifications();
    const matching = (delivered?.notifications || []).filter((notif) => {
      const data = notif.data as Record<string, unknown> | undefined;
      return notif.tag === chatId || data?.chatId === chatId;
    });
    if (matching.length > 0) {
      await PushNotifications.removeDeliveredNotifications({
        notifications: matching,
      });
    }
  } catch {
    // İlgili bildirim zaten kaldırılmış olabilir
  }
};

export const unregisterPushTokenOnLogout = async (uid?: string | null): Promise<void> => {
  const stored = readStoredTokenRecord();
  const targetUid = uid || activeRegisteredUid || stored?.uid || null;
  const targetTokenId =
    (activeRegisteredUid === targetUid ? activeRegisteredTokenId : null) ||
    (stored?.uid === targetUid ? stored.tokenId : null);

  if (targetUid && targetTokenId && auth.currentUser?.uid === targetUid) {
    try {
      await deleteDoc(doc(db, 'user_private', targetUid, 'fcmTokens', targetTokenId));
    } catch (err) {
      console.warn('Çıkış sırasında FCM token belgesi silinemedi:', err);
    }
  }

  activeRegisteredUid = null;
  activeRegisteredTokenId = null;
  writeStoredTokenRecord(null);

  if (isNativeAndroid()) {
    try {
      await PushNotifications.unregister();
    } catch {
      // Yerel FCM örneği henüz başlatılmamış olabilir
    }
  }
};

export const deleteAllUserFcmTokens = async (uid: string): Promise<void> => {
  if (!uid) return;

  try {
    const tokensSnap = await getDocs(
      query(
        collection(db, 'user_private', uid, 'fcmTokens'),
        where('userId', '==', uid)
      )
    );
    if (!tokensSnap.empty) {
      const docs = tokensSnap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  } catch (err) {
    console.warn('Hesap silme sırasında FCM tokenları temizlenemedi:', err);
  }

  const stored = readStoredTokenRecord();
  if (activeRegisteredUid === uid || stored?.uid === uid) {
    activeRegisteredUid = null;
    activeRegisteredTokenId = null;
    writeStoredTokenRecord(null);
    if (isNativeAndroid()) {
      try {
        await PushNotifications.unregister();
      } catch {
        // yoksay
      }
    }
  }
};
