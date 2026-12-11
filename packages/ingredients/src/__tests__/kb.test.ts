import { readFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type {
  AdditiveEntry,
  FatAliasEntry,
  IngredientEntry,
  SugarAliasEntry,
} from '@truelabel/schemas';
import { assertValidKnowledgeBase, validateKnowledgeBase } from '../index.js';

function loadJson<T>(relativeToRoot: string): T {
  const path = fileURLToPath(new URL(`../../../../${relativeToRoot}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

describe('Knowledge Base integrity & citation checks', () => {
  const additives = loadJson<AdditiveEntry[]>('data/additives.json');
  const ingredients = loadJson<IngredientEntry[]>('data/ingredients.json');
  const sugarAliases = loadJson<SugarAliasEntry[]>('data/sugar_aliases.json');
  const fatAliases = loadJson<FatAliasEntry[]>('data/fat_aliases.json');

  it('validates all KB files against Zod schemas with unique IDs/INS codes', () => {
    const res = validateKnowledgeBase({ additives, ingredients, sugarAliases, fatAliases });
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
    expect(() =>
      assertValidKnowledgeBase({ additives, ingredients, sugarAliases, fatAliases }),
    ).not.toThrow();
  });

  it('meets Phase 9 KB coverage (>= 100 additives and >= 150 ingredients with 100% Devanagari Hindi translations)', () => {
    const hasDevanagari = (text?: string) => /[\u0900-\u097F]/.test(text ?? '');
    expect(additives.length).toBeGreaterThanOrEqual(100);
    expect(ingredients.length).toBeGreaterThanOrEqual(150);
    expect(
      additives.every(
        (a) =>
          hasDevanagari(a.translations?.hi?.name) && hasDevanagari(a.translations?.hi?.purpose),
      ),
    ).toBe(true);
    expect(
      ingredients.every(
        (i) =>
          hasDevanagari(i.translations?.hi?.canonical_name) &&
          hasDevanagari(i.translations?.hi?.summary),
      ),
    ).toBe(true);
  });

  it('ensures every additive and ingredient entry has cited sources and last_reviewed date', () => {
    for (const a of additives) {
      expect(a.sources.length).toBeGreaterThanOrEqual(1);
      expect(a.last_reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const ing of ingredients) {
      expect(ing.sources.length).toBeGreaterThanOrEqual(1);
      expect(ing.last_reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('rejects KB entries missing sources or last_reviewed', () => {
    const brokenAdditive = { ...additives[0], sources: [], last_reviewed: 'not-a-date' };
    const res = validateKnowledgeBase({
      additives: [brokenAdditive],
      ingredients,
      sugarAliases,
      fatAliases,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});
