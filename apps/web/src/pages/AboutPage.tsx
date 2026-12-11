import { BookOpen, Cpu, Database, ExternalLink, Lock, Scale, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { OcrBudgetStatus } from '@truelabel/schemas';

interface OcrStatsView {
  budgetStatus: OcrBudgetStatus;
  totalScans: number;
  cacheHits: number;
  visionScans: number;
  fallbackScans: number;
}

const PRIMARY_SOURCES = [
  {
    name: 'Open Food Facts (Product Database)',
    note: 'Crowdsourced food composition & barcode data under the Open Database License (ODbL).',
    url: 'https://world.openfoodfacts.org/',
  },
  {
    name: 'FSSAI Labelling & Display Regulations (2020) & Advertising and Claims (2018)',
    note: 'Indian RDA values, nutrition panel rules, and statutory thresholds for protein, sugar, and grain claims.',
    url: 'https://www.fssai.gov.in/',
  },
  {
    name: 'Santé publique France — Nutri-Score 2017 Specification',
    note: 'Official N−P point tables for general foods, beverages, fats/oils, and cheeses.',
    url: 'https://www.santepubliquefrance.fr/en/nutri-score',
  },
  {
    name: 'UK FSA / Department of Health Front-of-Pack Guidance',
    note: 'Green / Amber / Red nutrition cutoffs per 100 g, 100 ml, and oversized portions.',
    url: 'https://www.food.gov.uk/business-guidance/nutrition-labelling',
  },
  {
    name: 'EFSA, WHO/JECFA & IARC Evaluations',
    note: 'Primary toxicological & safety monographs cited across our 65 additives and 100 ingredients KB.',
    url: 'https://apps.who.int/food-additives-contaminants-jecfa-database/',
  },
] as const;

export function AboutPage() {
  const [ocrStats, setOcrStats] = useState<OcrStatsView | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/ocr/stats')
      .then((res) => (res.ok ? (res.json() as Promise<OcrStatsView>) : null))
      .then((data) => {
        if (active && data) setOcrStats(data);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <BookOpen className="h-6 w-6 text-teal-700" aria-hidden="true" />
          About &amp; data sources
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          TrueLabel is built for Indian shoppers to audit packaged foods transparently—with zero
          brand sponsorships and zero AI black-box scoring.
        </p>
      </div>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Database className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Primary data sources &amp; licenses
          </h2>
          <Link to="/how-we-score" className="text-xs font-semibold text-teal-800 hover:underline">
            How we score →
          </Link>
        </div>

        <ul className="space-y-2.5 text-xs">
          {PRIMARY_SOURCES.map((src) => (
            <li key={src.name} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
              <a
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-teal-800 underline"
              >
                {src.name}
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
              <p className="mt-1 text-slate-700">{src.note}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 text-sm shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Scale className="h-4 w-4 text-teal-700" aria-hidden="true" />
          Corrections &amp; independence policy
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          Crowdsourced product entries can contain missing or outdated fields. Data-quality labels
          are displayed on every scan, and submitted corrections are reviewed strictly against
          physical label evidence—never on brand requests or payment.
        </p>
      </section>

      <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 text-sm shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
          Privacy by design
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          Scanned products are cached locally in your browser for offline grocery-aisle access. Your
          personal health profile stays in local device storage with zero selling or sharing of
          health data.
        </p>
      </section>

      {ocrStats && (
        <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Cpu className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Label OCR cost &amp; fallback status ({ocrStats.budgetStatus.monthKey})
          </h2>
          <p className="text-slate-600">
            Monthly spend:{' '}
            <strong>
              ${ocrStats.budgetStatus.spentUsd.toFixed(4)} / $
              {ocrStats.budgetStatus.capUsd.toFixed(2)}
            </strong>{' '}
            · Cache hits: <strong>{ocrStats.cacheHits}</strong> · Vision scans:{' '}
            <strong>{ocrStats.visionScans}</strong> · Free Tesseract fallbacks:{' '}
            <strong>{ocrStats.fallbackScans}</strong>
          </p>
        </section>
      )}

      <section className="space-y-2 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <ShieldAlert className="h-4 w-4 text-amber-800" aria-hidden="true" />
          Educational disclaimer
        </h2>
        <p className="text-xs leading-relaxed">
          TrueLabel is informational only and does not diagnose, treat, cure, or prevent any
          condition. Always verify allergen statements, nutrition panels, and ingredients on the
          physical package.
        </p>
      </section>
    </div>
  );
}
