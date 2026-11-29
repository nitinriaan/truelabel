import type { ScoringCategory, TrafficLightEntry, TrafficLightLevel } from '@truelabel/schemas';
import { DEFAULT_SCORING_CONFIG, TRAFFIC_LIGHT_THRESHOLDS, type ScoringConfig } from './config.js';
import type { NormalizedNutrition } from './normalize.js';

export type TrafficLightsOutput = Record<
  'fat' | 'saturatedFat' | 'sugars' | 'salt',
  TrafficLightEntry
>;

function classifyLevel(
  valuePer100: number,
  greenMax: number,
  redMin: number,
  perServing: number | undefined,
  servingSizeG: number | undefined,
  portionThresholdG: number,
  portionRedMin: number,
): TrafficLightLevel {
  if (
    servingSizeG !== undefined &&
    servingSizeG > portionThresholdG &&
    perServing !== undefined &&
    perServing > portionRedMin
  ) {
    return 'red';
  }
  if (valuePer100 <= greenMax) return 'green';
  if (valuePer100 > redMin) return 'red';
  return 'yellow';
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Computes UK FSA traffic-light levels (solids per 100 g, beverages per 100 ml,
 * including the >100 g / >150 ml per-portion red override) alongside per-serving
 * amounts and % of Indian adult Daily Reference Intakes (FSSAI 2020 / ICMR-NIN).
 */
export function computeTrafficLights(
  nutrition: NormalizedNutrition,
  category: ScoringCategory,
  servingSizeG?: number,
  config: ScoringConfig = DEFAULT_SCORING_CONFIG,
): TrafficLightsOutput {
  const isBeverage = category === 'beverage';
  const limits = isBeverage ? TRAFFIC_LIGHT_THRESHOLDS.beverage : TRAFFIC_LIGHT_THRESHOLDS.solid;
  const dri = config.dailyReferenceIntakes;

  const buildEntry = (
    key: 'fat' | 'saturatedFat' | 'sugars' | 'salt',
    valuePer100: number,
    dailyRefG: number,
  ): TrafficLightEntry => {
    const perServing =
      servingSizeG !== undefined ? round2((valuePer100 * servingSizeG) / 100) : undefined;
    const referenceBasis = perServing !== undefined ? perServing : valuePer100;
    const pctDaily = dailyRefG > 0 ? round1((referenceBasis / dailyRefG) * 100) : undefined;

    const level = classifyLevel(
      valuePer100,
      limits[key].greenMax,
      limits[key].redMin,
      perServing,
      servingSizeG,
      limits.portionThresholdG,
      TRAFFIC_LIGHT_THRESHOLDS.portionRedMin[key],
    );

    return {
      value: round2(valuePer100),
      level,
      ...(perServing !== undefined ? { perServing } : {}),
      ...(pctDaily !== undefined ? { pctDaily } : {}),
    };
  };

  return {
    fat: buildEntry('fat', nutrition.fatG, dri.fatG),
    saturatedFat: buildEntry('saturatedFat', nutrition.saturatedFatG, dri.saturatedFatG),
    sugars: buildEntry('sugars', nutrition.sugarsG, dri.sugarsG),
    salt: buildEntry('salt', nutrition.saltG, dri.saltG),
  };
}
