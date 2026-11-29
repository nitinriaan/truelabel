import type {
  DataQuality,
  ScoreResult,
  ScoringCategory,
  ScoringProductInput,
} from '@truelabel/schemas';
import { DEFAULT_SCORING_CONFIG, type ScoringConfig } from './config.js';
import { normalizeNutrition } from './normalize.js';
import { estimateNova } from './nova.js';
import { computeNutriScore } from './nutriscore.js';
import { buildProsAndCons } from './pros-cons.js';
import { computeStars } from './stars.js';
import { computeTrafficLights } from './traffic-lights.js';

function resolveCategory(input: ScoringProductInput): ScoringCategory {
  if (input.category) return input.category;
  if (input.isBeverage) return 'beverage';
  return 'general';
}

function resolveDataQuality(input: ScoringProductInput, missingFields: string[]): DataQuality {
  if (input.dataQuality) return input.dataQuality;
  if (missingFields.length > 0) return 'partial';
  return 'complete';
}

/**
 * Deterministically scores a packaged food or beverage product using Nutri-Score (2017),
 * UK FSA traffic lights, NOVA classification, and documented star adjustments.
 */
export function scoreProduct(
  input: ScoringProductInput,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): ScoreResult {
  const category = resolveCategory(input);
  const isPlainWater = Boolean(input.isPlainWater);
  const normalized = normalizeNutrition(input);
  const missingFields = isPlainWater ? [] : normalized.missingFields;
  const status: ScoreResult['status'] = missingFields.length === 0 ? 'ok' : 'incomplete';

  const nutri = computeNutriScore(normalized, category, isPlainWater);
  const trafficLights = computeTrafficLights(normalized, category, input.servingSizeG, config);
  const nova = estimateNova(input.ingredientsText, input.novaGroup);

  const stars = computeStars({
    nutriPoints: nutri.points,
    category,
    isPlainWater,
    nova,
    highConcernAdditives: input.highConcernAdditives,
    ingredientsText: input.ingredientsText,
    claimsOnPack: input.claimsOnPack,
    config,
  });

  const { pros, cons } = buildProsAndCons({
    nutrition: normalized,
    trafficLights,
    nova,
    category,
    isPlainWater,
  });

  return {
    status,
    missingFields,
    nutriScore: {
      points: nutri.points,
      negative: nutri.negative,
      positive: nutri.positive,
      grade: nutri.grade,
    },
    stars,
    trafficLights,
    nova,
    pros,
    cons,
    dataQuality: resolveDataQuality(input, missingFields),
    methodVersion: config.methodVersion,
    ...(normalized.derivedFromServing ? { derivedFromServing: true } : {}),
  };
}
