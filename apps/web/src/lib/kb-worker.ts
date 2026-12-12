import {
  analyzeIngredients,
  buildKbIndex,
  type IngredientAnalysisResult,
  type IngredientKnowledgeBase,
  type KbIndex,
} from '@truelabel/ingredients';

interface WorkerKbCache {
  kb: IngredientKnowledgeBase;
  index: KbIndex;
}

let cachedPromise: Promise<WorkerKbCache> | null = null;

async function getKb(): Promise<WorkerKbCache> {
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

self.addEventListener(
  'message',
  async (event: MessageEvent<{ id: number; ingredientsText: string }>) => {
    const { id, ingredientsText } = event.data;
    try {
      const { kb, index } = await getKb();
      const result: IngredientAnalysisResult = analyzeIngredients(ingredientsText, kb, index);
      self.postMessage({ id, result });
    } catch {
      self.postMessage({ id, result: null });
    }
  },
);
