import { ArrowRight, Barcode, History, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarcodeScannerView } from '../components/BarcodeScannerView.js';
import { InstallBanner } from '../components/InstallBanner.js';
import {
  normalizeBarcode,
  readRecentScanSummaries,
  SAMPLE_INDIAN_BARCODES,
  type RecentScanSummary,
} from '../lib/barcode-utils.js';

export function ScanPage() {
  const navigate = useNavigate();
  const [manualInput, setManualInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [recentScans, setRecentScans] = useState<RecentScanSummary[]>([]);

  useEffect(() => {
    setRecentScans(readRecentScanSummaries(4));
  }, []);

  const handleDetected = useCallback(
    (barcode: string) => {
      void navigate(`/product/${encodeURIComponent(barcode)}`);
    },
    [navigate],
  );

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeBarcode(manualInput);
    if (!normalized) {
      setValidationError('Enter a valid 8 to 14 digit EAN or UPC barcode.');
      return;
    }
    setValidationError(null);
    void navigate(`/product/${encodeURIComponent(normalized)}`);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Scan a food pack</h1>
        <p className="text-sm text-slate-600">
          Point your camera at an EAN/UPC barcode or type the digits below for deterministic Health
          Stars, Nutri-Score, and additive checks.
        </p>
      </div>

      <BarcodeScannerView onBarcodeDetected={handleDetected} />

      <InstallBanner />

      <section
        aria-label="Manual barcode entry"
        className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <form onSubmit={handleManualSubmit} noValidate className="space-y-3">
          <label
            htmlFor="manual-barcode-input"
            className="flex items-center gap-2 text-sm font-semibold text-slate-900"
          >
            <Barcode className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Enter barcode number manually
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="manual-barcode-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="e.g. 8901491101837"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                if (validationError) setValidationError(null);
              }}
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? 'manual-barcode-error' : undefined}
              className="min-h-12 flex-1 rounded-2xl border border-slate-300 bg-slate-50 px-4 text-base font-medium tracking-wider text-slate-900 placeholder:tracking-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <span>Check Product</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex justify-end">
            <Link
              to="/scan-label"
              className="text-xs font-semibold text-teal-800 underline hover:text-teal-950"
            >
              Barcode missing or unreadable? Photograph nutrition label →
            </Link>
          </div>

          {validationError && (
            <p id="manual-barcode-error" role="alert" className="text-xs font-medium text-red-700">
              {validationError}
            </p>
          )}
        </form>

        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            Try Indian samples
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_INDIAN_BARCODES.map((sample) => (
              <button
                key={sample.barcode}
                type="button"
                onClick={() => void navigate(`/product/${sample.barcode}`)}
                className="inline-flex min-h-9 items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {recentScans.length > 0 && (
        <section
          aria-label="Recent offline cached scans"
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <History className="h-4 w-4 text-teal-700" aria-hidden="true" />
              Recent scans (available offline)
            </h2>
            <Link to="/history" className="text-xs font-semibold text-teal-700 hover:underline">
              View all
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {recentScans.map((item) => (
              <li key={item.barcode}>
                <Link
                  to={`/product/${item.barcode}`}
                  className="flex min-h-12 items-center justify-between gap-3 py-2.5 text-sm hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">
                      {item.name ?? `Barcode ${item.barcode}`}
                    </p>
                    <p className="truncate text-xs text-slate-600">
                      {item.brand ?? 'Unknown brand'} · {item.barcode}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                    {item.stars ?? '—'}★ · {item.grade ?? '—'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
