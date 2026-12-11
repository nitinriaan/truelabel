import { AlertCircle, ArrowLeftRight, CheckCircle2, GitCompare } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { ProductApiResponse } from '@truelabel/schemas';
import { normalizeBarcode, SAMPLE_INDIAN_BARCODES } from '../lib/barcode-utils.js';
import {
  fetchProductWithOfflineFallback,
  OfflineProductCache,
  type CachedProductEntry,
} from '../lib/offline-cache.js';

interface CompareSlotState {
  barcode: string;
  loading: boolean;
  error: string | null;
  data: ProductApiResponse | null;
}

function MetricRow({
  label,
  leftVal,
  rightVal,
  unit,
  prefer = 'lower',
}: {
  label: string;
  leftVal: number | undefined;
  rightVal: number | undefined;
  unit: string;
  prefer?: 'lower' | 'higher';
}) {
  const bothNums = typeof leftVal === 'number' && typeof rightVal === 'number';
  const leftBetter =
    bothNums &&
    leftVal !== rightVal &&
    (prefer === 'lower' ? leftVal < rightVal : leftVal > rightVal);
  const rightBetter =
    bothNums &&
    leftVal !== rightVal &&
    (prefer === 'lower' ? rightVal < leftVal : rightVal > leftVal);

  return (
    <tr className="border-t border-slate-100 text-xs">
      <th scope="row" className="py-2.5 pr-2 text-left font-semibold text-slate-700">
        {label}
      </th>
      <td
        className={`px-2 py-2.5 text-center font-bold ${
          leftBetter ? 'rounded-lg bg-emerald-50 text-emerald-900' : 'text-slate-900'
        }`}
      >
        {typeof leftVal === 'number' ? `${leftVal} ${unit}` : '—'}
        {leftBetter && <span className="ml-1 text-[10px]">✓</span>}
      </td>
      <td
        className={`py-2.5 pl-2 text-center font-bold ${
          rightBetter ? 'rounded-lg bg-emerald-50 text-emerald-900' : 'text-slate-900'
        }`}
      >
        {typeof rightVal === 'number' ? `${rightVal} ${unit}` : '—'}
        {rightBetter && <span className="ml-1 text-[10px]">✓</span>}
      </td>
    </tr>
  );
}

export function ComparePage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialLeft = searchParams.get('left') ?? '8901000000001';
  const initialRight = searchParams.get('right') ?? '8901000000002';

  const [leftInput, setLeftInput] = useState(initialLeft);
  const [rightInput, setRightInput] = useState(initialRight);
  const [leftSlot, setLeftSlot] = useState<CompareSlotState>({
    barcode: initialLeft,
    loading: false,
    error: null,
    data: null,
  });
  const [rightSlot, setRightSlot] = useState<CompareSlotState>({
    barcode: initialRight,
    loading: false,
    error: null,
    data: null,
  });
  const [historyItems, setHistoryItems] = useState<CachedProductEntry[]>([]);

  useEffect(() => {
    setHistoryItems(new OfflineProductCache().list());
  }, []);

  const loadSlot = async (
    rawBarcode: string,
    setter: (next: CompareSlotState) => void,
  ): Promise<void> => {
    const barcode = normalizeBarcode(rawBarcode);
    if (!barcode) {
      setter({
        barcode: rawBarcode,
        loading: false,
        error: 'Enter an 8-14 digit barcode.',
        data: null,
      });
      return;
    }
    setter({ barcode, loading: true, error: null, data: null });
    const res = await fetchProductWithOfflineFallback(barcode);
    if (res.status === 'ok') {
      setter({ barcode, loading: false, error: null, data: res.data });
    } else if (res.status === 'not_found') {
      setter({ barcode, loading: false, error: 'Not found in database.', data: null });
    } else if (res.status === 'offline_miss') {
      setter({ barcode, loading: false, error: 'Offline (not cached).', data: null });
    } else {
      setter({
        barcode,
        loading: false,
        error: res.status === 'error' ? res.message : 'Invalid barcode.',
        data: null,
      });
    }
  };

  useEffect(() => {
    void loadSlot(initialLeft, setLeftSlot);
    void loadSlot(initialRight, setRightSlot);
  }, [initialLeft, initialRight]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextParams = new URLSearchParams();
    nextParams.set('left', leftInput.trim());
    nextParams.set('right', rightInput.trim());
    setSearchParams(nextParams);
  };

  const quickOptions = [
    ...SAMPLE_INDIAN_BARCODES,
    ...historyItems
      .filter((h) => !SAMPLE_INDIAN_BARCODES.some((s) => s.barcode === h.barcode))
      .slice(0, 6)
      .map((h) => ({ barcode: h.barcode, label: h.data.product.name ?? h.barcode })),
  ];

  const leftData = leftSlot.data;
  const rightData = rightSlot.data;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <GitCompare className="h-6 w-6 text-teal-700" aria-hidden="true" />
          {t('compare.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('compare.subtitle')}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="compare-left" className="block text-xs font-semibold text-slate-700">
              {t('compare.leftBarcode')}
            </label>
            <input
              id="compare-left"
              type="text"
              inputMode="numeric"
              value={leftInput}
              onChange={(e) => setLeftInput(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-medium text-slate-900"
            />
            <select
              aria-label="Choose quick Product A"
              value=""
              onChange={(e) => {
                if (e.target.value) setLeftInput(e.target.value);
              }}
              className="mt-1.5 min-h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            >
              <option value="">Pick sample / history...</option>
              {quickOptions.map((opt) => (
                <option key={`L-${opt.barcode}`} value={opt.barcode}>
                  {opt.label} ({opt.barcode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="compare-right" className="block text-xs font-semibold text-slate-700">
              {t('compare.rightBarcode')}
            </label>
            <input
              id="compare-right"
              type="text"
              inputMode="numeric"
              value={rightInput}
              onChange={(e) => setRightInput(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-medium text-slate-900"
            />
            <select
              aria-label="Choose quick Product B"
              value=""
              onChange={(e) => {
                if (e.target.value) setRightInput(e.target.value);
              }}
              className="mt-1.5 min-h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
            >
              <option value="">Pick sample / history...</option>
              {quickOptions.map((opt) => (
                <option key={`R-${opt.barcode}`} value={opt.barcode}>
                  {opt.label} ({opt.barcode})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          {t('compare.compareButton')}
        </button>
      </form>

      {(leftSlot.error || rightSlot.error) && (
        <div
          role="alert"
          className="space-y-1 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-950"
        >
          {leftSlot.error && (
            <p className="flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Product A (
              {leftSlot.barcode}): {leftSlot.error}
            </p>
          )}
          {rightSlot.error && (
            <p className="flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Product B (
              {rightSlot.barcode}): {rightSlot.error}
            </p>
          )}
        </div>
      )}

      {(leftSlot.loading || rightSlot.loading) && (
        <div className="h-48 animate-pulse rounded-3xl border border-slate-200 bg-white p-5" />
      )}

      {leftData && rightData && (
        <section
          aria-label="Product comparison table"
          className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />✓ indicates favourable value on
              that metric
            </span>
          </div>

          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs">
                <th scope="col" className="w-1/3 py-2 text-left text-slate-500">
                  Metric
                </th>
                <th scope="col" className="w-1/3 px-2 py-2 text-center font-bold text-slate-900">
                  {leftData.product.name ?? leftData.product.barcode}
                </th>
                <th scope="col" className="w-1/3 py-2 pl-2 text-center font-bold text-slate-900">
                  {rightData.product.name ?? rightData.product.barcode}
                </th>
              </tr>
            </thead>
            <tbody>
              <MetricRow
                label={t('compare.metrics.stars')}
                leftVal={leftData.score.stars.adjusted}
                rightVal={rightData.score.stars.adjusted}
                unit="★"
                prefer="higher"
              />
              <tr className="border-t border-slate-100 text-xs">
                <th scope="row" className="py-2.5 pr-2 text-left font-semibold text-slate-700">
                  {t('compare.metrics.grade')}
                </th>
                <td className="px-2 py-2.5 text-center font-bold text-slate-900">
                  {leftData.score.nutriScore.grade} ({leftData.score.nutriScore.points} pts)
                </td>
                <td className="py-2.5 pl-2 text-center font-bold text-slate-900">
                  {rightData.score.nutriScore.grade} ({rightData.score.nutriScore.points} pts)
                </td>
              </tr>
              <MetricRow
                label={t('compare.metrics.nova')}
                leftVal={leftData.score.nova.group}
                rightVal={rightData.score.nova.group}
                unit=""
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.energy')}
                leftVal={leftData.product.nutritionPer100g?.energyKcal}
                rightVal={rightData.product.nutritionPer100g?.energyKcal}
                unit="kcal"
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.fat')}
                leftVal={leftData.score.trafficLights.fat.value}
                rightVal={rightData.score.trafficLights.fat.value}
                unit="g"
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.satFat')}
                leftVal={leftData.score.trafficLights.saturatedFat.value}
                rightVal={rightData.score.trafficLights.saturatedFat.value}
                unit="g"
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.sugars')}
                leftVal={leftData.score.trafficLights.sugars.value}
                rightVal={rightData.score.trafficLights.sugars.value}
                unit="g"
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.salt')}
                leftVal={leftData.score.trafficLights.salt.value}
                rightVal={rightData.score.trafficLights.salt.value}
                unit="g"
                prefer="lower"
              />
              <MetricRow
                label={t('compare.metrics.fiber')}
                leftVal={leftData.product.nutritionPer100g?.fiberG}
                rightVal={rightData.product.nutritionPer100g?.fiberG}
                unit="g"
                prefer="higher"
              />
              <MetricRow
                label={t('compare.metrics.protein')}
                leftVal={leftData.product.nutritionPer100g?.proteinG}
                rightVal={rightData.product.nutritionPer100g?.proteinG}
                unit="g"
                prefer="higher"
              />
              <MetricRow
                label="Matched Additives"
                leftVal={leftData.ingredientSummary.matchedAdditives.length}
                rightVal={rightData.ingredientSummary.matchedAdditives.length}
                unit=""
                prefer="lower"
              />
              <MetricRow
                label="Claim Flags"
                leftVal={leftData.claims.flags.length}
                rightVal={rightData.claims.flags.length}
                unit=""
                prefer="lower"
              />
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
