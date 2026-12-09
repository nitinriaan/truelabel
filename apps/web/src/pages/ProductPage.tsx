import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  Database,
  ExternalLink,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DataQualityBadge,
  NutriGradeBadge,
  StarRatingDisplay,
  TrafficLightGrid,
} from '../components/ScoreBadges.js';
import { fetchProductWithOfflineFallback, type ProductFetchOutcome } from '../lib/offline-cache.js';

export function ProductPage() {
  const { barcode = '' } = useParams();
  const [outcome, setOutcome] = useState<ProductFetchOutcome | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setOutcome(null);
    void fetchProductWithOfflineFallback(barcode).then((result) => {
      if (active) setOutcome(result);
    });
    return () => {
      active = false;
    };
  }, [barcode, reloadKey]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Scan another
        </Link>
        <span className="font-mono text-xs text-slate-500">{barcode}</span>
      </div>

      {!outcome && (
        <div
          aria-busy="true"
          aria-label="Loading product nutrition report"
          className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="h-6 w-2/3 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-1/3 animate-pulse rounded-lg bg-slate-100" />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
      )}

      {outcome?.status === 'invalid_barcode' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-red-200 bg-red-50 p-5 text-red-950"
        >
          <p className="font-semibold">Invalid barcode format</p>
          <p className="text-sm">
            “{outcome.barcode}” is not an 8 to 14 digit EAN/UPC retail food barcode.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white"
          >
            Back to scanner
          </Link>
        </div>
      )}

      {outcome?.status === 'not_found' && (
        <div
          role="status"
          className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">Barcode {outcome.barcode} not found yet</h1>
              <p className="mt-1 text-sm text-amber-900">{outcome.message}</p>
            </div>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center rounded-xl bg-amber-800 px-4 text-sm font-semibold text-white"
          >
            Scan another product
          </Link>
        </div>
      )}

      {outcome?.status === 'offline_miss' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-slate-300 bg-slate-100 p-5 text-slate-900"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">You are offline</h1>
              <p className="mt-1 text-sm text-slate-700">
                Barcode {outcome.barcode} is not saved in your offline cache yet. Reconnect to fetch
                and score it.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white"
          >
            Retry Lookup
          </button>
        </div>
      )}

      {outcome?.status === 'error' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-red-200 bg-red-50 p-5 text-red-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">Could not load product</h1>
              <p className="mt-1 text-sm">{outcome.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex min-h-10 items-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white"
          >
            Try Again
          </button>
        </div>
      )}

      {outcome?.status === 'ok' && (
        <>
          {outcome.fromOfflineCache && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950"
            >
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Offline cached result (saved {new Date(outcome.cachedAt).toLocaleString()}).
              </span>
            </div>
          )}

          {/* Hero verdict */}
          <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
                  {outcome.data.product.brand ?? 'Packaged Food'}
                  {outcome.data.product.category ? ` · ${outcome.data.product.category}` : ''}
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">
                  {outcome.data.product.name ?? `Product ${outcome.data.product.barcode}`}
                </h1>
              </div>
              <DataQualityBadge quality={outcome.data.score.dataQuality} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
              <StarRatingDisplay value={outcome.data.score.stars.adjusted} />
              <NutriGradeBadge
                grade={outcome.data.score.nutriScore.grade}
                points={outcome.data.score.nutriScore.points}
              />
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                <p className="font-bold text-slate-900">
                  NOVA Group {outcome.data.score.nova.group}
                </p>
                <p className="text-slate-500 capitalize">
                  Source: {outcome.data.score.nova.source}
                </p>
              </div>
            </div>

            <TrafficLightGrid trafficLights={outcome.data.score.trafficLights} />
          </section>

          {/* Pros & Cons + Adjustments */}
          {(outcome.data.score.pros.length > 0 ||
            outcome.data.score.cons.length > 0 ||
            outcome.data.score.stars.adjustments.length > 0) && (
            <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-base font-bold text-slate-900">Why this score</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {outcome.data.score.pros.length > 0 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                      Positives
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-emerald-950">
                      {outcome.data.score.pros.map((pro) => (
                        <li key={pro} className="flex items-start gap-1.5">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span>{pro}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(outcome.data.score.cons.length > 0 ||
                  outcome.data.score.stars.adjustments.length > 0) && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900">
                      Watch-outs & deductions
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-amber-950">
                      {outcome.data.score.cons.map((con) => (
                        <li key={con}>• {con}</li>
                      ))}
                      {outcome.data.score.stars.adjustments.map((adj) => (
                        <li key={`${adj.label}-${adj.reason}`} className="text-xs">
                          • <span className="font-semibold">{adj.label}</span> ({adj.delta}★):{' '}
                          {adj.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Misleading claims */}
          {outcome.data.claims.flags.length > 0 && (
            <section className="space-y-3 rounded-3xl border border-red-200 bg-white p-5 shadow-xs">
              <h2 className="text-base font-bold text-red-950">Claim & marketing checks</h2>
              <div className="space-y-2.5">
                {outcome.data.claims.flags.map((flag) => (
                  <article
                    key={`${flag.ruleId}-${flag.matchedClaim}`}
                    className="rounded-2xl border border-red-200 bg-red-50/60 p-3.5 text-sm text-red-950"
                  >
                    <p className="font-bold">
                      “{flag.matchedClaim}” — {flag.ruleName}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed">{flag.message}</p>
                    <ul className="mt-2 list-disc pl-4 text-xs text-red-900">
                      {flag.evidence.map((ev) => (
                        <li key={ev}>{ev}</li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-[11px] font-medium text-red-800">{flag.regulation}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Ingredients & additives summary */}
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">
              Ingredients & additives ({outcome.data.ingredientSummary.totalIngredients})
            </h2>

            {outcome.data.product.ingredientsText ? (
              <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {outcome.data.product.ingredientsText}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Ingredient list missing in database for this barcode.
              </p>
            )}

            {outcome.data.ingredientSummary.matchedAdditives.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {outcome.data.ingredientSummary.matchedAdditives.map((add) => (
                  <span
                    key={add.ins}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                      add.concernLevel === 'high'
                        ? 'border-red-300 bg-red-50 text-red-900'
                        : add.concernLevel === 'moderate'
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-slate-200 bg-slate-100 text-slate-800'
                    }`}
                  >
                    INS {add.ins}: {add.name} ({add.concernLevel})
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Attribution */}
          <footer className="rounded-2xl border border-slate-200 bg-slate-100/80 p-3.5 text-xs text-slate-600">
            <p className="flex items-center gap-1.5 font-medium text-slate-800">
              <Database className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              {outcome.data.attribution.credit}
            </p>
            {outcome.data.attribution.url && (
              <a
                href={outcome.data.attribution.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-teal-800 underline"
              >
                Source details <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
