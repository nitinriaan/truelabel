export {
  BEVERAGE_STAR_CUT_POINTS,
  DEFAULT_SCORING_CONFIG,
  METHOD_VERSION,
  NUTRI_GRADE_LABELS,
  NUTRISCORE_ADDED_FAT_RATIO_UPPER_BOUNDS,
  NUTRISCORE_BEVERAGE_THRESHOLDS,
  NUTRISCORE_GENERAL_THRESHOLDS,
  STAR_CUT_POINTS,
  TRAFFIC_LIGHT_THRESHOLDS,
} from './config.js';
export type { ScoringConfig, StarCutPoint } from './config.js';

export { KCAL_TO_KJ, SALT_TO_SODIUM_MG, normalizeNutrition } from './normalize.js';
export type { NormalizedNutrition } from './normalize.js';

export { computeNutriScore } from './nutriscore.js';
export type { NutriScoreOutput } from './nutriscore.js';

export { computeTrafficLights } from './traffic-lights.js';
export type { TrafficLightsOutput } from './traffic-lights.js';

export { detectUltraProcessingTriggers, estimateNova, hasArtificialSweeteners } from './nova.js';
export type { NovaOutput } from './nova.js';

export { computeStars } from './stars.js';
export type { StarsOutput } from './stars.js';

export { buildProsAndCons } from './pros-cons.js';
export type { ProsConsOutput } from './pros-cons.js';

export { scoreProduct } from './score.js';

export type {
  DataQuality,
  NutriGrade,
  NutritionPanel,
  ScoreResult,
  ScoringCategory,
  ScoringProductInput,
  StarAdjustment,
  TrafficLightEntry,
  TrafficLightLevel,
} from '@truelabel/schemas';
