import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertValidKnowledgeBase } from '../packages/ingredients/dist/index.js';
import { ClaimsRulesKbSchema } from '../packages/schemas/dist/index.js';

function readJson(relPath) {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8'));
}

const kb = assertValidKnowledgeBase({
  additives: readJson('data/additives.json'),
  ingredients: readJson('data/ingredients.json'),
  sugarAliases: readJson('data/sugar_aliases.json'),
  fatAliases: readJson('data/fat_aliases.json'),
});

if (kb.additives.length < 100) {
  throw new Error(`Expected >= 100 additives in data/additives.json, found ${kb.additives.length}`);
}

if (kb.ingredients.length < 150) {
  throw new Error(
    `Expected >= 150 ingredients in data/ingredients.json, found ${kb.ingredients.length}`,
  );
}

const claimsRules = ClaimsRulesKbSchema.parse(readJson('data/claims_rules.json'));
const seenRuleIds = new Set();
for (const rule of claimsRules) {
  if (seenRuleIds.has(rule.id)) {
    throw new Error(`Duplicate claim rule id: ${rule.id}`);
  }
  seenRuleIds.add(rule.id);
}

console.log(
  `KB validation passed: ${kb.additives.length} additives, ${kb.ingredients.length} ingredients, ${kb.sugarAliases.length} sugar alias groups, ${kb.fatAliases.length} fat alias groups, ${claimsRules.length} claim rules (all entries cited and dated).`,
);
