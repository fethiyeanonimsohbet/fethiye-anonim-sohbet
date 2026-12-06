import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

interface LocalNotificationsPlugin {
  ensureChannel(): Promise<void>;
  checkPermission(): Promise<{ granted: boolean }>;
  requestPermission(): Promise<{ granted: boolean }>;
  showMessageNotification(options: {
    chatId: string;
    title: string;
    body: string;
  }): Promise<{ shown: boolean }>;
  cancelChatNotification(options: { chatId: string }): Promise<void>;
  consumePendingChatOpen(): Promise<{ chatId: string | null }>;
  addListener(
    eventName: 'notificationTapped',
    listenerFunc: (data: { chatId?: string }) => void
  ): Promise<PluginListenerHandle>;
}

const LocalNotificationsNative =
  registerPlugin<LocalNotificationsPlugin>('LocalNotifications');

const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export const ensureNotificationChannel = async (): Promise<void> => {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotificationsNative.ensureChannel();
  } catch (err) {
    console.warn('Android bildirim kanalı oluşturulamadı:', err);
  }
};

export const requestNotificationPermissionOnce = async (
  uid: string
): Promise<boolean> => {
  if (!isNativeAndroid() || !uid) return false;

  try {
    await LocalNotificationsNative.ensureChannel();
    const current = await LocalNotificationsNative.checkPermission();
    if (current.granted) {
      return true;
    }

    const storageKey = `fethiye_notif_perm_requested_${uid}`;
    let alreadyRequested = false;
    try {
      alreadyRequested = localStorage.getItem(storageKey) === '1';
    } catch {
      alreadyRequested = false;
    }

    if (alreadyRequested) {
      return false;
    }

    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage quota errors
    }

    const res = await LocalNotificationsNative.requestPermission();
    return Boolean(res?.granted);
  } catch (err) {
    console.warn('Bildirim izni istenemedi:', err);
    return false;
  }
};

export const showIncomingMessageNotification = async (options: {
  chatId: string;
  senderUsername?: string;
  body: string;
}): Promise<boolean> => {
  if (!isNativeAndroid() || !options.chatId) return false;

  const cleanUsername = (options.senderUsername || '')
    .replace(/^@+/, '')
    .trim();
  const title =
    cleanUsername && !cleanUsername.includes('@')
      ? `@${cleanUsername}`
      : 'Anonim Mesaj';

  try {
    const res = await LocalNotificationsNative.showMessageNotification({
      chatId: options.chatId,
      title,
      body: options.body || 'Yeni bir mesajınız var',
    });
    return Boolean(res?.shown);
  } catch (err) {
    console.warn('Yerel mesaj bildirimi gösterilemedi:', err);
    return false;
  }
};

export const cancelChatNotification = async (chatId: string): Promise<void> => {
  if (!isNativeAndroid() || !chatId) return;
  try {
    await LocalNotificationsNative.cancelChatNotification({ chatId });
  } catch {
    // sessizce geç
  }
};

export const consumePendingNotificationChatId = async (): Promise<string | null> => {
  if (!isNativeAndroid()) return null;
  try {
    const res = await LocalNotificationsNative.consumePendingChatOpen();
    return res?.chatId ? res.chatId : null;
  } catch {
    return null;
  }
};

export const addNotificationTapListener = (
  onTap: (chatId: string) => void
): (() => void) => {
  if (!isNativeAndroid()) {
    return () => {};
  }

  let isDisposed = false;
  let listenerHandle: PluginListenerHandle | null = null;

  LocalNotificationsNative.addListener('notificationTapped', (data) => {
    if (!isDisposed && data?.chatId) {
      onTap(data.chatId);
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
      console.warn('Bildirim tıklama dinleyicisi bağlanamadı:', err);
    });

  return () => {
    isDisposed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
      listenerHandle = null;
    }
  };
};

export const formatSafeNotificationPreview = (params: {
  type?: string;
  photoMode?: string;
  content?: string;
}): string => {
  const rawType = (params.type || '').toLowerCase();
  const rawContent = params.content || '';

  if (rawType === 'photo') {
    if (params.photoMode === 'once') {
      return '🔒 Tek seferlik fotoğraf';
    }
    return '📷 Fotoğraf';
  }

  if (
    rawType === 'audio' ||
    rawType === 'voice' ||
    rawContent.startsWith('data:audio/')
  ) {
    return '🎤 Sesli mesaj';
  }

  const trimmed = rawContent.trim();
  if (!trimmed || trimmed.startsWith('data:')) {
    return 'Yeni bir mesajınız var';
  }

  return trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed;
};
