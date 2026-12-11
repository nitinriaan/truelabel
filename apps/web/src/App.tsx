import {
  Calculator,
  GitCompare,
  HeartPulse,
  History,
  Info,
  Languages,
  ScanBarcode,
  WifiOff,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { LOCALE_METADATA, SUPPORTED_LOCALES, type SupportedLocale } from '@truelabel/i18n';
import { changeAppLocale } from './lib/i18n.js';
import { ScanPage } from './pages/ScanPage.js';

const ProductPage = lazy(() =>
  import('./pages/ProductPage.js').then((m) => ({ default: m.ProductPage })),
);
const ComparePage = lazy(() =>
  import('./pages/ComparePage.js').then((m) => ({ default: m.ComparePage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage.js').then((m) => ({ default: m.HistoryPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.js').then((m) => ({ default: m.ProfilePage })),
);
const HowWeScorePage = lazy(() =>
  import('./pages/HowWeScorePage.js').then((m) => ({ default: m.HowWeScorePage })),
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage.js').then((m) => ({ default: m.AboutPage })),
);
const LegalPage = lazy(() =>
  import('./pages/LegalPage.js').then((m) => ({ default: m.LegalPage })),
);
const ScanLabelPage = lazy(() =>
  import('./pages/ScanLabelPage.js').then((m) => ({ default: m.ScanLabelPage })),
);

function PageFallback() {
  return (
    <div aria-busy="true" className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5">
      <div className="h-6 w-1/2 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  );
}

export function App() {
  const { t, i18n } = useTranslation();
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const currentLocale: SupportedLocale = i18n.language.startsWith('hi') ? 'hi' : 'en';

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <BrowserRouter>
      <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
            <NavLink to="/" className="flex items-center gap-2 font-extrabold text-teal-800">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white">
                <ScanBarcode className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-lg tracking-tight">TrueLabel</span>
            </NavLink>

            <div className="flex items-center gap-1">
              {!isOnline && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('common.offlineBanner')}
                </span>
              )}
              <div
                role="group"
                aria-label={t('common.languageLabel')}
                className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5"
              >
                <Languages className="mx-1 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {SUPPORTED_LOCALES.map((loc) => {
                  const active = currentLocale === loc;
                  const meta = LOCALE_METADATA[loc];
                  return (
                    <button
                      key={loc}
                      type="button"
                      aria-label={meta.label}
                      aria-pressed={active}
                      onClick={() => void changeAppLocale(loc)}
                      className={`rounded-lg px-2 py-1 text-xs font-bold transition ${
                        active
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-700 hover:bg-white hover:text-slate-900'
                      }`}
                    >
                      {meta.nativeLabel}
                    </button>
                  );
                })}
              </div>
              <NavLink
                to="/how-we-score"
                aria-label={t('howWeScore.title')}
                className={({ isActive }) =>
                  `inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold ${
                    isActive
                      ? 'bg-teal-50 text-teal-900'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.method')}</span>
              </NavLink>
              <NavLink
                to="/about"
                aria-label={t('about.title')}
                className={({ isActive }) =>
                  `inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold ${
                    isActive
                      ? 'bg-teal-50 text-teal-900'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.sources')}</span>
              </NavLink>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-5 pb-24">
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<ScanPage />} />
              <Route path="/scan-label" element={<ScanLabelPage />} />
              <Route path="/product/:barcode" element={<ProductPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/how-we-score" element={<HowWeScorePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/legal" element={<LegalPage />} />
            </Routes>
          </Suspense>
        </main>

        <nav
          aria-label="Primary navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur"
        >
          <div className="mx-auto grid h-16 max-w-2xl grid-cols-4">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              <ScanBarcode className="h-5 w-5" aria-hidden="true" />
              <span>{t('nav.scan')}</span>
            </NavLink>
            <NavLink
              to="/compare"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              <GitCompare className="h-5 w-5" aria-hidden="true" />
              <span>{t('nav.compare')}</span>
            </NavLink>
            <NavLink
              to="/history"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              <History className="h-5 w-5" aria-hidden="true" />
              <span>{t('nav.history')}</span>
            </NavLink>
            <NavLink
              to="/profile"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-800' : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              <HeartPulse className="h-5 w-5" aria-hidden="true" />
              <span>{t('nav.profile')}</span>
            </NavLink>
          </div>
        </nav>
      </div>
    </BrowserRouter>
  );
}
