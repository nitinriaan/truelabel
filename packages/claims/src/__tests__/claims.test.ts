import { readFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeIngredients, type IngredientKnowledgeBase } from '@truelabel/ingredients';
import {
  ClaimCheckResultSchema,
  ClaimsRulesKbSchema,
  type AdditiveEntry,
  type ClaimRule,
  type FatAliasEntry,
  type IngredientEntry,
  type SugarAliasEntry,
} from '@truelabel/schemas';
import { scoreProduct } from '@truelabel/scoring';
import { checkClaims } from '../index.js';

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
const rules = loadJson<ClaimRule[]>('data/claims_rules.json');

describe('claims_rules.json schema & coverage', () => {
  it('validates all claim rules against ClaimsRulesKbSchema with sources and review dates', () => {
    const parsed = ClaimsRulesKbSchema.safeParse(rules);
    expect(parsed.success).toBe(true);
    expect(rules.length).toBeGreaterThanOrEqual(12);
    for (const rule of rules) {
      expect(rule.sources.length).toBeGreaterThanOrEqual(1);
      expect(rule.last_reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('Phase 3 claim checker — positive and negative test cases per rule', () => {
  it('1. multigrain-refined-first: flags multigrain when maida is #1, passes genuine multigrain', () => {
    const flagged = checkClaims(
      {
        productName: 'Multigrain Masala Crackers',
        claimsOnPack: ['Multigrain'],
        ingredientAnalysis: analyzeIngredients(
          'Refined Wheat Flour (Maida) (58%), Palmolein Oil, Oats (4%), Ragi (2%), Salt',
          kb,
        ),
      },
      rules,
    );
    expect(ClaimCheckResultSchema.safeParse(flagged).success).toBe(true);
    const flag = flagged.flags.find((f) => f.ruleId === 'multigrain-refined-first');
    expect(flag?.verdict).toBe('misleading');
    expect(flag?.message).toContain('refined wheat flour');
    expect(flag?.evidence.length).toBeGreaterThan(0);

    const passed = checkClaims(
      {
        productName: 'Multigrain Chakki Atta',
        claimsOnPack: ['Multigrain'],
        ingredientAnalysis: analyzeIngredients(
          'Whole Wheat Flour (Atta) (70%), Wholegrain Oats (15%), Ragi Flour (10%), Besan (5%)',
          kb,
        ),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'multigrain-refined-first')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'multigrain-refined-first')).toBe(true);
  });

  it('2. whole-wheat-maida: flags whole wheat/atta claim when maida precedes atta, passes genuine atta', () => {
    const flagged = checkClaims(
      {
        productName: 'Whole Wheat Sandwich Bread',
        claimsOnPack: ['Whole Wheat'],
        ingredientAnalysis: analyzeIngredients(
          'Maida (52%), Water, Whole Wheat Flour (Atta) (12%), Sugar, Yeast, Salt',
          kb,
        ),
      },
      rules,
    );
    expect(flagged.flags.find((f) => f.ruleId === 'whole-wheat-maida')?.verdict).toBe('misleading');

    const passed = checkClaims(
      {
        productName: '100% Whole Wheat Atta',
        claimsOnPack: ['Whole Wheat'],
        ingredientAnalysis: analyzeIngredients('Whole Wheat Flour (Atta) (100%)', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'whole-wheat-maida')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'whole-wheat-maida')).toBe(true);
  });

  it('3. no-added-sugar: flags hidden fruit concentrate/maltodextrin/jaggery, passes plain oats', () => {
    const flagged = checkClaims(
      {
        productName: 'Apple Crunch Muesli',
        claimsOnPack: ['No Added Sugar'],
        nutritionPer100g: {
          energyKcal: 380,
          fatG: 6,
          saturatedFatG: 1,
          sugarsG: 18,
          saltG: 0.2,
          proteinG: 8,
        },
        ingredientAnalysis: analyzeIngredients(
          'Rolled Oats (60%), Apple Juice Concentrate (15%), Maltodextrin, Almonds',
          kb,
        ),
      },
      rules,
    );
    const flag = flagged.flags.find((f) => f.ruleId === 'no-added-sugar');
    expect(flag?.verdict).toBe('misleading');
    expect(flag?.message).toContain('18 g');
    expect(flag?.evidence.some((e) => e.includes('Fruit Juice Concentrate'))).toBe(true);

    const passed = checkClaims(
      {
        productName: '100% Rolled Oats',
        claimsOnPack: ['No Added Sugar'],
        nutritionPer100g: {
          energyKcal: 374,
          fatG: 7.4,
          saturatedFatG: 1.3,
          sugarsG: 1.1,
          saltG: 0.01,
          proteinG: 13,
        },
        ingredientAnalysis: analyzeIngredients('100% Wholegrain Rolled Oats', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'no-added-sugar')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'no-added-sugar')).toBe(true);
  });

  it('4. sugar-free: flags >0.5 g sugar/100 g, passes <=0.5 g without sweeteners', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['Sugar Free'],
        nutritionPer100g: {
          energyKcal: 320,
          fatG: 2,
          saturatedFatG: 0.5,
          sugarsG: 4.2,
          saltG: 0.2,
          proteinG: 5,
        },
      },
      rules,
    );
    expect(flagged.flags.find((f) => f.ruleId === 'sugar-free')?.verdict).toBe('misleading');

    const passed = checkClaims(
      {
        claimsOnPack: ['Sugar Free'],
        isBeverage: true,
        nutritionPer100g: {
          energyKcal: 1,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 0,
          saltG: 0,
          proteinG: 0,
        },
        ingredientAnalysis: analyzeIngredients('Carbonated Water, Lemon Juice', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'sugar-free')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'sugar-free')).toBe(true);
  });

  it('5. made-with-real-fruit: flags 2% fruit biscuit, passes 100% orange juice', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['Made with Real Fruit'],
        fruitVegNutPct: 2,
        nutritionPer100g: {
          energyKcal: 450,
          fatG: 14,
          saturatedFatG: 6,
          sugarsG: 28,
          saltG: 0.5,
          proteinG: 5,
        },
        ingredientAnalysis: analyzeIngredients(
          'Refined Wheat Flour, Sugar, Palm Oil, Mango Pulp (2%), Flavouring',
          kb,
        ),
      },
      rules,
    );
    const flag = flagged.flags.find((f) => f.ruleId === 'made-with-real-fruit');
    expect(flag?.verdict).toBe('misleading');
    expect(flag?.message).toContain('2%');

    const passed = checkClaims(
      {
        claimsOnPack: ['Made with Real Fruit'],
        isBeverage: true,
        fruitVegNutPct: 100,
        nutritionPer100g: {
          energyKcal: 45,
          fatG: 0.1,
          saturatedFatG: 0,
          sugarsG: 9.2,
          saltG: 0.01,
          proteinG: 0.7,
        },
        ingredientAnalysis: analyzeIngredients('Orange Juice from Concentrate (100%)', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'made-with-real-fruit')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'made-with-real-fruit')).toBe(true);
  });

  it('6. natural-pure: flags INS 211 in "Natural" drink, passes single-ingredient 100% roasted peanuts', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['Natural'],
        isBeverage: true,
        ingredientAnalysis: analyzeIngredients(
          'Water, Mango Pulp (15%), Sugar, Preservative (INS 211), Artificial Flavouring',
          kb,
        ),
      },
      rules,
    );
    const flag = flagged.flags.find((f) => f.ruleId === 'natural-pure');
    expect(flag?.verdict).toBe('misleading');
    expect(flag?.message).toContain('211');

    const passed = checkClaims(
      {
        claimsOnPack: ['100% Pure', 'Natural'],
        ingredientAnalysis: analyzeIngredients('100% Roasted Peanuts', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'natural-pure')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'natural-pure')).toBe(true);
  });

  it('7. high-protein: flags biscuit with 7 g protein/100 g (<10.8 g), passes 30 g protein bar', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['High Protein'],
        nutritionPer100g: {
          energyKcal: 460,
          fatG: 15,
          saturatedFatG: 6,
          sugarsG: 20,
          saltG: 0.7,
          proteinG: 7.0,
        },
      },
      rules,
    );
    expect(flagged.flags.find((f) => f.ruleId === 'high-protein')?.verdict).toBe('misleading');
    expect(flagged.flags.some((f) => f.ruleId === 'source-of-protein')).toBe(false);

    const passed = checkClaims(
      {
        claimsOnPack: ['High Protein'],
        nutritionPer100g: {
          energyKcal: 360,
          fatG: 10,
          saturatedFatG: 4.5,
          sugarsG: 6,
          saltG: 0.65,
          proteinG: 30.0,
        },
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'high-protein')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'high-protein')).toBe(true);
  });

  it('8. source-of-protein: flags 3 g/100 g snack (<5.4 g), passes 7 g/100 g roasted chickpeas', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['Source of Protein'],
        nutritionPer100g: {
          energyKcal: 480,
          fatG: 22,
          saturatedFatG: 9,
          sugarsG: 4,
          saltG: 1.5,
          proteinG: 3.0,
        },
      },
      rules,
    );
    expect(flagged.flags.find((f) => f.ruleId === 'source-of-protein')?.verdict).toBe('misleading');

    const passed = checkClaims(
      {
        claimsOnPack: ['Source of Protein'],
        nutritionPer100g: {
          energyKcal: 380,
          fatG: 6,
          saturatedFatG: 1,
          sugarsG: 2,
          saltG: 0.4,
          proteinG: 18.0,
        },
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'source-of-protein')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'source-of-protein')).toBe(true);
  });

  it('9. low-fat: flags >3 g/100 g fat and sugar compensation, passes low-fat low-sugar curd', () => {
    const highFatFlagged = checkClaims(
      {
        claimsOnPack: ['Low Fat'],
        nutritionPer100g: {
          energyKcal: 420,
          fatG: 9.5,
          saturatedFatG: 4,
          sugarsG: 5,
          saltG: 0.5,
          proteinG: 6,
        },
      },
      rules,
    );
    expect(highFatFlagged.flags.find((f) => f.ruleId === 'low-fat')?.verdict).toBe('misleading');

    const sugarCompFlagged = checkClaims(
      {
        claimsOnPack: ['Low Fat'],
        nutritionPer100g: {
          energyKcal: 310,
          fatG: 1.5,
          saturatedFatG: 0.5,
          sugarsG: 32,
          saltG: 0.2,
          proteinG: 4,
        },
      },
      rules,
    );
    const compFlag = sugarCompFlagged.flags.find((f) => f.ruleId === 'low-fat');
    expect(compFlag?.verdict).toBe('caution');
    expect(compFlag?.message).toContain('high sugar');

    const passed = checkClaims(
      {
        claimsOnPack: ['Low Fat'],
        nutritionPer100g: {
          energyKcal: 55,
          fatG: 1.5,
          saturatedFatG: 0.9,
          sugarsG: 4.5,
          saltG: 0.12,
          proteinG: 3.8,
        },
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'low-fat')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'low-fat')).toBe(true);
  });

  it('10. light-diet: flags "Low Calorie" >40 kcal/100 g and high-sugar "Diet" snack, passes plain unsweetened green tea', () => {
    const flagged = checkClaims(
      {
        claimsOnPack: ['Low Calorie', 'Diet'],
        nutritionPer100g: {
          energyKcal: 390,
          fatG: 10,
          saturatedFatG: 4,
          sugarsG: 20,
          saltG: 0.8,
          proteinG: 6,
        },
      },
      rules,
    );
    expect(flagged.flags.find((f) => f.ruleId === 'light-diet')?.verdict).toBe('misleading');

    const passed = checkClaims(
      {
        claimsOnPack: ['Low Calorie'],
        isBeverage: true,
        nutritionPer100g: {
          energyKcal: 2,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 0,
          saltG: 0,
          proteinG: 0,
        },
        ingredientAnalysis: analyzeIngredients('Water, Green Tea Extract', kb),
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'light-diet')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'light-diet')).toBe(true);
  });

  it('11. marketing-healthy-immunity-energy: flags "Healthy"/"Immunity"/"Energy" marketing terms and omits when absent', () => {
    const inputWithScore = {
      energyKcal: 396,
      fatG: 2.5,
      saturatedFatG: 1.5,
      sugarsG: 32,
      sodiumMg: 240,
      proteinG: 11,
    };
    const scoreResult = scoreProduct({
      name: 'Energy & Immunity Malt Drink',
      nutritionPer100g: inputWithScore,
      ingredientsText: 'Malted Barley Extract, Sugar, Liquid Glucose, Emulsifier (322)',
    });

    const flagged = checkClaims(
      {
        claimsOnPack: ['Boosts Immunity', 'Energy'],
        nutritionPer100g: inputWithScore,
        scoreResult,
      },
      rules,
    );
    const flag = flagged.flags.find((f) => f.ruleId === 'marketing-healthy-immunity-energy');
    expect(flag?.verdict).toBe('unverified_marketing');
    expect(flag?.evidence.some((e) => e.includes('32 g/100 g'))).toBe(true);
    expect(flag?.evidence.some((e) => e.includes('Grade D'))).toBe(true);

    const clean = checkClaims(
      {
        productName: '100% Wholegrain Rolled Oats',
        claimsOnPack: ['100% Wholegrain'],
        nutritionPer100g: {
          energyKcal: 374,
          fatG: 7.4,
          saturatedFatG: 1.3,
          sugarsG: 1.1,
          saltG: 0.01,
          proteinG: 13,
        },
      },
      rules,
    );
    expect(clean.flags.some((f) => f.ruleId === 'marketing-healthy-immunity-energy')).toBe(false);
  });

  it('12. tiny-serving-size: flags 15 g snack serving, skips added_fat (15 g ghee), passes 35 g snack serving', () => {
    const flagged = checkClaims(
      {
        productName: 'Chocolate Coated Cereal Bites',
        servingSizeG: 15,
        nutritionPer100g: {
          energyKcal: 430,
          fatG: 12,
          saturatedFatG: 6,
          sugarsG: 30,
          saltG: 0.8,
          proteinG: 6,
        },
      },
      rules,
    );
    const flag = flagged.flags.find((f) => f.ruleId === 'tiny-serving-size');
    expect(flag?.verdict).toBe('caution');
    expect(flag?.message).toContain('15 g');

    const gheeSkipped = checkClaims(
      {
        productName: 'Pure Cow Ghee',
        category: 'added_fat',
        servingSizeG: 15,
        nutritionPer100g: {
          energyKcal: 897,
          fatG: 99.7,
          saturatedFatG: 65,
          sugarsG: 0,
          saltG: 0,
          proteinG: 0,
        },
      },
      rules,
    );
    expect(gheeSkipped.flags.some((f) => f.ruleId === 'tiny-serving-size')).toBe(false);

    const passed = checkClaims(
      {
        productName: 'Rolled Oats',
        servingSizeG: 40,
        nutritionPer100g: {
          energyKcal: 374,
          fatG: 7.4,
          saturatedFatG: 1.3,
          sugarsG: 1.1,
          saltG: 0.01,
          proteinG: 13,
        },
      },
      rules,
    );
    expect(passed.flags.some((f) => f.ruleId === 'tiny-serving-size')).toBe(false);
    expect(passed.passedChecks.some((p) => p.ruleId === 'tiny-serving-size')).toBe(true);
  });
});
