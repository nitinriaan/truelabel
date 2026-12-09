import { History, Info, ScanBarcode, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { AboutPage } from './pages/AboutPage.js';
import { HistoryPage } from './pages/HistoryPage.js';
import { ProductPage } from './pages/ProductPage.js';
import { ScanPage } from './pages/ScanPage.js';

export function App() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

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

            {!isOnline && (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Offline
              </span>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-5 pb-24">
          <Routes>
            <Route path="/" element={<ScanPage />} />
            <Route path="/product/:barcode" element={<ProductPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/about" element={<AboutPage />} />
          </Routes>
        </main>

        <nav
          aria-label="Primary navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur"
        >
          <div className="mx-auto grid h-16 max-w-2xl grid-cols-3">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`
              }
            >
              <ScanBarcode className="h-5 w-5" aria-hidden="true" />
              <span>Scan</span>
            </NavLink>
            <NavLink
              to="/history"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`
              }
            >
              <History className="h-5 w-5" aria-hidden="true" />
              <span>History</span>
            </NavLink>
            <NavLink
              to="/about"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`
              }
            >
              <Info className="h-5 w-5" aria-hidden="true" />
              <span>About</span>
            </NavLink>
          </div>
        </nav>
      </div>
    </BrowserRouter>
  );
}
