import { GitCompare, History, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { OfflineProductCache, type CachedProductEntry } from '../lib/offline-cache.js';

export function HistoryPage() {
  const [entries, setEntries] = useState<CachedProductEntry[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setEntries(new OfflineProductCache().list());
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) => {
      const hay =
        `${item.data.product.name ?? ''} ${item.data.product.brand ?? ''} ${item.barcode}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query]);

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

      {entries.length > 0 && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by product, brand, or barcode..."
            aria-label="Filter cached scan history"
            className="min-h-11 w-full rounded-2xl border border-slate-200 bg-white pr-3 pl-10 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>
      )}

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
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-600">
          No cached scans match “{query}”.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((entry) => (
            <li
              key={entry.barcode}
              className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <Link to={`/product/${entry.barcode}`} className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-900">
                  {entry.data.product.name ?? `Barcode ${entry.barcode}`}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {entry.data.product.brand ?? 'Unknown brand'} · {entry.barcode} · Cached{' '}
                  {new Date(entry.cachedAt).toLocaleDateString()}
                </p>
              </Link>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-xl bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-900">
                  {entry.data.score.stars.adjusted}★ ({entry.data.score.nutriScore.grade})
                </span>
                <Link
                  to={`/compare?left=${encodeURIComponent(entry.barcode)}`}
                  aria-label={`Compare ${entry.data.product.name ?? entry.barcode}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-teal-800 hover:bg-teal-50"
                >
                  <GitCompare className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
