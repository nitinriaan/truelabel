import { AlertTriangle, CheckCircle2, OctagonAlert, ShieldCheck, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DataQuality, NutriGrade, ScoreResult, TrafficLightLevel } from '@truelabel/schemas';

const GRADE_BG: Record<NutriGrade, string> = {
  A: 'bg-emerald-700 text-white border-emerald-800',
  B: 'bg-lime-600 text-slate-950 border-lime-700',
  C: 'bg-amber-400 text-slate-950 border-amber-500',
  D: 'bg-orange-600 text-white border-orange-700',
  E: 'bg-red-700 text-white border-red-800',
};

const TRAFFIC_STYLES: Record<
  TrafficLightLevel,
  {
    container: string;
    badge: string;
    Icon: typeof CheckCircle2;
  }
> = {
  green: {
    container: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
    badge: 'bg-emerald-700 text-white',
    Icon: CheckCircle2,
  },
  yellow: {
    container: 'border-amber-200 bg-amber-50/80 text-amber-950',
    badge: 'bg-amber-500 text-slate-950',
    Icon: AlertTriangle,
  },
  red: {
    container: 'border-red-200 bg-red-50/80 text-red-950',
    badge: 'bg-red-700 text-white',
    Icon: OctagonAlert,
  },
};

const DATA_QUALITY_STYLE: Record<DataQuality, string> = {
  verified: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  complete: 'bg-teal-100 text-teal-900 border-teal-300',
  partial: 'bg-amber-100 text-amber-900 border-amber-300',
  unverified: 'bg-slate-200 text-slate-800 border-slate-300',
};

export function StarRatingDisplay({ value }: { value: number }) {
  const { t } = useTranslation();
  const fullStars = Math.floor(value);
  const hasHalf = value - fullStars >= 0.5;

  return (
    <div className="flex items-center gap-2" aria-label={t('badges.healthStarAria', { value })}>
      <div className="flex items-center gap-1" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((index) => {
          const filled = index <= fullStars;
          const half = !filled && hasHalf && index === fullStars + 1;
          return (
            <Star
              key={index}
              className={`h-6 w-6 ${
                filled
                  ? 'fill-amber-400 text-amber-500'
                  : half
                    ? 'fill-amber-200 text-amber-500'
                    : 'fill-slate-200 text-slate-300'
              }`}
            />
          );
        })}
      </div>
      <span dir="ltr" className="text-xl font-bold tracking-tight text-slate-900">
        {value} / 5
      </span>
    </div>
  );
}

export function NutriGradeBadge({ grade, points }: { grade: NutriGrade; points: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-label={t('badges.nutriGradeAria', { grade })}
        className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl border text-2xl font-extrabold shadow-xs ${GRADE_BG[grade]}`}
      >
        {grade}
      </span>
      <div className="text-xs leading-snug text-slate-600">
        <p className="font-semibold text-slate-900">{t('badges.nutriScoreLabel', { grade })}</p>
        <p>{t('badges.pointsCount', { points })}</p>
      </div>
    </div>
  );
}

export function DataQualityBadge({ quality }: { quality: DataQuality }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${DATA_QUALITY_STYLE[quality]}`}
    >
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      {t(`badges.quality.${quality}`)}
    </span>
  );
}

export function TrafficLightGrid({
  trafficLights,
}: {
  trafficLights: ScoreResult['trafficLights'];
}) {
  const { t } = useTranslation();
  const rows: Array<{
    key: 'fat' | 'saturatedFat' | 'sugars' | 'salt';
    name: string;
    entry: ScoreResult['trafficLights']['fat'];
  }> = [
    { key: 'fat', name: t('badges.nutrients.fat'), entry: trafficLights.fat },
    {
      key: 'saturatedFat',
      name: t('badges.nutrients.saturatedFat'),
      entry: trafficLights.saturatedFat,
    },
    { key: 'sugars', name: t('badges.nutrients.sugars'), entry: trafficLights.sugars },
    { key: 'salt', name: t('badges.nutrients.salt'), entry: trafficLights.salt },
  ];

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {rows.map(({ key, name, entry }) => {
        const meta = TRAFFIC_STYLES[entry.level];
        const Icon = meta.Icon;
        return (
          <div key={key} className={`rounded-2xl border p-3 ${meta.container}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold">{name}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${meta.badge}`}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                {t(`badges.levels.${entry.level}`)}
              </span>
            </div>
            <p dir="ltr" className="mt-2 text-lg font-bold tracking-tight">
              {entry.value.toFixed(1)} g
            </p>
            <p className="text-[11px] opacity-80">
              {t('badges.per100')}
              {typeof entry.pctDaily === 'number' ? ` · ${entry.pctDaily}% RDA` : ''}
            </p>
          </div>
        );
      })}
    </div>
  );
}
