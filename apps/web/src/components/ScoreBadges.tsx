import { AlertTriangle, CheckCircle2, OctagonAlert, ShieldCheck, Star } from 'lucide-react';
import type { DataQuality, NutriGrade, ScoreResult, TrafficLightLevel } from '@truelabel/schemas';

const GRADE_STYLES: Record<NutriGrade, { bg: string; label: string }> = {
  A: { bg: 'bg-emerald-700 text-white border-emerald-800', label: 'Very high nutritional quality' },
  B: { bg: 'bg-lime-600 text-slate-950 border-lime-700', label: 'Good nutritional quality' },
  C: { bg: 'bg-amber-400 text-slate-950 border-amber-500', label: 'Average nutritional quality' },
  D: { bg: 'bg-orange-600 text-white border-orange-700', label: 'Lower nutritional quality' },
  E: { bg: 'bg-red-700 text-white border-red-800', label: 'Low nutritional quality' },
};

const TRAFFIC_STYLES: Record<
  TrafficLightLevel,
  {
    container: string;
    badge: string;
    label: string;
    Icon: typeof CheckCircle2;
  }
> = {
  green: {
    container: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
    badge: 'bg-emerald-700 text-white',
    label: 'Low',
    Icon: CheckCircle2,
  },
  yellow: {
    container: 'border-amber-200 bg-amber-50/80 text-amber-950',
    badge: 'bg-amber-500 text-slate-950',
    label: 'Medium',
    Icon: AlertTriangle,
  },
  red: {
    container: 'border-red-200 bg-red-50/80 text-red-950',
    badge: 'bg-red-700 text-white',
    label: 'High',
    Icon: OctagonAlert,
  },
};

const DATA_QUALITY_COPY: Record<DataQuality, { label: string; style: string }> = {
  verified: {
    label: 'Verified Fixture',
    style: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  complete: {
    label: 'Complete Nutrition Data',
    style: 'bg-teal-100 text-teal-900 border-teal-300',
  },
  partial: {
    label: 'Partial Data (OFF)',
    style: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  unverified: {
    label: 'Unverified Crowdsourced Data',
    style: 'bg-slate-200 text-slate-800 border-slate-300',
  },
};

export function StarRatingDisplay({ value }: { value: number }) {
  const fullStars = Math.floor(value);
  const hasHalf = value - fullStars >= 0.5;

  return (
    <div className="flex items-center gap-2" aria-label={`Health Star Rating ${value} out of 5`}>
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
      <span className="text-xl font-bold tracking-tight text-slate-900">{value} / 5</span>
    </div>
  );
}

export function NutriGradeBadge({ grade, points }: { grade: NutriGrade; points: number }) {
  const style = GRADE_STYLES[grade];
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-label={`Nutri-Score grade ${grade}`}
        className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl border text-2xl font-extrabold shadow-xs ${style.bg}`}
      >
        {grade}
      </span>
      <div className="text-xs leading-snug text-slate-600">
        <p className="font-semibold text-slate-900">Nutri-Score {grade}</p>
        <p>
          {style.label} ({points} pts)
        </p>
      </div>
    </div>
  );
}

export function DataQualityBadge({ quality }: { quality: DataQuality }) {
  const meta = DATA_QUALITY_COPY[quality];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.style}`}
    >
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function TrafficLightGrid({
  trafficLights,
}: {
  trafficLights: ScoreResult['trafficLights'];
}) {
  const rows: Array<{
    key: string;
    name: string;
    entry: ScoreResult['trafficLights']['fat'];
  }> = [
    { key: 'fat', name: 'Total Fat', entry: trafficLights.fat },
    { key: 'satFat', name: 'Saturated Fat', entry: trafficLights.saturatedFat },
    { key: 'sugars', name: 'Sugars', entry: trafficLights.sugars },
    { key: 'salt', name: 'Salt', entry: trafficLights.salt },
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
                {meta.label}
              </span>
            </div>
            <p className="mt-2 text-lg font-bold tracking-tight">{entry.value.toFixed(1)} g</p>
            <p className="text-[11px] opacity-80">
              per 100g{typeof entry.pctDaily === 'number' ? ` · ${entry.pctDaily}% RDA/srv` : ''}
            </p>
          </div>
        );
      })}
    </div>
  );
}
