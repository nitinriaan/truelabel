import { Cloud, GitCompare, HardDrive, History, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { clearCloudHistory, fetchCloudHistory } from '../lib/account-sync.js';
import {
  getCurrentAuthSession,
  subscribeToAuthChanges,
  type AuthSessionUser,
} from '../lib/auth-client.js';
import { OfflineProductCache } from '../lib/offline-cache.js';

interface DisplayHistoryItem {
  key: string;
  barcode: string | null;
  productName: string | null;
  brand: string | null;
  stars: number | null;
  grade: string | null;
  timestamp: string;
  source: 'cloud' | 'device' | 'both';
}

export function HistoryPage() {
  const { t } = useTranslation();
  const [session, setSession] = useState<AuthSessionUser | null>(null);
  const [items, setItems] = useState<DisplayHistoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;

    const loadHistory = async (user: AuthSessionUser | null) => {
      const localEntries = new OfflineProductCache().list();
      const map = new Map<string, DisplayHistoryItem>();

      for (const entry of localEntries) {
        map.set(entry.barcode, {
          key: entry.barcode,
          barcode: entry.barcode,
          productName: entry.data.product.name ?? null,
          brand: entry.data.product.brand ?? null,
          stars: entry.data.score.stars.adjusted,
          grade: entry.data.score.nutriScore.grade,
          timestamp: entry.cachedAt,
          source: 'device',
        });
      }

      if (user?.accessToken) {
        setSyncing(true);
        const cloudEntries = await fetchCloudHistory(user.accessToken);
        if (!active) return;
        setSyncing(false);

        if (cloudEntries) {
          for (const row of cloudEntries) {
            const key = row.barcode ?? row.id;
            const existing = map.get(key);
            if (existing) {
              existing.source = 'both';
              if (new Date(row.scannedAt).getTime() > new Date(existing.timestamp).getTime()) {
                existing.timestamp = row.scannedAt;
              }
            } else {
              map.set(key, {
                key,
                barcode: row.barcode,
                productName: row.productName,
                brand: row.brand,
                stars: row.stars,
                grade: row.grade,
                timestamp: row.scannedAt,
                source: 'cloud',
              });
            }
          }
        }
      }

      if (!active) return;
      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
      setItems(merged);
    };

    void getCurrentAuthSession().then((user) => {
      if (!active) return;
      setSession(user);
      void loadHistory(user);
    });

    const unsub = subscribeToAuthChanges((user) => {
      if (!active) return;
      setSession(user);
      void loadHistory(user);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay =
        `${item.productName ?? ''} ${item.brand ?? ''} ${item.barcode ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, query]);

  const handleClear = async () => {
    new OfflineProductCache().clear();
    if (session?.accessToken) {
      await clearCloudHistory(session.accessToken);
    }
    setItems([]);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <History className="h-6 w-6 text-teal-700" aria-hidden="true" />
            {t('history.title')}
          </h1>
          <p className="text-sm text-slate-600">
            {session
              ? t('history.subtitleSynced', { email: session.email ?? 'signed in' })
              : t('history.subtitleLocal')}
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => void handleClear()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {session ? t('history.clearHistory') : t('history.clearCache')}
          </button>
        )}
      </div>

      {syncing && (
        <p className="text-xs font-medium text-teal-800" role="status">
          {t('history.syncing')}
        </p>
      )}

      {items.length > 0 && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('history.filterPlaceholder')}
            aria-label={t('history.filterPlaceholder')}
            className="min-h-11 w-full rounded-2xl border border-slate-200 bg-white pr-3 pl-10 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          <p>{t('history.empty')}</p>
          <Link
            to="/"
            className="mt-3 inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 font-semibold text-white"
          >
            {t('history.scanFirst')}
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-600">
          {t('history.noMatch', { query })}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((entry) => {
            const productUrl = entry.barcode ? `/product/${entry.barcode}` : '/scan-label';
            return (
              <li
                key={entry.key}
                className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
              >
                <Link to={productUrl} className="min-w-0 flex-1">
                  <p className="truncate font-bold text-slate-900">
                    {entry.productName ??
                      (entry.barcode
                        ? t('scan.barcodeFallbackName', { barcode: entry.barcode })
                        : 'Scanned label')}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 truncate text-xs text-slate-500">
                    <span>{entry.brand ?? t('common.unknownBrand')}</span>
                    {entry.barcode && <span>· {entry.barcode}</span>}
                    <span>· {new Date(entry.timestamp).toLocaleDateString()}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      {entry.source === 'device' ? (
                        <>
                          <HardDrive className="h-3 w-3" aria-hidden="true" />
                          {t('history.badgeDevice')}
                        </>
                      ) : (
                        <>
                          <Cloud className="h-3 w-3 text-teal-700" aria-hidden="true" />
                          {entry.source === 'both'
                            ? t('history.badgeSynced')
                            : t('history.badgeCloud')}
                        </>
                      )}
                    </span>
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  {entry.stars !== null && entry.grade && (
                    <span className="rounded-xl bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-900">
                      {entry.stars}★ ({entry.grade})
                    </span>
                  )}
                  {entry.barcode && (
                    <Link
                      to={`/compare?left=${encodeURIComponent(entry.barcode)}`}
                      aria-label={`Compare ${entry.productName ?? entry.barcode}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-teal-800 hover:bg-teal-50"
                    >
                      <GitCompare className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
