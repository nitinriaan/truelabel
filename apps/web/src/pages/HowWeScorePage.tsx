import { Calculator, CheckCircle2, Flame, Layers, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export function HowWeScorePage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Calculator className="h-6 w-6 text-teal-700" aria-hidden="true" />
          {t('howWeScore.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('howWeScore.subtitle')}</p>
      </div>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">{t('howWeScore.section1Title')}</h2>
        <p className="text-xs leading-relaxed text-slate-700">{t('howWeScore.section1Body')}</p>
        <div dir="ltr" className="grid grid-cols-5 gap-1.5 text-center text-xs font-bold">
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
          {t('howWeScore.section2Title')}
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">{t('howWeScore.section2Body')}</p>
        <ul className="space-y-1.5 text-xs text-slate-700">
          <li className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>{t('howWeScore.section2Nova')}</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>{t('howWeScore.section2Additive')}</span>
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Flame className="h-4 w-4 text-teal-700" aria-hidden="true" />
          {t('howWeScore.section3Title')}
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">{t('howWeScore.section3Body')}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-indigo-200 bg-indigo-50/50 p-5 text-xs text-indigo-950">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck className="h-4 w-4 text-indigo-700" aria-hidden="true" />
          {t('howWeScore.section4Title')}
        </h2>
        <p>{t('howWeScore.section4Body')}</p>
        <Link to="/about" className="inline-block font-semibold text-teal-800 underline">
          {t('howWeScore.viewSourcesLink')}
        </Link>
      </section>
    </div>
  );
}
