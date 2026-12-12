import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { App } from './App.js';
import { appI18n, initInitialAppLocale } from './lib/i18n.js';
import { initMonitoring } from './lib/monitoring.js';
import { prefetchProduct } from './lib/offline-cache.js';
import './styles/index.css';

initMonitoring();

// When landing directly on a product URL, fetch both its chunk and API payload in parallel.
if (typeof window !== 'undefined' && window.location.pathname.startsWith('/product/')) {
  const rawBarcode = decodeURIComponent(
    window.location.pathname.slice('/product/'.length).split('/')[0] ?? '',
  );
  if (rawBarcode) {
    prefetchProduct(rawBarcode);
  }
  void import('./pages/ProductPage.js');
}

// Register Workbox Service Worker once initial window load finishes so offline navigation is ready cleanly.
if (import.meta.env.PROD && typeof window !== 'undefined') {
  const registerPwa = () => {
    void import('virtual:pwa-register').then(({ registerSW }) => {
      registerSW({ immediate: true });
    });
  };
  if (document.readyState === 'complete') {
    registerPwa();
  } else {
    window.addEventListener('load', registerPwa, { once: true });
  }
}

async function bootstrap(): Promise<void> {
  await initInitialAppLocale();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nextProvider i18n={appI18n}>
        <App />
      </I18nextProvider>
    </StrictMode>,
  );
}

void bootstrap();
