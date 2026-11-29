import type { NutriGrade, ScoringCategory } from '@truelabel/schemas';
import {
  NUTRISCORE_ADDED_FAT_RATIO_UPPER_BOUNDS,
  NUTRISCORE_BEVERAGE_THRESHOLDS,
  NUTRISCORE_GENERAL_THRESHOLDS,
} from './config.js';
import type { NormalizedNutrition } from './normalize.js';

export interface NutriScoreOutput {
  points: number;
  negative: number;
  positive: number;
  grade: NutriGrade;
  proteinCounted: boolean;
  componentPoints: {
    energy: number;
    sugars: number;
    saturatedFat: number;
    sodium: number;
    fruitVegNut: number;
    fiber: number;
    protein: number;
  };
}

function scoreGreaterThanThresholds(value: number, thresholds: readonly number[]): number {
  let points = 0;
  for (const limit of thresholds) {
    if (value > limit) {
      points += 1;
    } else {
      break;
    }
  }
  return points;
}

function scoreUpperInclusiveTable(value: number, upperInclusive: readonly number[]): number {
  for (let i = 0; i < upperInclusive.length; i += 1) {
    const bound = upperInclusive[i];
    if (bound !== undefined && value <= bound) {
      return i;
    }
  }
  return upperInclusive.length;
}

function scoreAddedFatRatio(saturatedFatG: number, totalFatG: number): number {
  if (totalFatG <= 0) return 0;
  // Multiply before dividing and round to 6 decimals to avoid IEEE-754 drift (e.g., 58/100*100 === 57.99999999999999).
  const ratioPct = Math.round(((saturatedFatG * 100) / totalFatG) * 1e6) / 1e6;
  for (let i = 0; i < NUTRISCORE_ADDED_FAT_RATIO_UPPER_BOUNDS.length; i += 1) {
    const upper = NUTRISCORE_ADDED_FAT_RATIO_UPPER_BOUNDS[i];
    if (upper !== undefined && ratioPct < upper) {
      return i;
    }
  }
  return 10;
}

function scoreFruitVegPoints(pct: number, isBeverage: boolean): number {
  if (isBeverage) {
    if (pct > 80) return 10;
    if (pct > 60) return 4;
    if (pct > 40) return 2;
    return 0;
  }
  if (pct > 80) return 5;
  if (pct > 60) return 2;
  if (pct > 40) return 1;
  return 0;
}

function mapGrade(points: number, category: ScoringCategory, isPlainWater: boolean): NutriGrade {
  if (category === 'beverage') {
    if (isPlainWater) return 'A';
    if (points <= 1) return 'B';
    if (points <= 5) return 'C';
    if (points <= 9) return 'D';
    return 'E';
  }

  if (points <= -1) return 'A';
  if (points <= 2) return 'B';
  if (points <= 10) return 'C';
  if (points <= 18) return 'D';
  return 'E';
}

/**
 * Computes the deterministic 2017 Nutri-Score across general foods, cheeses,
 * beverages (per 100 ml), and added fats/oils (SFA / total lipids ratio).
 */
export function computeNutriScore(
  nutrition: NormalizedNutrition,
  category: ScoringCategory,
  isPlainWater = false,
): NutriScoreOutput {
  if (category === 'beverage' && isPlainWater) {
    return {
      points: 0,
      negative: 0,
      positive: 0,
      grade: 'A',
      proteinCounted: false,
      componentPoints: {
        energy: 0,
        sugars: 0,
        saturatedFat: 0,
        sodium: 0,
        fruitVegNut: 0,
        fiber: 0,
        protein: 0,
      },
    };
  }

  const isBeverage = category === 'beverage';

  const energy = isBeverage
    ? scoreUpperInclusiveTable(
        nutrition.energyKj,
        NUTRISCORE_BEVERAGE_THRESHOLDS.energyKjUpperInclusive,
      )
    : scoreGreaterThanThresholds(nutrition.energyKj, NUTRISCORE_GENERAL_THRESHOLDS.energyKj);

  const sugars = isBeverage
    ? scoreUpperInclusiveTable(
        nutrition.sugarsG,
        NUTRISCORE_BEVERAGE_THRESHOLDS.sugarsGUpperInclusive,
      )
    : scoreGreaterThanThresholds(nutrition.sugarsG, NUTRISCORE_GENERAL_THRESHOLDS.sugarsG);

  const saturatedFat =
    category === 'added_fat'
      ? scoreAddedFatRatio(nutrition.saturatedFatG, nutrition.fatG)
      : scoreGreaterThanThresholds(
          nutrition.saturatedFatG,
          NUTRISCORE_GENERAL_THRESHOLDS.saturatedFatG,
        );

  const sodium = scoreGreaterThanThresholds(
    nutrition.sodiumMg,
    NUTRISCORE_GENERAL_THRESHOLDS.sodiumMg,
  );

  const negative = energy + sugars + saturatedFat + sodium;

  const fruitVegNut = scoreFruitVegPoints(nutrition.fruitVegNutPct, isBeverage);
  const fiber = scoreGreaterThanThresholds(nutrition.fiberG, NUTRISCORE_GENERAL_THRESHOLDS.fiberG);
  const proteinRaw = scoreGreaterThanThresholds(
    nutrition.proteinG,
    NUTRISCORE_GENERAL_THRESHOLDS.proteinG,
  );

  // 2017 Santé publique France rule:
  // If N >= 11 and FVL < max (5 for solids/fats, 10 for beverages), protein is excluded,
  // EXCEPT for cheeses where protein is always included.
  const fvlMaxThreshold = isBeverage ? 10 : 5;
  const proteinCounted = category === 'cheese' || negative < 11 || fruitVegNut >= fvlMaxThreshold;

  const positive = fruitVegNut + fiber + (proteinCounted ? proteinRaw : 0);
  const points = negative - positive;
  const grade = mapGrade(points, category, isPlainWater);

  return {
    points,
    negative,
    positive,
    grade,
    proteinCounted,
    componentPoints: {
      energy,
      sugars,
      saturatedFat,
      sodium,
      fruitVegNut,
      fiber,
      protein: proteinCounted ? proteinRaw : 0,
    },
  };
}
