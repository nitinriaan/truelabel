import { readFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type {
  AdditiveEntry,
  FatAliasEntry,
  IngredientEntry,
  SugarAliasEntry,
} from '@truelabel/schemas';
import {
  analyzeIngredients,
  buildKbIndex,
  extractInsCodes,
  extractPercentage,
  normalizeIngredientText,
  parseIngredientsText,
  type IngredientKnowledgeBase,
} from '../index.js';

interface IngredientStringFixture {
  id: string;
  raw: string;
  expected: {
    firstCanonical?: string;
    firstPercentage?: number;
    sugarInTopTwo?: boolean;
    minDistinctSugars?: number;
    hasPalmOil?: boolean;
    hasUnspecifiedVegetableOil?: boolean;
    hasTransFatRisk?: boolean;
    expectedIns?: string[];
    expectedHighConcern?: string[];
    expectedAllergens?: string[];
  };
}

function loadJson<T>(relativeToRoot: string): T {
  const path = fileURLToPath(new URL(`../../../../${relativeToRoot}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

const kb: IngredientKnowledgeBase = {
  additives: loadJson<AdditiveEntry[]>('data/additives.json'),
  ingredients: loadJson<IngredientEntry[]>('data/ingredients.json'),
  sugarAliases: loadJson<SugarAliasEntry[]>('data/sugar_aliases.json'),
  fatAliases: loadJson<FatAliasEntry[]>('data/fat_aliases.json'),
};
const kbIndex = buildKbIndex(kb);
const fixtures = loadJson<IngredientStringFixture[]>('data/fixtures/ingredient-strings.json');

describe('ingredient parser primitives', () => {
  it('normalizes Indian English and Devanagari synonyms', () => {
    expect(normalizeIngredientText('Maida')).toBe('refined wheat flour');
    expect(normalizeIngredientText('Chakki Atta')).toBe('whole wheat flour');
    expect(normalizeIngredientText('Vanaspati Ghee')).toBe('hydrogenated vegetable fat');
    expect(normalizeIngredientText('Gur')).toBe('jaggery');
    expect(normalizeIngredientText('मैदा, चीनी, गुड़, नमक')).toBe(
      'refined wheat flour, sugar, jaggery, salt',
    );
  });

  it('extracts percentages and INS/E-numbers accurately without confusing percentages', () => {
    expect(extractPercentage('Whole Wheat Flour (Atta) (56%)')).toBe(56);
    expect(extractPercentage('62.5% Potatoes')).toBe(62.5);
    expect(extractInsCodes('Emulsifier (INS 322(i), E471)')).toEqual(['322(i)', '471']);
    expect(extractInsCodes('Raising Agents [500(ii), 503(ii)]')).toEqual(['500(ii)', '503(ii)']);
    expect(extractInsCodes('Potatoes (62%), Salt')).toEqual([]);
  });

  it('handles empty or whitespace ingredient strings gracefully', () => {
    expect(parseIngredientsText('')).toEqual({ ingredients: [], mayContainAllergens: [] });
    expect(parseIngredientsText('   ')).toEqual({ ingredients: [], mayContainAllergens: [] });
  });
});

describe('real-world Indian ingredient string fixtures (30+)', () => {
  it('contains at least 30 real-world ingredient fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(30);
  });

  it.each(fixtures)('parses & analyzes "$id"', (fixture) => {
    const analysis = analyzeIngredients(fixture.raw, kb, kbIndex);
    const { expected } = fixture;

    expect(analysis.ingredients.length).toBeGreaterThan(0);

    if (expected.firstCanonical !== undefined) {
      expect(analysis.ingredients[0]?.canonicalName).toBe(expected.firstCanonical);
    }
    if (expected.firstPercentage !== undefined) {
      expect(analysis.ingredients[0]?.percentage).toBe(expected.firstPercentage);
    }
    if (expected.sugarInTopTwo !== undefined) {
      expect(analysis.sugarReport.sugarInTopTwo).toBe(expected.sugarInTopTwo);
    }
    if (expected.minDistinctSugars !== undefined) {
      expect(analysis.sugarReport.distinctCount).toBeGreaterThanOrEqual(expected.minDistinctSugars);
    }
    if (expected.hasPalmOil !== undefined) {
      expect(analysis.fatReport.hasPalmOil).toBe(expected.hasPalmOil);
    }
    if (expected.hasUnspecifiedVegetableOil !== undefined) {
      expect(analysis.fatReport.hasUnspecifiedVegetableOil).toBe(
        expected.hasUnspecifiedVegetableOil,
      );
    }
    if (expected.hasTransFatRisk !== undefined) {
      expect(analysis.fatReport.hasTransFatRisk).toBe(expected.hasTransFatRisk);
    }
    if (expected.expectedIns !== undefined) {
      const matchedIns = analysis.matchedAdditives.map((a) => a.ins.toLowerCase());
      for (const code of expected.expectedIns) {
        const base = code.toLowerCase().replace(/\([ivx]+\)$/, '');
        expect(
          matchedIns.includes(code.toLowerCase()) || matchedIns.includes(base),
          `Expected INS ${code} in ${matchedIns.join(', ')}`,
        ).toBe(true);
      }
    }
    if (expected.expectedHighConcern !== undefined) {
      expect(analysis.highConcernAdditives).toEqual(
        expect.arrayContaining(expected.expectedHighConcern),
      );
    }
    if (expected.expectedAllergens !== undefined) {
      for (const allergen of expected.expectedAllergens) {
        expect(analysis.allergens).toContain(allergen);
      }
    }
  });
});
