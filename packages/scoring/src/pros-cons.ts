import type { ScoringCategory } from '@truelabel/schemas';
import type { NormalizedNutrition } from './normalize.js';
import type { NovaOutput } from './nova.js';
import type { TrafficLightsOutput } from './traffic-lights.js';

export interface ProsConsOutput {
  pros: string[];
  cons: string[];
}

/**
 * Generates deterministic, human-readable pros and cons strictly from
 * normalized nutrition metrics, traffic lights, and NOVA classification.
 */
export function buildProsAndCons(params: {
  nutrition: NormalizedNutrition;
  trafficLights: TrafficLightsOutput;
  nova: NovaOutput;
  category: ScoringCategory;
  isPlainWater?: boolean;
}): ProsConsOutput {
  const { nutrition, trafficLights, nova, category, isPlainWater } = params;
  const unit = category === 'beverage' ? '100 ml' : '100 g';
  const pros: string[] = [];
  const cons: string[] = [];

  if (isPlainWater) {
    pros.push('Zero calories and zero added sugars');
    pros.push('Unprocessed (NOVA 1)');
    return { pros, cons };
  }

  if (nutrition.presentFields.fiberG && nutrition.fiberG >= 4.7) {
    pros.push(`High fiber (${nutrition.fiberG} g/${unit})`);
  } else if (nutrition.presentFields.fiberG && nutrition.fiberG >= 3.0) {
    pros.push(`Source of fiber (${nutrition.fiberG} g/${unit})`);
  }

  if (nutrition.presentFields.proteinG && nutrition.proteinG >= 8.0) {
    pros.push(`High protein (${nutrition.proteinG} g/${unit})`);
  }

  if (nutrition.fruitVegNutPct > 60) {
    pros.push(`High fruit/vegetable/legume/nut content (${nutrition.fruitVegNutPct}%)`);
  }

  if (nutrition.presentFields.sugarsG && trafficLights.sugars.level === 'green') {
    pros.push(`Low sugar (${nutrition.sugarsG} g/${unit})`);
  }
  if (nutrition.presentFields.saturatedFatG && trafficLights.saturatedFat.level === 'green') {
    pros.push(`Low saturated fat (${nutrition.saturatedFatG} g/${unit})`);
  }
  if (nutrition.presentFields.saltOrSodium && trafficLights.salt.level === 'green') {
    pros.push(`Low salt (${nutrition.saltG} g/${unit})`);
  }

  if (nova.group === 1) {
    pros.push('Minimally processed (NOVA 1)');
  }

  // Cons
  if (nutrition.presentFields.sugarsG && trafficLights.sugars.level === 'red') {
    cons.push(`High sugar (${nutrition.sugarsG} g/${unit})`);
  }
  if (nutrition.presentFields.saturatedFatG && trafficLights.saturatedFat.level === 'red') {
    cons.push(`High saturated fat (${nutrition.saturatedFatG} g/${unit})`);
  }
  if (nutrition.presentFields.fatG && trafficLights.fat.level === 'red') {
    cons.push(`High total fat (${nutrition.fatG} g/${unit})`);
  }
  if (nutrition.presentFields.saltOrSodium && trafficLights.salt.level === 'red') {
    cons.push(`High salt (${nutrition.saltG} g/${unit})`);
  }
  if (nutrition.transFatG > 0.2) {
    cons.push(`Contains trans fat (${nutrition.transFatG} g/${unit})`);
  }
  if (category !== 'added_fat' && category !== 'beverage' && nutrition.energyKcal >= 450) {
    cons.push(`High energy density (${Math.round(nutrition.energyKcal)} kcal/${unit})`);
  }
  if (nova.group === 4) {
    cons.push('Ultra-processed food (NOVA 4)');
  }

  return { pros, cons };
}
