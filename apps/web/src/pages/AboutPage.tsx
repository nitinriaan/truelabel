import { Scale, ShieldAlert } from 'lucide-react';

export function AboutPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          How TrueLabel works
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every score is computed deterministically in code from published public-health rules. An
          AI model never decides a score.
        </p>
      </div>

      <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Scale className="h-4 w-4 text-teal-700" aria-hidden="true" />
          Published scoring standards
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          <li>
            Nutri-Score (Santé publique France 2017): A–E nutrition quality per 100 g / 100 ml.
          </li>
          <li>
            Health Star Rating (1–5) mapped deterministically with ultra-processed / trans-fat
            penalties.
          </li>
          <li>
            UK FSA / DoH Front-of-Pack Traffic Lights + FSSAI / ICMR-NIN daily reference intakes.
          </li>
          <li>
            FSSAI Advertising &amp; Claims Regulations (2018) rule checks for front-of-pack claims.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <ShieldAlert className="h-4 w-4 text-amber-800" aria-hidden="true" />
          Educational disclaimer &amp; data license
        </h2>
        <p>
          TrueLabel is informational only and does not diagnose, treat, or prevent any medical
          condition. Always confirm ingredients and allergens directly on the physical package.
        </p>
        <p className="text-xs text-amber-900">
          Product data sourced from Open Food Facts is licensed under the Open Database License
          (ODbL).
        </p>
      </section>
    </div>
  );
}
