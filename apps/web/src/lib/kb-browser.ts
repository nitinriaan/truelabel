import type {
  IngredientAnalysisResult,
  IngredientKnowledgeBase,
  KbIndex,
} from '@truelabel/ingredients';

interface BrowserKbCache {
  kb: IngredientKnowledgeBase;
  index: KbIndex;
}

let cachedDirectPromise: Promise<BrowserKbCache> | null = null;
let workerInstance: Worker | null = null;
let nextReqId = 1;
const pendingResolvers = new Map<number, (result: IngredientAnalysisResult | null) => void>();

function getKbWorker(): Worker | null {
  if (typeof Worker !== 'function') return null;
  if (workerInstance) return workerInstance;
  try {
    const worker = new Worker(new URL('./kb-worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener(
      'message',
      (event: MessageEvent<{ id: number; result: IngredientAnalysisResult | null }>) => {
        const resolver = pendingResolvers.get(event.data.id);
        if (resolver) {
          pendingResolvers.delete(event.data.id);
          resolver(event.data.result);
        }
      },
    );
    worker.addEventListener('error', () => {
      for (const [, resolver] of pendingResolvers) {
        resolver(null);
      }
      pendingResolvers.clear();
      workerInstance = null;
    });
    workerInstance = worker;
    return worker;
  } catch {
    return null;
  }
}

export async function loadBrowserKb(): Promise<BrowserKbCache> {
  if (!cachedDirectPromise) {
    cachedDirectPromise = Promise.all([
      import('virtual:truelabel-kb'),
      import('@truelabel/ingredients'),
    ]).then(([mod, ingMod]) => {
      const kb: IngredientKnowledgeBase = {
        additives: mod.additives,
        ingredients: mod.ingredients,
        sugarAliases: mod.sugarAliases,
        fatAliases: mod.fatAliases,
      };
      return {
        kb,
        index: ingMod.buildKbIndex(kb),
      };
    });
  }
  return cachedDirectPromise;
}

export async function analyzeIngredientsInBrowser(
  ingredientsText: string | null | undefined,
): Promise<IngredientAnalysisResult | null> {
  if (!ingredientsText || !ingredientsText.trim()) return null;

  const worker = getKbWorker();
  if (worker) {
    return new Promise<IngredientAnalysisResult | null>((resolve) => {
      const id = nextReqId++;
      pendingResolvers.set(id, resolve);
      worker.postMessage({ id, ingredientsText });
    });
  }

  const [{ kb, index }, ingMod] = await Promise.all([
    loadBrowserKb(),
    import('@truelabel/ingredients'),
  ]);
  return ingMod.analyzeIngredients(ingredientsText, kb, index);
}
