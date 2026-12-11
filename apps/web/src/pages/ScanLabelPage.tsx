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
          Read food label photo
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Photograph the nutrition table and ingredients list. You always review and confirm every
          value before we compute the score.
        </p>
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
              Barcode (optional, used to link &amp; cache)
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
            <p className="mt-2 text-sm font-bold text-slate-900">
              Capture or upload nutrition &amp; ingredients photo
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Images are automatically resized &amp; compressed before extraction. Supports English
              &amp; Hindi labels.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                Take / Choose Photo
              </button>
              <button
                type="button"
                onClick={() => setStep('confirm')}
                className="inline-flex min-h-11 items-center rounded-2xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Enter label manually
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Upload nutrition label photo"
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
          <p className="text-sm font-bold text-slate-900">
            Extracting nutrition &amp; ingredients...
          </p>
          <p className="text-xs text-slate-600">
            Validating extracted fields with Zod schema before review.
          </p>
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
                      ? 'Loaded from image-hash OCR cache ($0.00)'
                      : ocrResult.provider === 'tesseract_fallback'
                        ? 'Offline / Free Tesseract OCR Fallback (Lower Accuracy)'
                        : `Vision OCR (${ocrResult.provider}) · Est. cost $${ocrResult.estimatedCostUsd.toFixed(4)}`}
                  </p>
                  {ocrResult.notice && <p>{ocrResult.notice}</p>}
                  <p>
                    Confidence:{' '}
                    <strong>{Math.round(ocrResult.extraction.confidence.overall * 100)}%</strong> ·
                    Please verify blank or highlighted fields below before scoring.
                  </p>
                </div>
              </div>
            </div>
          )}

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">1. Product details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="confirm-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Product name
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
                  Brand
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
                  Nutrition basis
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
                  <option value="per_100g">Per 100 g / 100 ml</option>
                  <option value="per_serving">Per serving</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="confirm-serving"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Serving size (g/ml)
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
                Beverage (per 100 ml)
              </label>
            </div>
          </section>

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">
              2. Nutrition values (
              {form.nutritionBasis === 'per_100g' ? 'per 100 g/ml' : 'per serve'})
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { key: 'energyKcal', reviewKey: 'nutrition.energy_kcal', label: 'Energy (kcal)' },
                { key: 'fatG', reviewKey: 'nutrition.fat_g', label: 'Total Fat (g)' },
                { key: 'satFatG', reviewKey: 'nutrition.sat_fat_g', label: 'Saturated Fat (g)' },
                { key: 'transFatG', reviewKey: 'nutrition.trans_fat_g', label: 'Trans Fat (g)' },
                { key: 'sugarsG', reviewKey: 'nutrition.sugars_g', label: 'Total Sugars (g)' },
                {
                  key: 'addedSugarsG',
                  reviewKey: 'nutrition.added_sugars_g',
                  label: 'Added Sugars (g)',
                },
                { key: 'fiberG', reviewKey: 'nutrition.fiber_g', label: 'Fiber (g)' },
                { key: 'proteinG', reviewKey: 'nutrition.protein_g', label: 'Protein (g)' },
                { key: 'sodiumMg', reviewKey: 'nutrition.sodium_mg', label: 'Sodium (mg)' },
                { key: 'saltG', reviewKey: 'nutrition.salt_g', label: 'Salt (g)' },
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
                      {needsReview && <span className="text-[10px] text-amber-800">Check</span>}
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
            <h2 className="text-base font-bold text-slate-900">3. Ingredients &amp; claims</h2>
            <div>
              <label
                htmlFor="confirm-ingredients"
                className="block text-xs font-semibold text-slate-700"
              >
                Ingredients list (exact pack text)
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
                  Pack claims (comma-separated)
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
                  Allergens (comma-separated)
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
                <span>
                  <strong>Save confirmed product to TrueLabel community database</strong> (marked as
                  user-submitted / unverified so others can scan this barcode immediately).
                </span>
              </label>
            )}
          </section>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>Scores are calculated deterministically only after you confirm above.</span>
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setStep('capture')}
              className="min-h-12 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"
            >
              Retake
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Scoring...' : 'Confirm & Calculate Score'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
