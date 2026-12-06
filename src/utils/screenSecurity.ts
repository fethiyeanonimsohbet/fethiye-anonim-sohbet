import { Capacitor, registerPlugin } from '@capacitor/core';

interface ScreenSecurityPlugin {
  setSecure(options: { enabled: boolean }): Promise<void>;
}

const ScreenSecurityNative = registerPlugin<ScreenSecurityPlugin>('ScreenSecurity');

const activeSecurityTokens = new Set<string>();
let currentAppliedState = false;

const syncNativeScreenSecurity = async () => {
  const shouldEnable = activeSecurityTokens.size > 0;
  if (shouldEnable === currentAppliedState) {
    return;
  }
  currentAppliedState = shouldEnable;

  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return;
  }

  try {
    await ScreenSecurityNative.setSecure({ enabled: shouldEnable });
  } catch (err) {
    console.warn('Android FLAG_SECURE durumu güncellenemedi:', err);
  }
};

export const acquireScreenSecurity = (token: string): void => {
  if (!token) return;
  activeSecurityTokens.add(token);
  void syncNativeScreenSecurity();
};

export const releaseScreenSecurity = (token: string): void => {
  if (!token) return;
  if (activeSecurityTokens.delete(token)) {
    void syncNativeScreenSecurity();
  }
};
