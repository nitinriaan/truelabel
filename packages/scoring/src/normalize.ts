import type { NutritionPanel, ScoringProductInput } from '@truelabel/schemas';

export const KCAL_TO_KJ = 4.184;
export const SALT_TO_SODIUM_MG = 400;

export interface NormalizedNutrition {
  energyKj: number;
  energyKcal: number;
  fatG: number;
  saturatedFatG: number;
  transFatG: number;
  carbsG?: number;
  sugarsG: number;
  addedSugarsG?: number;
  fiberG: number;
  proteinG: number;
  sodiumMg: number;
  saltG: number;
  fruitVegNutPct: number;
  derivedFromServing: boolean;
  missingFields: string[];
  presentFields: {
    energy: boolean;
    fatG: boolean;
    saturatedFatG: boolean;
    sugarsG: boolean;
    saltOrSodium: boolean;
    proteinG: boolean;
    fiberG: boolean;
  };
}

function scalePanelTo100g(panel: NutritionPanel, servingSizeG: number): NutritionPanel {
  const factor = 100 / servingSizeG;
  const scale = (value: number | undefined): number | undefined =>
    value === undefined ? undefined : value * factor;

  return {
    energyKcal: scale(panel.energyKcal),
    energyKj: scale(panel.energyKj),
    fatG: scale(panel.fatG),
    saturatedFatG: scale(panel.saturatedFatG),
    transFatG: scale(panel.transFatG),
    carbsG: scale(panel.carbsG),
    sugarsG: scale(panel.sugarsG),
    addedSugarsG: scale(panel.addedSugarsG),
    fiberG: scale(panel.fiberG),
    proteinG: scale(panel.proteinG),
    sodiumMg: scale(panel.sodiumMg),
    saltG: scale(panel.saltG),
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Normalizes nutrition inputs to per 100 g / per 100 ml, converting kcal <-> kJ
 * and salt <-> sodium without guessing missing required fields.
 */
export function normalizeNutrition(input: ScoringProductInput): NormalizedNutrition {
  let basePanel: NutritionPanel | undefined = input.nutritionPer100g;
  let derivedFromServing = false;

  if (!basePanel && input.nutritionPerServing && input.servingSizeG) {
    basePanel = scalePanelTo100g(input.nutritionPerServing, input.servingSizeG);
    derivedFromServing = true;
  }

  const missingFields: string[] = [];

  const hasEnergy = basePanel?.energyKj !== undefined || basePanel?.energyKcal !== undefined;
  if (!hasEnergy) missingFields.push('energy');

  const hasFat = basePanel?.fatG !== undefined;
  if (!hasFat) missingFields.push('fatG');

  const hasSatFat = basePanel?.saturatedFatG !== undefined;
  if (!hasSatFat) missingFields.push('saturatedFatG');

  const hasSugars = basePanel?.sugarsG !== undefined;
  if (!hasSugars) missingFields.push('sugarsG');

  const hasSaltOrSodium = basePanel?.sodiumMg !== undefined || basePanel?.saltG !== undefined;
  if (!hasSaltOrSodium) missingFields.push('sodiumOrSalt');

  const hasProtein = basePanel?.proteinG !== undefined;
  if (!hasProtein) missingFields.push('proteinG');

  const energyKj =
    basePanel?.energyKj !== undefined
      ? basePanel.energyKj
      : basePanel?.energyKcal !== undefined
        ? basePanel.energyKcal * KCAL_TO_KJ
        : 0;

  const energyKcal =
    basePanel?.energyKcal !== undefined
      ? basePanel.energyKcal
      : basePanel?.energyKj !== undefined
        ? basePanel.energyKj / KCAL_TO_KJ
        : 0;

  const sodiumMg =
    basePanel?.sodiumMg !== undefined
      ? basePanel.sodiumMg
      : basePanel?.saltG !== undefined
        ? basePanel.saltG * SALT_TO_SODIUM_MG
        : 0;

  const saltG =
    basePanel?.saltG !== undefined
      ? basePanel.saltG
      : basePanel?.sodiumMg !== undefined
        ? basePanel.sodiumMg / SALT_TO_SODIUM_MG
        : 0;

  return {
    energyKj: round2(energyKj),
    energyKcal: round2(energyKcal),
    fatG: round2(basePanel?.fatG ?? 0),
    saturatedFatG: round2(basePanel?.saturatedFatG ?? 0),
    transFatG: round2(basePanel?.transFatG ?? 0),
    carbsG: basePanel?.carbsG !== undefined ? round2(basePanel.carbsG) : undefined,
    sugarsG: round2(basePanel?.sugarsG ?? 0),
    addedSugarsG:
      basePanel?.addedSugarsG !== undefined ? round2(basePanel.addedSugarsG) : undefined,
    // Fiber is optional on FSSAI labels; when absent, conservative 0 positive credit is applied.
    fiberG: round2(basePanel?.fiberG ?? 0),
    proteinG: round2(basePanel?.proteinG ?? 0),
    sodiumMg: round2(sodiumMg),
    saltG: round2(saltG),
    fruitVegNutPct: round2(input.fruitVegNutPct ?? 0),
    derivedFromServing,
    missingFields,
    presentFields: {
      energy: hasEnergy,
      fatG: hasFat,
      saturatedFatG: hasSatFat,
      sugarsG: hasSugars,
      saltOrSodium: hasSaltOrSodium,
      proteinG: hasProtein,
      fiberG: basePanel?.fiberG !== undefined,
    },
  };
}
