import {
  analyzeIngredients,
  buildKbIndex,
  type IngredientAnalysisResult,
  type IngredientKnowledgeBase,
  type KbIndex,
} from '@truelabel/ingredients';

interface BrowserKbCache {
  kb: IngredientKnowledgeBase;
  index: KbIndex;
}

let cachedPromise: Promise<BrowserKbCache> | null = null;

export async function loadBrowserKb(): Promise<BrowserKbCache> {
  if (!cachedPromise) {
    cachedPromise = import('virtual:truelabel-kb').then((mod) => {
      const kb: IngredientKnowledgeBase = {
        additives: mod.additives,
        ingredients: mod.ingredients,
        sugarAliases: mod.sugarAliases,
        fatAliases: mod.fatAliases,
      };
      return {
        kb,
        index: buildKbIndex(kb),
      };
    });
  }
  return cachedPromise;
}

export async function analyzeIngredientsInBrowser(
  ingredientsText: string | null | undefined,
): Promise<IngredientAnalysisResult | null> {
  if (!ingredientsText || !ingredientsText.trim()) return null;
  const { kb, index } = await loadBrowserKb();
  return analyzeIngredients(ingredientsText, kb, index);
}
