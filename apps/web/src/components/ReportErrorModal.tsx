import { CheckCircle2, Flag, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ReportCorrectionRequest } from '@truelabel/schemas';
import { submitCorrectionReport } from '../lib/api-client.js';

const REPORT_FIELDS: Array<{ value: ReportCorrectionRequest['field']; label: string }> = [
  { value: 'nutrition_per_100g', label: 'Nutrition values (per 100g)' },
  { value: 'ingredients_text', label: 'Ingredients list' },
  { value: 'serving_size_g', label: 'Serving size (g)' },
  { value: 'claims_on_pack', label: 'Front-of-pack claims' },
  { value: 'name', label: 'Product name' },
  { value: 'brand', label: 'Brand name' },
  { value: 'category', label: 'Category' },
  { value: 'other', label: 'Other error' },
];

export function ReportErrorModal({
  barcode,
  open,
  onClose,
}: {
  barcode: string;
  open: boolean;
  onClose: () => void;
}) {
  const [field, setField] = useState<ReportCorrectionRequest['field']>('nutrition_per_100g');
  const [suggestedValue, setSuggestedValue] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!suggestedValue.trim()) {
      setError('Enter the value printed on the pack.');
      return;
    }
    setSubmitting(true);
    setError(null);

    const outcome = await submitCorrectionReport({
      barcode,
      field,
      suggestedValue: suggestedValue.trim(),
      note: note.trim() || undefined,
    });
    setSubmitting(false);

    if (outcome.ok) {
      setSuccessId(outcome.data.id);
      setSuggestedValue('');
      setNote('');
    } else {
      setError(outcome.message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2
            id="report-modal-title"
            className="flex items-center gap-2 text-base font-extrabold text-slate-900"
          >
            <Flag className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Report a data correction
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close correction form"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {successId ? (
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-950">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Correction submitted for review</p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Reference ID: <span className="font-mono">{successId}</span>. Corrections are
                  reviewed strictly on pack evidence.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSuccessId(null);
                onClose();
              }}
              className="min-h-11 w-full rounded-2xl bg-teal-700 text-sm font-semibold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3 text-sm">
            <div>
              <label htmlFor="report-field" className="block text-xs font-semibold text-slate-700">
                Which field differs from the label?
              </label>
              <select
                id="report-field"
                value={field}
                onChange={(e) => setField(e.target.value as ReportCorrectionRequest['field'])}
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {REPORT_FIELDS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="report-suggested"
                className="block text-xs font-semibold text-slate-700"
              >
                Correct value printed on the pack
              </label>
              <textarea
                id="report-suggested"
                rows={3}
                value={suggestedValue}
                onChange={(e) => setSuggestedValue(e.target.value)}
                placeholder="e.g. Sugars per 100g: 18.5 g (label photo batch 2026)"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="report-note" className="block text-xs font-semibold text-slate-700">
                Optional note
              </label>
              <input
                id="report-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Batch / pack size context"
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-2xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Correction'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
