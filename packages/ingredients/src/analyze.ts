import type { AdditiveEntry } from '@truelabel/schemas';
import { detectHiddenFats, detectHiddenSugars } from './detectors.js';
import { buildKbIndex, matchIngredientsWithKb, type KbIndex } from './matcher.js';
import { parseIngredientsText } from './parser.js';
import type {
  IngredientAnalysisResult,
  IngredientKnowledgeBase,
  ParsedIngredient,
} from './types.js';

function collectMatchedAdditives(nodes: ParsedIngredient[]): AdditiveEntry[] {
  const byIns = new Map<string, AdditiveEntry>();
  const walk = (list: ParsedIngredient[]) => {
    for (const item of list) {
      if (item.matchedAdditive) {
        byIns.set(item.matchedAdditive.ins, item.matchedAdditive);
      }
      if (item.subIngredients.length > 0) {
        walk(item.subIngredients);
      }
    }
  };
  walk(nodes);
  return Array.from(byIns.values());
}

/**
 * Parses an ingredient string, matches entries against the KB, and runs hidden
 * sugar, hidden fat, allergen, and additive concern detectors.
 */
export function analyzeIngredients(
  rawText: string,
  kb: IngredientKnowledgeBase,
  prebuiltIndex?: KbIndex,
): IngredientAnalysisResult {
  const index = prebuiltIndex ?? buildKbIndex(kb);
  const parsed = parseIngredientsText(rawText);
  const ingredients = matchIngredientsWithKb(parsed.ingredients, index);

  const matchedAdditives = collectMatchedAdditives(ingredients);
  const highConcernAdditives = matchedAdditives
    .filter((a) => a.concern_level === 'high')
    .map((a) => `INS ${a.ins} (${a.name})`);

  const sugarReport = detectHiddenSugars(ingredients, kb.sugarAliases);
  const fatReport = detectHiddenFats(ingredients, kb.fatAliases);

  const allergenSet = new Set<string>(parsed.mayContainAllergens);
  for (const ing of ingredients) {
    for (const a of ing.allergens) allergenSet.add(a);
  }

  const warnings = [
    ...sugarReport.warnings,
    ...fatReport.warnings,
    ...highConcernAdditives.map((a) => `High-concern additive: ${a}`),
  ];

  return {
    rawText,
    ingredients,
    mayContainAllergens: parsed.mayContainAllergens,
    matchedAdditives,
    highConcernAdditives,
    sugarReport,
    fatReport,
    allergens: Array.from(allergenSet),
    warnings,
  };
}
