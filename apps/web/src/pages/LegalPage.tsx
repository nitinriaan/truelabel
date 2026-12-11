import { Database, FileText, Lock, Scale, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export function LegalPage() {
  const { t } = useTranslation();
  const privacyPoints = t('legal.privacyPoints', { returnObjects: true }) as string[];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <FileText className="h-6 w-6 text-teal-700" aria-hidden="true" />
          {t('legal.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('legal.subtitle')}</p>
      </div>

      <section className="space-y-2.5 rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
          {t('legal.privacyHeading')}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 leading-relaxed text-slate-700">
          {Array.isArray(privacyPoints) &&
            privacyPoints.map((point) => <li key={point}>{point}</li>)}
        </ul>
      </section>

      <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Scale className="h-4 w-4 text-teal-700" aria-hidden="true" />
          {t('legal.termsHeading')}
        </h2>
        <p className="leading-relaxed text-slate-700">{t('legal.termsBody')}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Database className="h-4 w-4 text-teal-700" aria-hidden="true" />
          {t('legal.odblHeading')}
        </h2>
        <p className="leading-relaxed text-slate-700">{t('legal.odblBody')}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <ShieldAlert className="h-4 w-4 text-amber-800" aria-hidden="true" />
          {t('legal.disclaimerHeading')}
        </h2>
        <p className="leading-relaxed">{t('legal.disclaimerBody')}</p>
      </section>

      <div className="flex flex-wrap gap-3 text-xs font-semibold text-teal-800">
        <Link to="/about" className="underline">
          {t('about.title')} →
        </Link>
        <Link to="/profile" className="underline">
          {t('profile.title')} →
        </Link>
      </div>
    </div>
  );
}
