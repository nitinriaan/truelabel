import { Calculator, CheckCircle2, Flame, Layers, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function HowWeScorePage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Calculator className="h-6 w-6 text-teal-700" aria-hidden="true" />
          How we score
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every grade and star rating is computed deterministically in pure TypeScript from
          published nutrition and processing standards. An AI model never chooses a score.
        </p>
      </div>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">
          1. Nutri-Score (Santé publique France 2017)
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          Compares negative nutrients per 100 g / 100 ml (energy, sugars, saturated fat, sodium)
          against positive nutrients (fruit/veg/legume/nut %, fiber, protein), using specialized
          grids for beverages (Grade A reserved for plain water), added fats (SFA/Fat ratio), and
          cheeses.
        </p>
        <div className="grid grid-cols-5 gap-1.5 text-center text-xs font-bold">
          <div className="rounded-xl bg-emerald-700 py-2 text-white">A ≤ -1</div>
          <div className="rounded-xl bg-lime-600 py-2 text-slate-950">B 0–2</div>
          <div className="rounded-xl bg-amber-400 py-2 text-slate-950">C 3–10</div>
          <div className="rounded-xl bg-orange-600 py-2 text-white">D 11–18</div>
          <div className="rounded-xl bg-red-700 py-2 text-white">E ≥ 19</div>
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Layers className="h-4 w-4 text-teal-700" aria-hidden="true" />
          2. Health Star Rating (1.0 – 5.0) &amp; transparent adjustments
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          Base stars derive deterministically from Nutri-Score points, then show every adjustment
          explicitly on the result screen:
        </p>
        <ul className="space-y-1.5 text-xs text-slate-700">
          <li className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>
              <strong>Ultra-processed (NOVA 4):</strong> −0.5★ deduction (synthetic flavours,
              emulsifiers, colours, maltodextrin, modified starch, etc.).
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>
              <strong>High-concern additive present:</strong> −0.5★ deduction (clamped between 1.0★
              and 5.0★).
            </span>
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Flame className="h-4 w-4 text-teal-700" aria-hidden="true" />
          3. UK FSA Traffic Lights + Indian Daily Reference Intakes
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          Green (Low), Yellow (Medium), and Red (High) lights use UK Department of Health / FSA per
          100 g / 100 ml cutoffs plus single-portion high overrides (&gt; 30% RI for portions
          exceeding 100 g / 150 ml). Daily % badges benchmark against FSSAI (2020) adult 2,000 kcal
          RDAs:{' '}
          <strong>67 g fat, 22 g saturated fat, 50 g sugar, 5 g salt (2,000 mg sodium)</strong>.
        </p>
      </section>

      <section className="space-y-2 rounded-3xl border border-indigo-200 bg-indigo-50/50 p-5 text-xs text-indigo-950">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          Personalization never changes the base score
        </h2>
        <p>
          Profile rules (diabetes, hypertension, cholesterol, kidney disease, celiac, allergies,
          children, pregnancy) only add contextual warnings in the separate “For you” box.
        </p>
        <Link to="/about" className="inline-block font-semibold text-teal-800 underline">
          View primary regulatory sources &amp; ODbL attribution →
        </Link>
      </section>
    </div>
  );
}
