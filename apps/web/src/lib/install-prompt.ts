export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export const INSTALL_DISMISSED_KEY = 'truelabel:install-dismissed:v1';

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches || Boolean(nav.standalone === true)
  );
}

export function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return isIos && isSafari;
}

export function wasInstallBannerDismissed(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null,
): boolean {
  try {
    return storage?.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markInstallBannerDismissed(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null,
): void {
  try {
    storage?.setItem(INSTALL_DISMISSED_KEY, '1');
  } catch {
    // Ignore private mode errors.
  }
}
