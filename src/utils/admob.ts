import {
  AdMob,
  AdMobError,
  AdMobRewardItem,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';

export const ADMOB_BANNER_AD_ID = 'ca-app-pub-6360706609012141/7077071780';
export const ADMOB_REWARDED_AD_ID = 'ca-app-pub-6360706609012141/2911645817';
const DEFAULT_BANNER_HEIGHT = 60;
const REMOVE_BANNER_SETTLE_MS = 100;

export type BannerLifecycleStatus = 'idle' | 'loading' | 'loaded' | 'failed' | 'hidden';

export interface GlobalBannerStateOptions {
  eligible: boolean;
  visible: boolean;
}

let isInitialized = false;
let initPromise: Promise<boolean> | null = null;
let listenersRegistered = false;
let listenerHandles: PluginListenerHandle[] = [];
let layoutObserversRegistered = false;
let bottomNavResizeObserver: ResizeObserver | null = null;
let observedBottomNavEl: Element | null = null;
let layoutRafId: number | null = null;

let desiredEligible = false;
let desiredVisible = false;
let bannerStatus: BannerLifecycleStatus = 'idle';
let expectedBannerHeight = DEFAULT_BANNER_HEIGHT;
let currentBannerHeight = 0;
let lastAppliedMargin: number | null = null;
let bannerTaskQueue: Promise<void> = Promise.resolve();
let reconcileScheduled = false;

function getEffectiveBannerHeight(): number {
  return currentBannerHeight > 0 ? currentBannerHeight : expectedBannerHeight;
}

function syncBannerCssVariables() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const shouldReserveSpace =
    Capacitor.isNativePlatform() &&
    desiredEligible &&
    desiredVisible &&
    bannerStatus !== 'failed' &&
    bannerStatus !== 'hidden' &&
    bannerStatus !== 'idle';

  const reservedHeight = shouldReserveSpace ? Math.max(50, getEffectiveBannerHeight()) : 0;
  root.style.setProperty('--admob-banner-height', `${reservedHeight}px`);
}

function enqueueBannerTask(task: () => Promise<void>): Promise<void> {
  const next = bannerTaskQueue.then(task, task);
  bannerTaskQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function scheduleReconcile() {
  if (reconcileScheduled) return;
  reconcileScheduled = true;
  queueMicrotask(() => {
    reconcileScheduled = false;
    void enqueueBannerTask(reconcileGlobalBannerInternal);
  });
}

function readCssSafeAreaBottomDp(): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return 0;
  }
  try {
    const raw = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--safe-area-inset-bottom');
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function measureBottomNavMargin(): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return 72;
  }
  const navEl = document.querySelector('[data-bottom-nav="true"]');
  if (!navEl) {
    return 72;
  }
  const navRect = navEl.getBoundingClientRect();
  const distanceFromWebViewBottom = Math.max(0, Math.ceil(window.innerHeight - navRect.top));
  const cssSafeAreaBottom = readCssSafeAreaBottomDp();
  return Math.max(0, Math.round(distanceFromWebViewBottom - cssSafeAreaBottom));
}

function handleLayoutChange() {
  if (typeof window === 'undefined') return;
  if (layoutRafId !== null) return;
  layoutRafId = window.requestAnimationFrame(() => {
    layoutRafId = null;
    if (typeof document !== 'undefined' && bottomNavResizeObserver) {
      const currentNav = document.querySelector('[data-bottom-nav="true"]');
      if (currentNav && currentNav !== observedBottomNavEl) {
        if (observedBottomNavEl) {
          bottomNavResizeObserver.unobserve(observedBottomNavEl);
        }
        observedBottomNavEl = currentNav;
        bottomNavResizeObserver.observe(currentNav);
      }
    }
    if (desiredEligible && desiredVisible && bannerStatus === 'loaded') {
      scheduleReconcile();
    }
  });
}

function ensureLayoutObservers() {
  if (!Capacitor.isNativePlatform() || layoutObserversRegistered || typeof window === 'undefined') {
    return;
  }
  layoutObserversRegistered = true;

  window.addEventListener('resize', handleLayoutChange, { passive: true });
  window.visualViewport?.addEventListener('resize', handleLayoutChange, { passive: true });

  if (typeof ResizeObserver !== 'undefined') {
    bottomNavResizeObserver = new ResizeObserver(handleLayoutChange);
    const navEl = document.querySelector('[data-bottom-nav="true"]');
    if (navEl) {
      observedBottomNavEl = navEl;
      bottomNavResizeObserver.observe(navEl);
    }
  }
}

function teardownLayoutObservers() {
  if (!layoutObserversRegistered || typeof window === 'undefined') return;
  layoutObserversRegistered = false;

  if (layoutRafId !== null) {
    window.cancelAnimationFrame(layoutRafId);
    layoutRafId = null;
  }

  window.removeEventListener('resize', handleLayoutChange);
  window.visualViewport?.removeEventListener('resize', handleLayoutChange);

  if (bottomNavResizeObserver) {
    bottomNavResizeObserver.disconnect();
    bottomNavResizeObserver = null;
  }
  observedBottomNavEl = null;
}

async function ensureBannerListeners() {
  if (!Capacitor.isNativePlatform() || listenersRegistered) return;
  listenersRegistered = true;

  try {
    const loadedHandle = await AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
      if (bannerStatus === 'loading' || bannerStatus === 'idle') {
        bannerStatus = 'loaded';
        syncBannerCssVariables();
        scheduleReconcile();
      }
    });

    const sizeHandle = await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (size) => {
      const nextHeight = size?.height ?? 0;
      if (nextHeight > 0) {
        currentBannerHeight = nextHeight;
        expectedBannerHeight = nextHeight;
      } else {
        currentBannerHeight = 0;
      }
      syncBannerCssVariables();
    });

    const failedHandle = await AdMob.addListener(
      BannerAdPluginEvents.FailedToLoad,
      (error: AdMobError) => {
        console.error(
          `[AdMob Banner] FailedToLoad: code=${error?.code ?? 'unknown'}, message=${error?.message ?? 'unknown'}`
        );
        bannerStatus = 'failed';
        currentBannerHeight = 0;
        lastAppliedMargin = null;
        syncBannerCssVariables();
      }
    );

    listenerHandles = [loadedHandle, sizeHandle, failedHandle];
  } catch (err) {
    listenersRegistered = false;
    listenerHandles.forEach((h) => {
      void h.remove().catch(() => {});
    });
    listenerHandles = [];
    console.warn('[AdMob Banner] Listener registration warning:', err);
  }
}

async function ensureAdMobInitialized(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (isInitialized) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await AdMob.initialize({
        initializeForTesting: false,
      });
      isInitialized = true;

      await ensureBannerListeners();

      try {
        const adaptiveSize = await AdMob.getAdaptiveBannerSize();
        if (adaptiveSize?.height && adaptiveSize.height > 0) {
          expectedBannerHeight = adaptiveSize.height;
          syncBannerCssVariables();
        }
      } catch {
        // Keep fallback height if adaptive calculation is unavailable
      }

      return true;
    } catch (err) {
      console.error('[AdMob] SDK initialize failed:', err);
      return false;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

async function removeNativeBannerIfPresent() {
  if (!Capacitor.isNativePlatform()) return;
  if (bannerStatus === 'idle' && lastAppliedMargin === null) {
    syncBannerCssVariables();
    return;
  }

  try {
    await AdMob.removeBanner();
    // BannerExecutor.removeBanner() resolves before its runOnUiThread cleanup clears mAdView.
    // Wait briefly so any subsequent showBanner() never hits updateExistingAdView() on a removed view.
    await new Promise((resolve) => setTimeout(resolve, REMOVE_BANNER_SETTLE_MS));
  } catch {
    // Ignore removeBanner errors when no banner view is attached
  } finally {
    bannerStatus = 'idle';
    currentBannerHeight = 0;
    lastAppliedMargin = null;
    syncBannerCssVariables();
  }
}

async function reconcileGlobalBannerInternal(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    syncBannerCssVariables();
    return;
  }

  if (!desiredEligible) {
    teardownLayoutObservers();
    await removeNativeBannerIfPresent();
    return;
  }

  if (bannerStatus === 'failed') {
    syncBannerCssVariables();
    return;
  }

  if (!desiredVisible) {
    if (bannerStatus === 'loaded') {
      try {
        await AdMob.hideBanner();
        bannerStatus = 'hidden';
      } catch {
        // Ignore hideBanner race if not currently attached
      }
    }
    syncBannerCssVariables();
    return;
  }

  const ready = await ensureAdMobInitialized();
  if (!ready || !desiredEligible || !desiredVisible) {
    syncBannerCssVariables();
    return;
  }

  ensureLayoutObservers();

  if (bannerStatus === 'hidden') {
    try {
      await AdMob.resumeBanner();
      bannerStatus = 'loaded';
    } catch {
      bannerStatus = 'idle';
      lastAppliedMargin = null;
    }
  }

  // Never send a second showBanner() while the initial ad request is in-flight.
  if (bannerStatus === 'loading') {
    syncBannerCssVariables();
    return;
  }

  const targetMargin = measureBottomNavMargin();
  const alreadyAtTarget =
    bannerStatus === 'loaded' &&
    lastAppliedMargin !== null &&
    Math.abs(lastAppliedMargin - targetMargin) < 2;

  if (alreadyAtTarget) {
    syncBannerCssVariables();
    return;
  }

  const isFirstLoad = bannerStatus === 'idle';
  if (isFirstLoad) {
    bannerStatus = 'loading';
  }
  syncBannerCssVariables();

  try {
    lastAppliedMargin = targetMargin;
    await AdMob.showBanner({
      adId: ADMOB_BANNER_AD_ID,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: targetMargin,
      isTesting: false,
      npa: false,
    });
  } catch (err) {
    console.error('[AdMob Banner] showBanner error:', err);
    if (isFirstLoad) {
      bannerStatus = 'failed';
      lastAppliedMargin = null;
      syncBannerCssVariables();
    }
  }
}

export function syncGlobalBannerState(options: GlobalBannerStateOptions): Promise<void> {
  desiredEligible = options.eligible;
  desiredVisible = options.eligible && options.visible;
  syncBannerCssVariables();

  if (!Capacitor.isNativePlatform()) {
    return Promise.resolve();
  }

  return enqueueBannerTask(reconcileGlobalBannerInternal);
}

export type RewardedAdActionType = 'reveal_own_profile' | 'request_partner_profile';

export interface RewardedAdRunResult {
  earned: boolean;
  action: RewardedAdActionType;
  cancelled?: boolean;
  errorCode?: string;
  errorMessage?: string;
  reward?: AdMobRewardItem;
}

const REWARDED_OVERLAY_TIMEOUT_MS = 90_000;
let activeRewardedActionLock: RewardedAdActionType | null = null;
let isRewardedOverlayShowing = false;

function extractPluginErrorDetails(err: unknown, fallbackError?: AdMobError | null): {
  code: string;
  message: string;
} {
  const errObj = err as { code?: string | number; message?: string } | null | undefined;
  const rawCode =
    errObj?.code !== undefined && errObj?.code !== null && String(errObj.code).trim() !== ''
      ? String(errObj.code)
      : fallbackError?.code !== undefined && fallbackError?.code !== null
      ? String(fallbackError.code)
      : 'UNKNOWN';
  const rawMessage =
    (typeof errObj?.message === 'string' && errObj.message.trim()) ||
    (typeof fallbackError?.message === 'string' && fallbackError.message.trim()) ||
    '';
  return { code: rawCode, message: rawMessage };
}

function formatRewardedLoadErrorMessage(code: string, message: string): string {
  const normalized = message.toLowerCase();
  if (code === '3' || normalized.includes('no fill') || normalized.includes('no ad config')) {
    return 'Şu anda gösterilecek ödüllü reklam bulunamadı. Lütfen kısa bir süre sonra tekrar deneyin.';
  }
  if (code === '2' || normalized.includes('network')) {
    return 'İnternet bağlantısı nedeniyle ödüllü reklam yüklenemedi. Lütfen tekrar deneyin.';
  }
  return 'Ödüllü reklam yüklenemedi. Lütfen tekrar deneyin.';
}

function formatRewardedShowErrorMessage(code: string, message: string): string {
  const normalized = message.toLowerCase();
  if (
    code === 'REWARDED_AD_CANCELLED' ||
    normalized.includes('dismissed before earning') ||
    normalized.includes('cancelled')
  ) {
    return 'İşlemi tamamlamak için ödüllü videoyu sonuna kadar izlemeniz gerekir.';
  }
  if (code === 'REWARDED_AD_ALREADY_SHOWING' || normalized.includes('already showing')) {
    return 'Şu anda başka bir ödüllü reklam açık. Lütfen reklam kapandıktan sonra tekrar deneyin.';
  }
  return 'Ödüllü reklam gösterilemedi. Lütfen tekrar deneyin.';
}

async function removeListenerHandlesSafe(handles: PluginListenerHandle[]): Promise<void> {
  await Promise.all(
    handles.map((handle) => handle.remove().catch(() => undefined))
  );
}

/**
 * Prepares and shows the production AdMob Rewarded Video Ad for a single explicit user action.
 * Never grants rewards on web, never auto-retries across actions, and uses the showRewardVideoAd()
 * resolution from RewardedAdShowCallback.onUserEarnedReward as the single source of truth.
 */
export async function runRewardedVideoAdForAction(
  action: RewardedAdActionType
): Promise<RewardedAdRunResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      earned: false,
      action,
      errorCode: 'WEB_UNSUPPORTED',
      errorMessage: 'Ödüllü video reklam yalnızca Android cihazda izlenebilir.',
    };
  }

  if (activeRewardedActionLock !== null || isRewardedOverlayShowing) {
    return {
      earned: false,
      action,
      errorCode: 'REWARDED_AD_BUSY',
      errorMessage: 'Şu anda başka bir ödüllü reklam işlemi devam ediyor. Lütfen bekleyin.',
    };
  }

  activeRewardedActionLock = action;
  const sessionHandles: PluginListenerHandle[] = [];
  let lastLoadError: AdMobError | null = null;
  let lastShowError: AdMobError | null = null;
  let overlaySettled = false;
  let overlayTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let resolveOverlaySettled: (() => void) | null = null;

  const markOverlaySettled = () => {
    if (overlaySettled) return;
    overlaySettled = true;
    isRewardedOverlayShowing = false;
    if (overlayTimeoutId !== null) {
      clearTimeout(overlayTimeoutId);
      overlayTimeoutId = null;
    }
    resolveOverlaySettled?.();
  };

  try {
    const sdkReady = await ensureAdMobInitialized();
    if (!sdkReady) {
      return {
        earned: false,
        action,
        errorCode: 'ADMOB_INIT_FAILED',
        errorMessage: 'Reklam servisi başlatılamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.',
      };
    }

    const overlaySettledPromise = new Promise<void>((resolve) => {
      resolveOverlaySettled = resolve;
    });

    try {
      const failedLoadHandle = await AdMob.addListener(
        RewardAdPluginEvents.FailedToLoad,
        (error: AdMobError) => {
          lastLoadError = error;
          console.error(
            `[AdMob Rewarded][${action}] FailedToLoad: code=${error?.code ?? 'unknown'}, message=${error?.message ?? 'unknown'}`
          );
        }
      );
      sessionHandles.push(failedLoadHandle);

      const failedShowHandle = await AdMob.addListener(
        RewardAdPluginEvents.FailedToShow,
        (error: AdMobError) => {
          lastShowError = error;
          console.error(
            `[AdMob Rewarded][${action}] FailedToShow: code=${error?.code ?? 'unknown'}, message=${error?.message ?? 'unknown'}`
          );
          markOverlaySettled();
        }
      );
      sessionHandles.push(failedShowHandle);

      const dismissedHandle = await AdMob.addListener(
        RewardAdPluginEvents.Dismissed,
        () => {
          markOverlaySettled();
        }
      );
      sessionHandles.push(dismissedHandle);
    } catch (listenerErr) {
      console.warn(`[AdMob Rewarded][${action}] Listener registration warning:`, listenerErr);
    }

    let preparedAdUnitId = ADMOB_REWARDED_AD_ID;
    try {
      const loadInfo = await AdMob.prepareRewardVideoAd({
        adId: ADMOB_REWARDED_AD_ID,
        isTesting: false,
        npa: false,
      });
      if (loadInfo?.adUnitId) {
        preparedAdUnitId = loadInfo.adUnitId;
      }
    } catch (prepareErr) {
      const { code, message } = extractPluginErrorDetails(prepareErr, lastLoadError);
      console.error(`[AdMob Rewarded][${action}] prepareRewardVideoAd error: code=${code}, message=${message}`);
      await removeListenerHandlesSafe(sessionHandles);
      return {
        earned: false,
        action,
        errorCode: code,
        errorMessage: formatRewardedLoadErrorMessage(code, message),
      };
    }

    isRewardedOverlayShowing = true;
    overlayTimeoutId = setTimeout(markOverlaySettled, REWARDED_OVERLAY_TIMEOUT_MS);

    try {
      const reward = await AdMob.showRewardVideoAd({
        adId: preparedAdUnitId,
      });

      if (!reward || typeof reward !== 'object') {
        markOverlaySettled();
        await removeListenerHandlesSafe(sessionHandles);
        return {
          earned: false,
          action,
          errorCode: 'INVALID_REWARD_PAYLOAD',
          errorMessage: 'Ödül doğrulaması alınamadı. Lütfen tekrar deneyin.',
        };
      }

      // Clean up overlay lock & listeners once the full-screen ad closes (or timeout fallback)
      void overlaySettledPromise.finally(() => {
        void removeListenerHandlesSafe(sessionHandles);
      });

      return {
        earned: true,
        action,
        reward,
      };
    } catch (showErr) {
      const { code, message } = extractPluginErrorDetails(showErr, lastShowError);
      const isCancelled =
        code === 'REWARDED_AD_CANCELLED' ||
        message.toLowerCase().includes('dismissed before earning');

      if (!isCancelled) {
        console.error(`[AdMob Rewarded][${action}] showRewardVideoAd error: code=${code}, message=${message}`);
      }

      markOverlaySettled();
      await removeListenerHandlesSafe(sessionHandles);

      return {
        earned: false,
        action,
        cancelled: isCancelled,
        errorCode: code,
        errorMessage: formatRewardedShowErrorMessage(code, message),
      };
    }
  } finally {
    if (activeRewardedActionLock === action) {
      activeRewardedActionLock = null;
    }
  }
}
