import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertValidKnowledgeBase,
  buildKbIndex,
  type IngredientKnowledgeBase,
  type KbIndex,
} from '@truelabel/ingredients';
import { ClaimsRulesKbSchema, type ClaimRule } from '@truelabel/schemas';

export interface LoadedKnowledgeBase {
  kb: IngredientKnowledgeBase;
  kbIndex: KbIndex;
  claimRules: ClaimRule[];
}

let cachedKb: LoadedKnowledgeBase | undefined;

function readJsonFile(dataDir: string, filename: string): unknown {
  return JSON.parse(readFileSync(resolve(dataDir, filename), 'utf8'));
}

export function loadKnowledgeBase(dataDir = resolve(process.cwd(), 'data')): LoadedKnowledgeBase {
  if (cachedKb && dataDir === resolve(process.cwd(), 'data')) {
    return cachedKb;
  }

  const kb = assertValidKnowledgeBase({
    additives: readJsonFile(dataDir, 'additives.json'),
    ingredients: readJsonFile(dataDir, 'ingredients.json'),
    sugarAliases: readJsonFile(dataDir, 'sugar_aliases.json'),
    fatAliases: readJsonFile(dataDir, 'fat_aliases.json'),
  });
  const kbIndex = buildKbIndex(kb);
  const claimRules = ClaimsRulesKbSchema.parse(readJsonFile(dataDir, 'claims_rules.json'));

  const loaded = { kb, kbIndex, claimRules };
  if (dataDir === resolve(process.cwd(), 'data')) {
    cachedKb = loaded;
  }
  return loaded;
}
