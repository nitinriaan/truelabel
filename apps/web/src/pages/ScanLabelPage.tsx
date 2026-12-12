import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  Loader2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { OcrExtraction } from '@truelabel/schemas';
import { normalizeBarcode } from '../lib/barcode-utils.js';
import {
  compressLabelImageFile,
  confirmAndScoreLabel,
  extractLabelWithFallback,
  type LabelOcrClientResult,
} from '../lib/ocr-client.js';

interface EditableFormState {
  barcode: string;
  productName: string;
  brand: string;
  category: string;
  isBeverage: boolean;
  nutritionBasis: 'per_100g' | 'per_serving';
  servingSizeG: string;
  energyKcal: string;
  fatG: string;
  satFatG: string;
  transFatG: string;
  sugarsG: string;
  addedSugarsG: string;
  fiberG: string;
  proteinG: string;
  sodiumMg: string;
  saltG: string;
  ingredientsText: string;
  claimsText: string;
  allergensText: string;
  saveToCommunity: boolean;
}

function toOptString(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
}

function toOptNumber(s: string): number | undefined {
  const n = Number.parseFloat(s.trim());
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function extractionToForm(extraction: OcrExtraction, barcode: string): EditableFormState {
  return {
    barcode,
    productName: extraction.product_name ?? '',
    brand: extraction.brand ?? '',
    category: 'general',
    isBeverage: false,
    nutritionBasis: extraction.nutrition_basis === 'per_serving' ? 'per_serving' : 'per_100g',
    servingSizeG: toOptString(extraction.serving_size_g),
    energyKcal: toOptString(extraction.nutrition.energy_kcal),
    fatG: toOptString(extraction.nutrition.fat_g),
    satFatG: toOptString(extraction.nutrition.sat_fat_g),
    transFatG: toOptString(extraction.nutrition.trans_fat_g),
    sugarsG: toOptString(extraction.nutrition.sugars_g),
    addedSugarsG: toOptString(extraction.nutrition.added_sugars_g),
    fiberG: toOptString(extraction.nutrition.fiber_g),
    proteinG: toOptString(extraction.nutrition.protein_g),
    sodiumMg: toOptString(extraction.nutrition.sodium_mg),
    saltG: toOptString(extraction.nutrition.salt_g),
    ingredientsText: extraction.ingredients_text ?? '',
    claimsText: extraction.claims_on_pack.join(', '),
    allergensText: extraction.allergens.join(', '),
    saveToCommunity: Boolean(normalizeBarcode(barcode)),
  };
}

export function ScanLabelPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initialBarcode = searchParams.get('barcode') ?? '';

  const [step, setStep] = useState<'capture' | 'extracting' | 'confirm'>('capture');
  const [ocrResult, setOcrResult] = useState<LabelOcrClientResult | null>(null);
  const [form, setForm] = useState<EditableFormState>(() => ({
    barcode: initialBarcode,
    productName: '',
    brand: '',
    category: 'general',
    isBeverage: false,
    nutritionBasis: 'per_100g',
    servingSizeG: '',
    energyKcal: '',
    fatG: '',
    satFatG: '',
    transFatG: '',
    sugarsG: '',
    addedSugarsG: '',
    fiberG: '',
    proteinG: '',
    sodiumMg: '',
    saltG: '',
    ingredientsText: '',
    claimsText: '',
    allergensText: '',
    saveToCommunity: Boolean(normalizeBarcode(initialBarcode)),
  }));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setStep('extracting');

    try {
      const prepared = await compressLabelImageFile(file);
      const validBarcode = normalizeBarcode(form.barcode) ?? undefined;
      const result = await extractLabelWithFallback(prepared, { barcode: validBarcode });
      setOcrResult(result);
      setForm(extractionToForm(result.extraction, form.barcode));
      setStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read label image.');
      setStep('capture');
    }
  };

  const handleConfirmSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const panel = {
        energyKcal: toOptNumber(form.energyKcal),
        fatG: toOptNumber(form.fatG),
        saturatedFatG: toOptNumber(form.satFatG),
        transFatG: toOptNumber(form.transFatG),
        sugarsG: toOptNumber(form.sugarsG),
        addedSugarsG: toOptNumber(form.addedSugarsG),
        fiberG: toOptNumber(form.fiberG),
        proteinG: toOptNumber(form.proteinG),
        sodiumMg: toOptNumber(form.sodiumMg),
        saltG: toOptNumber(form.saltG),
      };

      const validBarcode = normalizeBarcode(form.barcode);
      const targetBarcode =
        validBarcode ?? `ocr-${(ocrResult?.imageHash ?? Date.now().toString()).slice(0, 12)}`;
      const servingG = toOptNumber(form.servingSizeG);

      const response = await confirmAndScoreLabel({
        barcode: targetBarcode,
        name: form.productName.trim() || 'Scanned Food Label',
        brand: form.brand.trim() || undefined,
        category: form.category.trim() || undefined,
        scoringCategory: form.isBeverage ? 'beverage' : 'general',
        isBeverage: form.isBeverage,
        servingSizeG: servingG && servingG > 0 ? servingG : undefined,
        ...(form.nutritionBasis === 'per_serving'
          ? { nutritionPerServing: panel }
          : { nutritionPer100g: panel }),
        ingredientsText: form.ingredientsText.trim() || undefined,
        claimsOnPack: form.claimsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        allergens: form.allergensText
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        saveToCommunity: Boolean(validBarcode && form.saveToCommunity),
        dataQuality: 'unverified',
      });

      void navigate(`/product/${encodeURIComponent(response.product.barcode)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to score confirmed label.');
    } finally {
      setSubmitting(false);
    }
  };

  const reviewSet = new Set(ocrResult?.extraction.confidence.fields_needing_review ?? []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Camera className="h-6 w-6 text-teal-700" aria-hidden="true" />
          {t('scanLabel.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('scanLabel.subtitle')}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-950"
        >
          {error}
        </div>
      )}

      {step === 'capture' && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <label htmlFor="ocr-barcode" className="block text-xs font-semibold text-slate-700">
              {t('scanLabel.barcodeOptionalLabel')}
            </label>
            <input
              id="ocr-barcode"
              type="text"
              inputMode="numeric"
              value={form.barcode}
              onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
              placeholder="e.g. 8901491101837"
              className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900"
            />
          </div>

          <div className="rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/50 p-6 text-center">
            <FileImage className="mx-auto h-10 w-10 text-teal-700" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-slate-900">{t('scanLabel.captureHeading')}</p>
            <p className="mt-1 text-xs text-slate-600">{t('scanLabel.captureHint')}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {t('scanLabel.uploadButton')}
              </button>
              <button
                type="button"
                onClick={() => setStep('confirm')}
                className="inline-flex min-h-11 items-center rounded-2xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {t('scanLabel.manualEntryButton')}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label={t('scanLabel.uploadLabel')}
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
          </div>
        </section>
      )}

      {step === 'extracting' && (
        <div
          role="status"
          className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs"
        >
          <Loader2 className="h-8 w-8 animate-spin text-teal-700" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">{t('scanLabel.extracting')}</p>
          <p className="text-xs text-slate-600">{t('scanLabel.extractingHint')}</p>
        </div>
      )}

      {step === 'confirm' && (
        <form onSubmit={(e) => void handleConfirmSubmit(e)} className="space-y-4">
          {ocrResult && (
            <div
              role="status"
              className={`rounded-2xl border p-4 text-xs ${
                ocrResult.provider === 'tesseract_fallback'
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-teal-200 bg-teal-50 text-teal-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {ocrResult.provider === 'tesseract_fallback' ? (
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                ) : (
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                )}
                <div className="space-y-1">
                  <p className="font-bold">
                    {ocrResult.cached
                      ? t('scanLabel.cachedOcrBanner')
                      : ocrResult.provider === 'tesseract_fallback'
                        ? t('scanLabel.fallbackWarning')
                        : t('scanLabel.visionOcrBanner', {
                            provider: ocrResult.provider,
                            cost: ocrResult.estimatedCostUsd.toFixed(4),
                          })}
                  </p>
                  {ocrResult.notice && <p>{ocrResult.notice}</p>}
                  <p>
                    {t('scanLabel.confidenceHint', {
                      pct: Math.round(ocrResult.extraction.confidence.overall * 100),
                    })}
                  </p>
                </div>
              </div>
            </div>
          )}

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">{t('scanLabel.section1Title')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="confirm-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.productNameLabel')}
                </label>
                <input
                  id="confirm-name"
                  type="text"
                  value={form.productName}
                  onChange={(e) => setForm((f) => ({ ...f, productName: e.target.value }))}
                  placeholder="e.g. Masala Oats"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-brand"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.brandLabel')}
                </label>
                <input
                  id="confirm-brand"
                  type="text"
                  value={form.brand}
                  onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                  placeholder="Optional"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="confirm-basis"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.nutritionBasisLabel')}
                </label>
                <select
                  id="confirm-basis"
                  value={form.nutritionBasis}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      nutritionBasis: e.target.value as 'per_100g' | 'per_serving',
                    }))
                  }
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="per_100g">{t('scanLabel.per100gOption')}</option>
                  <option value="per_serving">{t('scanLabel.perServingOption')}</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="confirm-serving"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.servingSizeLabel')}
                </label>
                <input
                  id="confirm-serving"
                  type="number"
                  step="any"
                  min="0"
                  value={form.servingSizeG}
                  onChange={(e) => setForm((f) => ({ ...f, servingSizeG: e.target.value }))}
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.isBeverage}
                  onChange={(e) => setForm((f) => ({ ...f, isBeverage: e.target.checked }))}
                  className="h-4 w-4 accent-teal-700"
                />
                {t('scanLabel.isBeverageLabel')}
              </label>
            </div>
          </section>

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">
              {t('scanLabel.section2Title', {
                basis:
                  form.nutritionBasis === 'per_100g'
                    ? t('scanLabel.per100gOption')
                    : t('scanLabel.perServingOption'),
              })}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                {
                  key: 'energyKcal',
                  reviewKey: 'nutrition.energy_kcal',
                  label: t('scanLabel.nutrients.energyKcal'),
                },
                {
                  key: 'fatG',
                  reviewKey: 'nutrition.fat_g',
                  label: t('scanLabel.nutrients.fatG'),
                },
                {
                  key: 'satFatG',
                  reviewKey: 'nutrition.sat_fat_g',
                  label: t('scanLabel.nutrients.satFatG'),
                },
                {
                  key: 'transFatG',
                  reviewKey: 'nutrition.trans_fat_g',
                  label: t('scanLabel.nutrients.transFatG'),
                },
                {
                  key: 'sugarsG',
                  reviewKey: 'nutrition.sugars_g',
                  label: t('scanLabel.nutrients.sugarsG'),
                },
                {
                  key: 'addedSugarsG',
                  reviewKey: 'nutrition.added_sugars_g',
                  label: t('scanLabel.nutrients.addedSugarsG'),
                },
                {
                  key: 'fiberG',
                  reviewKey: 'nutrition.fiber_g',
                  label: t('scanLabel.nutrients.fiberG'),
                },
                {
                  key: 'proteinG',
                  reviewKey: 'nutrition.protein_g',
                  label: t('scanLabel.nutrients.proteinG'),
                },
                {
                  key: 'sodiumMg',
                  reviewKey: 'nutrition.sodium_mg',
                  label: t('scanLabel.nutrients.sodiumMg'),
                },
                {
                  key: 'saltG',
                  reviewKey: 'nutrition.salt_g',
                  label: t('scanLabel.nutrients.saltG'),
                },
              ].map((field) => {
                const needsReview = reviewSet.has(field.reviewKey);
                const val = form[field.key as keyof EditableFormState] as string;
                return (
                  <div key={field.key}>
                    <label
                      htmlFor={`confirm-${field.key}`}
                      className="flex items-center justify-between text-xs font-semibold text-slate-700"
                    >
                      <span>{field.label}</span>
                      {needsReview && (
                        <span className="text-[10px] text-amber-800">
                          {t('scanLabel.checkBadge')}
                        </span>
                      )}
                    </label>
                    <input
                      id={`confirm-${field.key}`}
                      type="number"
                      step="any"
                      min="0"
                      value={val}
                      onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))}
                      className={`mt-1 min-h-11 w-full rounded-xl border px-3 text-sm ${
                        needsReview
                          ? 'border-amber-300 bg-amber-50/40'
                          : 'border-slate-300 bg-slate-50'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">{t('scanLabel.section3Title')}</h2>
            <div>
              <label
                htmlFor="confirm-ingredients"
                className="block text-xs font-semibold text-slate-700"
              >
                {t('scanLabel.ingredientsLabel')}
              </label>
              <textarea
                id="confirm-ingredients"
                rows={4}
                value={form.ingredientsText}
                onChange={(e) => setForm((f) => ({ ...f, ingredientsText: e.target.value }))}
                placeholder="Paste or edit extracted ingredients..."
                className={`mt-1 w-full rounded-xl border p-3 text-sm ${
                  reviewSet.has('ingredients_text')
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-slate-300 bg-slate-50'
                }`}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="confirm-claims"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.claimsLabel')}
                </label>
                <input
                  id="confirm-claims"
                  type="text"
                  value={form.claimsText}
                  onChange={(e) => setForm((f) => ({ ...f, claimsText: e.target.value }))}
                  placeholder="e.g. No added sugar, Multigrain"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-allergens"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('scanLabel.allergensLabel')}
                </label>
                <input
                  id="confirm-allergens"
                  type="text"
                  value={form.allergensText}
                  onChange={(e) => setForm((f) => ({ ...f, allergensText: e.target.value }))}
                  placeholder="e.g. wheat, milk"
                  className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm"
                />
              </div>
            </div>

            {normalizeBarcode(form.barcode) && (
              <label className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={form.saveToCommunity}
                  onChange={(e) => setForm((f) => ({ ...f, saveToCommunity: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-teal-700"
                />
                <span>{t('scanLabel.saveCommunityLabel')}</span>
              </label>
            )}
          </section>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{t('scanLabel.deterministicNote')}</span>
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setStep('capture')}
              className="min-h-12 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"
            >
              {t('scanLabel.retakeButton')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {submitting ? t('common.loading') : t('scanLabel.confirmButton')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
