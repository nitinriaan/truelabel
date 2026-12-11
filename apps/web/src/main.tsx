import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.js';
import { appI18n } from './lib/i18n.js';
import './styles/index.css';

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nextProvider i18n={appI18n}>
      <App />
    </I18nextProvider>
  </StrictMode>,
);
