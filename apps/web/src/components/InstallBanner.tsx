import { Download, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  isIosSafari,
  isStandalonePwa,
  markInstallBannerDismissed,
  wasInstallBannerDismissed,
  type BeforeInstallPromptEvent,
} from '../lib/install-prompt.js';

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(
    () => isStandalonePwa() || wasInstallBannerDismissed(),
  );

  useEffect(() => {
    if (dismissed || isStandalonePwa()) return;

    if (isIosSafari()) {
      setShowIosHint(true);
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [dismissed]);

  if (dismissed || (!deferredPrompt && !showIosHint)) {
    return null;
  }

  const handleDismiss = () => {
    markInstallBannerDismissed();
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  };

  return (
    <aside
      aria-label="Install TrueLabel app"
      className="rounded-2xl border border-teal-200 bg-teal-50/90 px-4 py-3 text-sm text-teal-950 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {deferredPrompt ? (
            <Download className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          ) : (
            <Share className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          )}
          <div>
            <p className="font-semibold">Install TrueLabel for instant aisle scanning</p>
            {deferredPrompt ? (
              <p className="mt-0.5 text-xs text-teal-800">
                Add to your home screen for full-screen camera scanning and offline product cache.
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-teal-800">
                In Safari, tap the Share icon and choose{' '}
                <span className="font-medium">Add to Home Screen</span>.
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-teal-700 hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {deferredPrompt && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Install App
          </button>
        </div>
      )}
    </aside>
  );
}
