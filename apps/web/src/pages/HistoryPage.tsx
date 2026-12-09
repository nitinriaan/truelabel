import { History, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { OfflineProductCache, type CachedProductEntry } from '../lib/offline-cache.js';

export function HistoryPage() {
  const [entries, setEntries] = useState<CachedProductEntry[]>([]);

  useEffect(() => {
    setEntries(new OfflineProductCache().list());
  }, []);

  const handleClear = () => {
    new OfflineProductCache().clear();
    setEntries([]);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <History className="h-6 w-6 text-teal-700" aria-hidden="true" />
            Scan history
          </h1>
          <p className="text-sm text-slate-600">
            Products cached locally on your device work even without internet access.
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear cache
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          <p>No cached scans yet.</p>
          <Link
            to="/"
            className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 font-semibold text-white"
          >
            Scan your first product
          </Link>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {entries.map((entry) => (
            <li key={entry.barcode}>
              <Link
                to={`/product/${entry.barcode}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-teal-300"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">
                    {entry.data.product.name ?? `Barcode ${entry.barcode}`}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {entry.data.product.brand ?? 'Unknown brand'} · {entry.barcode} · Cached{' '}
                    {new Date(entry.cachedAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="shrink-0 rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900">
                  {entry.data.score.stars.adjusted}★ ({entry.data.score.nutriScore.grade})
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
