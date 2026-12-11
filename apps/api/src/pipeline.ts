import { checkClaims } from '@truelabel/claims';
import { analyzeIngredients, type IngredientAnalysisResult } from '@truelabel/ingredients';
import type {
  Attribution,
  ProductApiResponse,
  ProductRecord,
  ScoreRequest,
} from '@truelabel/schemas';
import { scoreProduct } from '@truelabel/scoring';
import type { LoadedKnowledgeBase } from './kb-loader.js';

export function buildAttribution(source: ProductRecord['source']): Attribution {
  if (source === 'openfoodfacts') {
    return {
      source: 'Open Food Facts',
      license: 'ODbL',
      url: 'https://world.openfoodfacts.org/',
      credit:
        'Product data sourced from Open Food Facts contributors under the Open Database License (ODbL).',
    };
  }
  if (source === 'verified') {
    return {
      source: 'TrueLabel Verified Fixture',
      credit: 'Verified product nutrition and ingredients curated for TrueLabel.',
    };
  }
  return {
    source: 'User Submitted Label',
    credit: 'Product data extracted from user-provided packaging photo and confirmed by user.',
  };
}

export function scoreRequestToProductRecord(input: ScoreRequest): ProductRecord {
  const category = input.scoringCategory ?? (input.isBeverage ? 'beverage' : 'general');
  return {
    barcode: input.barcode ?? 'manual-ocr',
    name: input.name ?? null,
    brand: input.brand ?? null,
    category: input.category ?? null,
    scoringCategory: category,
    isBeverage: input.isBeverage ?? category === 'beverage',
    isPlainWater: input.isPlainWater ?? false,
    quantityText: null,
    servingSizeG: input.servingSizeG ?? null,
    ingredientsText: input.ingredientsText ?? null,
    nutritionPer100g: input.nutritionPer100g ?? null,
    nutritionPerServing: input.nutritionPerServing ?? null,
    fruitVegNutPct: input.fruitVegNutPct ?? null,
    novaGroup: input.novaGroup ?? null,
    claimsOnPack: input.claimsOnPack ?? [],
    allergens: input.allergens ?? [],
    imageUrl: null,
    source: 'user_photo',
    dataQuality: input.dataQuality ?? 'unverified',
  };
}

export interface EvaluatedProductBundle {
  response: ProductApiResponse;
  ingredientAnalysis: IngredientAnalysisResult | null;
}

export function evaluateProduct(
  product: ProductRecord,
  loadedKb: LoadedKnowledgeBase,
  cached: boolean,
): EvaluatedProductBundle {
  const ingredientAnalysis = product.ingredientsText
    ? analyzeIngredients(product.ingredientsText, loadedKb.kb, loadedKb.kbIndex)
    : null;

  const highConcernAdditives = ingredientAnalysis?.highConcernAdditives ?? [];

  const score = scoreProduct({
    barcode: product.barcode,
    name: product.name ?? undefined,
    category: product.scoringCategory,
    isBeverage: product.isBeverage,
    isPlainWater: product.isPlainWater,
    servingSizeG: product.servingSizeG ?? undefined,
    nutritionPer100g: product.nutritionPer100g ?? undefined,
    nutritionPerServing: product.nutritionPerServing ?? undefined,
    fruitVegNutPct: product.fruitVegNutPct ?? undefined,
    novaGroup: product.novaGroup ?? undefined,
    ingredientsText: product.ingredientsText ?? undefined,
    claimsOnPack: product.claimsOnPack,
    highConcernAdditives,
    dataQuality: product.dataQuality,
  });

  const isCondimentOrConcentrate = Boolean(
    product.category &&
    /\b(condiments?|salts?|spices?|sauces?|ketchups?|pickles?|vinegars?|jams?|spreads?|seasonings?|syrups?)\b/i.test(
      product.category,
    ),
  );

  const claims = checkClaims(
    {
      productName: product.name ?? undefined,
      claimsOnPack: product.claimsOnPack,
      category: product.scoringCategory,
      isBeverage: product.isBeverage,
      isCondimentOrConcentrate,
      servingSizeG: product.servingSizeG ?? undefined,
      fruitVegNutPct: product.fruitVegNutPct ?? undefined,
      nutritionPer100g: product.nutritionPer100g ?? undefined,
      nutritionPerServing: product.nutritionPerServing ?? undefined,
      ingredientAnalysis: ingredientAnalysis ?? undefined,
      scoreResult: score,
    },
    loadedKb.claimRules,
  );

  const mergedAllergens = Array.from(
    new Set([...(product.allergens ?? []), ...(ingredientAnalysis?.allergens ?? [])]),
  );

  const response: ProductApiResponse = {
    product: {
      ...product,
      allergens: mergedAllergens,
    },
    score,
    claims,
    ingredientSummary: {
      totalIngredients: ingredientAnalysis?.ingredients.length ?? 0,
      matchedAdditives: (ingredientAnalysis?.matchedAdditives ?? []).map((a) => ({
        ins: a.ins,
        name: a.name,
        category: a.category,
        concernLevel: a.concern_level,
        purpose: a.purpose,
      })),
      highConcernAdditives,
      sugarWarnings: ingredientAnalysis?.sugarReport.warnings ?? [],
      fatWarnings: ingredientAnalysis?.fatReport.warnings ?? [],
      allergens: mergedAllergens,
    },
    attribution: buildAttribution(product.source),
    cached,
  };

  return { response, ingredientAnalysis };
}
