import type { NutriGrade, ScoringCategory } from '@truelabel/schemas';

export const METHOD_VERSION = '2017-v1.0.0' as const;

export interface ScoringConfig {
  readonly methodVersion: string;
  readonly adjustments: {
    readonly nova4Delta: number;
    readonly highConcernAdditiveDelta: number;
    readonly sweetenerHealthyClaimDelta: number;
    readonly minStars: number;
    readonly maxStars: number;
  };
  readonly dailyReferenceIntakes: {
    readonly energyKcal: number;
    readonly fatG: number;
    readonly saturatedFatG: number;
    readonly sugarsG: number;
    readonly saltG: number;
  };
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  methodVersion: METHOD_VERSION,
  adjustments: {
    nova4Delta: -0.5,
    highConcernAdditiveDelta: -0.5,
    sweetenerHealthyClaimDelta: 0,
    minStars: 1.0,
    maxStars: 5.0,
  },
  // FSSAI Labelling & Display Regulations 2020 (Schedule / 2,000 kcal adult diet, aligned with ICMR-NIN).
  // Note: FSSAI specifies 50 g/day for Added Sugar; we use 50 g as the benchmark ceiling for sugars.
  dailyReferenceIntakes: {
    energyKcal: 2000,
    fatG: 67,
    saturatedFatG: 22,
    sugarsG: 50,
    saltG: 5,
  },
};

/** Strictly increasing exclusive lower bounds for 1..N points (0 points if value <= thresholds[0]). */
export const NUTRISCORE_GENERAL_THRESHOLDS = {
  energyKj: [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350] as const,
  sugarsG: [4.5, 9, 13.5, 18, 22.5, 27, 31, 36, 40, 45] as const,
  saturatedFatG: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const,
  sodiumMg: [90, 180, 270, 360, 450, 540, 630, 720, 810, 900] as const,
  fiberG: [0.9, 1.9, 2.8, 3.7, 4.7] as const,
  proteinG: [1.6, 3.2, 4.8, 6.4, 8.0] as const,
} as const;

/** Added-fats SFA/total-fat ratio (%) upper-exclusive thresholds: <10 => 0, <16 => 1, ..., >=64 => 10. */
export const NUTRISCORE_ADDED_FAT_RATIO_UPPER_BOUNDS = [
  10, 16, 22, 28, 34, 40, 46, 52, 58, 64,
] as const;

/** Beverage energy (kJ/100 ml): <=0 => 0, <=30 => 1, >30 => 2, ..., >270 => 10. */
export const NUTRISCORE_BEVERAGE_THRESHOLDS = {
  energyKjUpperInclusive: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270] as const,
  sugarsGUpperInclusive: [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5] as const,
} as const;

export const TRAFFIC_LIGHT_THRESHOLDS = {
  solid: {
    fat: { greenMax: 3.0, redMin: 17.5 },
    saturatedFat: { greenMax: 1.5, redMin: 5.0 },
    sugars: { greenMax: 5.0, redMin: 22.5 },
    salt: { greenMax: 0.3, redMin: 1.5 },
    portionThresholdG: 100,
  },
  beverage: {
    fat: { greenMax: 1.5, redMin: 8.75 },
    saturatedFat: { greenMax: 0.75, redMin: 2.5 },
    sugars: { greenMax: 2.5, redMin: 11.25 },
    salt: { greenMax: 0.3, redMin: 0.75 },
    portionThresholdG: 150,
  },
  // UK FSA per-portion Red override (>30% of UK adult Reference Intake when portion > 100 g / 150 ml)
  portionRedMin: {
    fat: 21.0,
    saturatedFat: 6.0,
    sugars: 27.0,
    salt: 1.8,
  },
} as const;

export interface StarCutPoint {
  readonly maxPoints: number;
  readonly stars: number;
}

export const STAR_CUT_POINTS: Record<
  Exclude<ScoringCategory, 'beverage'>,
  readonly StarCutPoint[]
> = {
  general: [
    { maxPoints: -6, stars: 5.0 },
    { maxPoints: -1, stars: 4.5 },
    { maxPoints: 0, stars: 4.0 },
    { maxPoints: 2, stars: 3.5 },
    { maxPoints: 6, stars: 3.0 },
    { maxPoints: 10, stars: 2.5 },
    { maxPoints: 14, stars: 2.0 },
    { maxPoints: 18, stars: 1.5 },
    { maxPoints: Number.POSITIVE_INFINITY, stars: 1.0 },
  ],
  cheese: [
    { maxPoints: -6, stars: 5.0 },
    { maxPoints: -1, stars: 4.5 },
    { maxPoints: 0, stars: 4.0 },
    { maxPoints: 2, stars: 3.5 },
    { maxPoints: 6, stars: 3.0 },
    { maxPoints: 10, stars: 2.5 },
    { maxPoints: 14, stars: 2.0 },
    { maxPoints: 18, stars: 1.5 },
    { maxPoints: Number.POSITIVE_INFINITY, stars: 1.0 },
  ],
  added_fat: [
    { maxPoints: -6, stars: 5.0 },
    { maxPoints: -1, stars: 4.5 },
    { maxPoints: 0, stars: 4.0 },
    { maxPoints: 2, stars: 3.5 },
    { maxPoints: 6, stars: 3.0 },
    { maxPoints: 10, stars: 2.5 },
    { maxPoints: 14, stars: 2.0 },
    { maxPoints: 18, stars: 1.5 },
    { maxPoints: Number.POSITIVE_INFINITY, stars: 1.0 },
  ],
};

export const BEVERAGE_STAR_CUT_POINTS: readonly StarCutPoint[] = [
  { maxPoints: 0, stars: 4.0 },
  { maxPoints: 1, stars: 3.5 },
  { maxPoints: 3, stars: 3.0 },
  { maxPoints: 5, stars: 2.5 },
  { maxPoints: 7, stars: 2.0 },
  { maxPoints: 9, stars: 1.5 },
  { maxPoints: Number.POSITIVE_INFINITY, stars: 1.0 },
];

export const NUTRI_GRADE_LABELS: Record<NutriGrade, string> = {
  A: 'Very high nutritional quality',
  B: 'Good nutritional quality',
  C: 'Moderate nutritional quality',
  D: 'Lower nutritional quality',
  E: 'Poor nutritional quality',
};
