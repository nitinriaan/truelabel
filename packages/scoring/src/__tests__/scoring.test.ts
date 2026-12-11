import { describe, expect, it } from 'vitest';
import { ScoreResultSchema, type ScoringProductInput } from '@truelabel/schemas';
import {
  DEFAULT_SCORING_CONFIG,
  KCAL_TO_KJ,
  METHOD_VERSION,
  SALT_TO_SODIUM_MG,
  computeNutriScore,
  computeStars,
  computeTrafficLights,
  estimateNova,
  normalizeNutrition,
  scoreProduct,
  type ScoringConfig,
} from '../index.js';

function makeCompleteInput(overrides: Partial<ScoringProductInput> = {}): ScoringProductInput {
  return {
    name: 'Test Product',
    category: 'general',
    nutritionPer100g: {
      energyKj: 335,
      fatG: 3.0,
      saturatedFatG: 1.0,
      sugarsG: 4.5,
      sodiumMg: 90,
      fiberG: 0.9,
      proteinG: 1.6,
    },
    fruitVegNutPct: 40,
    ingredientsText: 'Whole wheat',
    ...overrides,
  };
}

describe('normalizeNutrition', () => {
  it('converts kcal to kJ and salt to sodium mg', () => {
    const res = normalizeNutrition({
      nutritionPer100g: {
        energyKcal: 100,
        fatG: 5,
        saturatedFatG: 2,
        sugarsG: 3,
        saltG: 1.5,
        proteinG: 4,
      },
    });
    expect(res.energyKj).toBeCloseTo(100 * KCAL_TO_KJ, 1);
    expect(res.sodiumMg).toBeCloseTo(1.5 * SALT_TO_SODIUM_MG, 1);
    expect(res.derivedFromServing).toBe(false);
    expect(res.missingFields).toEqual([]);
  });

  it('converts kJ to kcal and sodium mg to salt g', () => {
    const res = normalizeNutrition({
      nutritionPer100g: {
        energyKj: 418.4,
        fatG: 2,
        saturatedFatG: 0.5,
        sugarsG: 1,
        sodiumMg: 200,
        proteinG: 3,
      },
    });
    expect(res.energyKcal).toBe(100);
    expect(res.saltG).toBe(0.5);
  });

  it('derives per-100g nutrition from per-serving and servingSizeG', () => {
    const res = normalizeNutrition({
      servingSizeG: 25,
      nutritionPerServing: {
        energyKcal: 100,
        fatG: 2.5,
        saturatedFatG: 1,
        sugarsG: 5,
        saltG: 0.25,
        proteinG: 2,
        fiberG: 1,
      },
    });
    expect(res.derivedFromServing).toBe(true);
    expect(res.energyKcal).toBe(400);
    expect(res.fatG).toBe(10);
    expect(res.saturatedFatG).toBe(4);
    expect(res.sugarsG).toBe(20);
    expect(res.saltG).toBe(1);
    expect(res.sodiumMg).toBe(400);
    expect(res.proteinG).toBe(8);
    expect(res.fiberG).toBe(4);
  });

  it('prefers per100g when both per100g and perServing are provided', () => {
    const res = normalizeNutrition({
      servingSizeG: 50,
      nutritionPer100g: {
        energyKcal: 200,
        fatG: 4,
        saturatedFatG: 1,
        sugarsG: 2,
        saltG: 0.5,
        proteinG: 5,
      },
      nutritionPerServing: {
        energyKcal: 999,
      },
    });
    expect(res.derivedFromServing).toBe(false);
    expect(res.energyKcal).toBe(200);
  });

  it('detects all missing required fields without guessing', () => {
    const res = normalizeNutrition({
      nutritionPer100g: {
        energyKcal: 100,
      },
    });
    expect(res.missingFields).toEqual([
      'fatG',
      'saturatedFatG',
      'sugarsG',
      'sodiumOrSalt',
      'proteinG',
    ]);
  });

  it('allows omitted optional fiberG without failing required completeness', () => {
    const res = normalizeNutrition({
      nutritionPer100g: {
        energyKcal: 120,
        fatG: 1,
        saturatedFatG: 0.2,
        sugarsG: 2,
        sodiumMg: 50,
        proteinG: 4,
      },
    });
    expect(res.missingFields).toEqual([]);
    expect(res.presentFields.fiberG).toBe(false);
    expect(res.fiberG).toBe(0);
  });
});

describe('computeNutriScore — exact boundary thresholds', () => {
  it('awards 0 points exactly on every general food upper bound', () => {
    const norm = normalizeNutrition(makeCompleteInput());
    const out = computeNutriScore(norm, 'general');
    expect(out.negative).toBe(0);
    expect(out.positive).toBe(0);
    expect(out.points).toBe(0);
    expect(out.grade).toBe('B');
  });

  it('awards 1 point just above general food 0-point bounds', () => {
    const norm = normalizeNutrition(
      makeCompleteInput({
        nutritionPer100g: {
          energyKj: 335.1,
          fatG: 3.1,
          saturatedFatG: 1.01,
          sugarsG: 4.51,
          sodiumMg: 90.1,
          fiberG: 0.91,
          proteinG: 1.61,
        },
        fruitVegNutPct: 40.1,
      }),
    );
    const out = computeNutriScore(norm, 'general');
    expect(out.componentPoints.energy).toBe(1);
    expect(out.componentPoints.sugars).toBe(1);
    expect(out.componentPoints.saturatedFat).toBe(1);
    expect(out.componentPoints.sodium).toBe(1);
    expect(out.componentPoints.fruitVegNut).toBe(1);
    expect(out.componentPoints.fiber).toBe(1);
    expect(out.componentPoints.protein).toBe(1);
    expect(out.points).toBe(1);
  });

  it('caps negative points at 10 each and positive points at 5 each', () => {
    const norm = normalizeNutrition({
      nutritionPer100g: {
        energyKj: 5000,
        fatG: 60,
        saturatedFatG: 30,
        sugarsG: 90,
        sodiumMg: 2500,
        fiberG: 20,
        proteinG: 40,
      },
      fruitVegNutPct: 100,
    });
    const out = computeNutriScore(norm, 'general');
    expect(out.negative).toBe(40);
    expect(out.positive).toBe(15);
    expect(out.points).toBe(25);
    expect(out.grade).toBe('E');
  });

  it('handles 2017 sugar thresholds at 31 and 40 cleanly', () => {
    const at31 = computeNutriScore(
      normalizeNutrition(
        makeCompleteInput({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: 31,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
      ),
      'general',
    );
    const above31 = computeNutriScore(
      normalizeNutrition(
        makeCompleteInput({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: 31.1,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
      ),
      'general',
    );
    const at40 = computeNutriScore(
      normalizeNutrition(
        makeCompleteInput({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: 40,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
      ),
      'general',
    );
    const above40 = computeNutriScore(
      normalizeNutrition(
        makeCompleteInput({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: 40.1,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
      ),
      'general',
    );
    expect(at31.componentPoints.sugars).toBe(6);
    expect(above31.componentPoints.sugars).toBe(7);
    expect(at40.componentPoints.sugars).toBe(8);
    expect(above40.componentPoints.sugars).toBe(9);
  });

  it('awards FVL points 0, 1, 2, 5 for solids at <=40, >40, >60, >80', () => {
    const scoreAt = (pct: number) =>
      computeNutriScore(normalizeNutrition(makeCompleteInput({ fruitVegNutPct: pct })), 'general')
        .componentPoints.fruitVegNut;
    expect(scoreAt(40)).toBe(0);
    expect(scoreAt(41)).toBe(1);
    expect(scoreAt(60)).toBe(1);
    expect(scoreAt(61)).toBe(2);
    expect(scoreAt(80)).toBe(2);
    expect(scoreAt(81)).toBe(5);
  });

  it('maps general food grades at exact cutoffs -1, 0, 2, 3, 10, 11, 18, 19', () => {
    const gradeWithSugarsAndEnergy = (energyKj: number, sugarsG: number, fiberG = 0) =>
      computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG,
            sodiumMg: 0,
            fiberG,
            proteinG: 0,
          },
        }),
        'general',
      ).grade;

    expect(gradeWithSugarsAndEnergy(0, 0, 1.0)).toBe('A'); // -1
    expect(gradeWithSugarsAndEnergy(0, 0, 0)).toBe('B'); // 0
    expect(gradeWithSugarsAndEnergy(671, 0, 0)).toBe('B'); // 2
    expect(gradeWithSugarsAndEnergy(1006, 0, 0)).toBe('C'); // 3
    expect(gradeWithSugarsAndEnergy(3351, 0, 0)).toBe('C'); // 10
    expect(gradeWithSugarsAndEnergy(3351, 4.6, 0)).toBe('D'); // 11
    expect(gradeWithSugarsAndEnergy(3351, 36.1, 0)).toBe('D'); // 18
    expect(gradeWithSugarsAndEnergy(3351, 40.1, 0)).toBe('E'); // 19
  });
});

describe('computeNutriScore — N>=11 protein exception & cheese rule', () => {
  it('excludes protein when N >= 11 and FVL < 80% for general food', () => {
    const norm = normalizeNutrition({
      nutritionPer100g: {
        energyKj: 1680, // 5
        fatG: 15,
        saturatedFatG: 6.5, // 6 -> N = 11
        sugarsG: 0,
        sodiumMg: 0,
        fiberG: 2.0, // 2
        proteinG: 20, // 5 (should be excluded!)
      },
      fruitVegNutPct: 79, // 2 (< 5)
    });
    const out = computeNutriScore(norm, 'general');
    expect(out.negative).toBe(11);
    expect(out.proteinCounted).toBe(false);
    expect(out.positive).toBe(4);
    expect(out.points).toBe(7);
  });

  it('includes protein when N >= 11 and FVL > 80% (5 pts)', () => {
    const norm = normalizeNutrition({
      nutritionPer100g: {
        energyKj: 1680, // 5
        fatG: 15,
        saturatedFatG: 6.5, // 6 -> N = 11
        sugarsG: 0,
        sodiumMg: 0,
        fiberG: 2.0, // 2
        proteinG: 20, // 5
      },
      fruitVegNutPct: 85, // 5
    });
    const out = computeNutriScore(norm, 'general');
    expect(out.proteinCounted).toBe(true);
    expect(out.positive).toBe(12);
    expect(out.points).toBe(-1);
    expect(out.grade).toBe('A');
  });

  it('always includes protein for cheese even when N >= 11 and FVL is 0', () => {
    const norm = normalizeNutrition({
      nutritionPer100g: {
        energyKj: 1680, // 5
        fatG: 28,
        saturatedFatG: 16, // 10 -> N = 15
        sugarsG: 0,
        sodiumMg: 0,
        fiberG: 0,
        proteinG: 25, // 5
      },
      fruitVegNutPct: 0,
    });
    const out = computeNutriScore(norm, 'cheese');
    expect(out.proteinCounted).toBe(true);
    expect(out.positive).toBe(5);
    expect(out.points).toBe(10);
    expect(out.grade).toBe('C');
  });
});

describe('computeNutriScore — beverages & added fats', () => {
  it('reserves Grade A for plain water only; 0-point non-water beverage gets Grade B', () => {
    const plainWater = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 0,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 0,
          sodiumMg: 0,
          proteinG: 0,
        },
      }),
      'beverage',
      true,
    );
    const unsweetenedTea = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 0,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 0,
          sodiumMg: 0,
          proteinG: 0,
        },
      }),
      'beverage',
      false,
    );
    expect(plainWater.grade).toBe('A');
    expect(unsweetenedTea.points).toBe(0);
    expect(unsweetenedTea.grade).toBe('B');
  });

  it('applies strict beverage energy and sugar thresholds (0, <=30, >30; 0, <=1.5, >1.5)', () => {
    const lowDrink = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 30,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 1.5,
          sodiumMg: 0,
          proteinG: 0,
        },
      }),
      'beverage',
    );
    expect(lowDrink.componentPoints.energy).toBe(1);
    expect(lowDrink.componentPoints.sugars).toBe(1);
    expect(lowDrink.points).toBe(2);
    expect(lowDrink.grade).toBe('C');
  });

  it('awards 2, 4, 10 FVL points for beverages at >40%, >60%, >80%', () => {
    const fvlAt = (pct: number) =>
      computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: 0,
            sodiumMg: 0,
            proteinG: 0,
          },
          fruitVegNutPct: pct,
        }),
        'beverage',
      ).componentPoints.fruitVegNut;
    expect(fvlAt(40)).toBe(0);
    expect(fvlAt(41)).toBe(2);
    expect(fvlAt(61)).toBe(4);
    expect(fvlAt(81)).toBe(10);
  });

  it('uses SFA / total fat ratio for added_fat category across boundary intervals', () => {
    const ratioPoints = (satFat: number, fat: number) =>
      computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj: 3700,
            fatG: fat,
            saturatedFatG: satFat,
            sugarsG: 0,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
        'added_fat',
      ).componentPoints.saturatedFat;

    expect(ratioPoints(0, 0)).toBe(0);
    expect(ratioPoints(9.9, 100)).toBe(0);
    expect(ratioPoints(10.0, 100)).toBe(1);
    expect(ratioPoints(15.9, 100)).toBe(1);
    expect(ratioPoints(16.0, 100)).toBe(2);
    expect(ratioPoints(63.9, 100)).toBe(9);
    expect(ratioPoints(64.0, 100)).toBe(10);
  });
});

describe('computeTrafficLights', () => {
  it('evaluates solid food boundaries accurately', () => {
    const green = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 50,
          fatG: 3.0,
          saturatedFatG: 1.5,
          sugarsG: 5.0,
          saltG: 0.3,
          proteinG: 2,
        },
      }),
      'general',
    );
    expect(green.fat.level).toBe('green');
    expect(green.saturatedFat.level).toBe('green');
    expect(green.sugars.level).toBe('green');
    expect(green.salt.level).toBe('green');

    const yellow = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 200,
          fatG: 17.5,
          saturatedFatG: 5.0,
          sugarsG: 22.5,
          saltG: 1.5,
          proteinG: 2,
        },
      }),
      'general',
    );
    expect(yellow.fat.level).toBe('yellow');
    expect(yellow.saturatedFat.level).toBe('yellow');
    expect(yellow.sugars.level).toBe('yellow');
    expect(yellow.salt.level).toBe('yellow');

    const red = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 250,
          fatG: 17.6,
          saturatedFatG: 5.1,
          sugarsG: 22.6,
          saltG: 1.6,
          proteinG: 2,
        },
      }),
      'general',
    );
    expect(red.fat.level).toBe('red');
    expect(red.saturatedFat.level).toBe('red');
    expect(red.sugars.level).toBe('red');
    expect(red.salt.level).toBe('red');
  });

  it('evaluates beverage boundaries per 100 ml', () => {
    const lights = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 45,
          fatG: 1.5,
          saturatedFatG: 0.8,
          sugarsG: 11.3,
          saltG: 0.75,
          proteinG: 0,
        },
      }),
      'beverage',
    );
    expect(lights.fat.level).toBe('green');
    expect(lights.saturatedFat.level).toBe('yellow');
    expect(lights.sugars.level).toBe('red');
    expect(lights.salt.level).toBe('yellow');
  });

  it('triggers UK FSA per-portion Red override when serving > 150 ml beverage exceeds 27 g sugar', () => {
    const lights = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 42,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 10.0,
          saltG: 0.05,
          proteinG: 0,
        },
      }),
      'beverage',
      300, // 300 ml * 10 g/100ml = 30 g sugar (> 27 g Red cap), even though 10 g/100ml is yellow!
    );
    expect(lights.sugars.perServing).toBe(30);
    expect(lights.sugars.level).toBe('red');
  });

  it('computes perServing and Indian FSSAI % daily reference intake', () => {
    const lights = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 100,
          fatG: 13.4,
          saturatedFatG: 4.4,
          sugarsG: 10.0,
          saltG: 1.0,
          proteinG: 2,
        },
      }),
      'general',
      50,
    );
    expect(lights.fat.perServing).toBe(6.7);
    expect(lights.fat.pctDaily).toBe(10); // 6.7 / 67
    expect(lights.saturatedFat.pctDaily).toBe(10); // 2.2 / 22
    expect(lights.sugars.pctDaily).toBe(10); // 5.0 / 50
    expect(lights.salt.pctDaily).toBe(10); // 0.5 / 5
  });
});

describe('estimateNova', () => {
  it('prefers Open Food Facts novaGroup while still listing detected triggers', () => {
    const nova = estimateNova('Sugar, Palm Oil, Emulsifier (INS 322), Artificial Flavour', 3);
    expect(nova.group).toBe(3);
    expect(nova.source).toBe('openfoodfacts');
    expect(nova.triggers.length).toBeGreaterThan(0);
  });

  it('classifies whole food without additives as NOVA 1', () => {
    const nova = estimateNova('100% Wholegrain Rolled Oats');
    expect(nova.group).toBe(1);
    expect(nova.source).toBe('estimated');
    expect(nova.triggers).toEqual([]);
  });

  it('classifies pure culinary oils/ghee/sugar as NOVA 2', () => {
    expect(estimateNova('Extra Virgin Olive Oil').group).toBe(2);
    expect(estimateNova('Milk Fat').group).toBe(2);
    expect(estimateNova('Desi Ghee').group).toBe(2);
  });

  it('classifies foods with culinary salt/sugar/oil and no industrial additives as NOVA 3', () => {
    expect(estimateNova('Peanuts (98%), Iodized Salt').group).toBe(3);
    expect(estimateNova('Potatoes (62%), Palmolein Oil, Salt').group).toBe(3);
  });

  it('classifies ultra-processed markers as NOVA 4 and reports exact triggers', () => {
    const nova = estimateNova('Wheat Flour, Maltodextrin, INS 471, TBHQ, Nature-Identical Flavour');
    expect(nova.group).toBe(4);
    expect(nova.triggers.some((t) => t.includes('Maltodextrin'))).toBe(true);
    expect(nova.triggers.some((t) => t.includes('Emulsifier'))).toBe(true);
    expect(nova.triggers.some((t) => t.includes('Added flavouring'))).toBe(true);
  });
});

describe('computeStars & adjustments', () => {
  it('applies NOVA 4 and high-concern additive penalties and clamps to [1.0, 5.0]', () => {
    const res = computeStars({
      nutriPoints: -1, // 4.5 base
      category: 'general',
      nova: { group: 4, source: 'estimated', triggers: ['Added flavouring (flavour)'] },
      highConcernAdditives: ['INS 102'],
    });
    expect(res.base).toBe(4.5);
    expect(res.adjusted).toBe(3.5);
    expect(res.adjustments).toHaveLength(2);
    expect(res.adjustments[0]?.delta).toBe(-0.5);
    expect(res.adjustments[1]?.delta).toBe(-0.5);

    const floorClamped = computeStars({
      nutriPoints: 22, // 1.0 base
      category: 'general',
      nova: { group: 4, source: 'estimated', triggers: ['Maltodextrin'] },
      highConcernAdditives: ['INS 250'],
    });
    expect(floorClamped.base).toBe(1.0);
    expect(floorClamped.adjusted).toBe(1.0);
  });

  it('adds a zero-delta note for artificial sweeteners in health-marketed products', () => {
    const res = computeStars({
      nutriPoints: 0,
      category: 'beverage',
      nova: {
        group: 4,
        source: 'estimated',
        triggers: ['Artificial / high-intensity sweetener (Sucralose)'],
      },
      ingredientsText: 'Water, Sucralose (INS 955)',
      claimsOnPack: ['Sugar Free', 'Healthy'],
    });
    expect(res.base).toBe(4.0);
    expect(res.adjusted).toBe(3.5);
    const sweetenerNote = res.adjustments.find((a) => a.delta === 0);
    expect(sweetenerNote).toBeDefined();
    expect(sweetenerNote?.label).toContain('sweetener');
  });

  it('supports custom configurable adjustment weights', () => {
    const customConfig: ScoringConfig = {
      ...DEFAULT_SCORING_CONFIG,
      adjustments: {
        ...DEFAULT_SCORING_CONFIG.adjustments,
        nova4Delta: -1.0,
      },
    };
    const res = computeStars({
      nutriPoints: 0,
      category: 'general',
      nova: { group: 4, source: 'estimated', triggers: ['Maltodextrin'] },
      config: customConfig,
    });
    expect(res.base).toBe(4.0);
    expect(res.adjusted).toBe(3.0);
  });
});

describe('scoreProduct — end-to-end contract, missing data & determinism', () => {
  it('handles zero-value solid product safely', () => {
    const result = scoreProduct({
      name: 'Zero Calorie Konjac Jelly',
      nutritionPer100g: {
        energyKcal: 0,
        fatG: 0,
        saturatedFatG: 0,
        sugarsG: 0,
        sodiumMg: 0,
        fiberG: 0,
        proteinG: 0,
      },
      ingredientsText: 'Water, Konjac',
    });
    expect(result.status).toBe('ok');
    expect(result.nutriScore.points).toBe(0);
    expect(result.nutriScore.grade).toBe('B');
    expect(result.methodVersion).toBe(METHOD_VERSION);
    expect(ScoreResultSchema.safeParse(result).success).toBe(true);
  });

  it('returns status incomplete and partial dataQuality when required nutrients are missing', () => {
    const result = scoreProduct({
      name: 'Incomplete Label Product',
      nutritionPer100g: {
        energyKcal: 300,
        fatG: 10,
      },
    });
    expect(result.status).toBe('incomplete');
    expect(result.dataQuality).toBe('partial');
    expect(result.missingFields).toEqual(['saturatedFatG', 'sugarsG', 'sodiumOrSalt', 'proteinG']);
    expect(ScoreResultSchema.safeParse(result).success).toBe(true);
  });

  it('is 100% deterministic across repeated calls', () => {
    const input = makeCompleteInput({
      servingSizeG: 30,
      ingredientsText: 'Rolled Oats, Sugar, Maltodextrin',
      claimsOnPack: ['Natural'],
    });
    const a = scoreProduct(input);
    const b = scoreProduct(input);
    expect(a).toEqual(b);
  });

  it('handles missing nutrition objects gracefully as incomplete', () => {
    const result = scoreProduct({ name: 'No Nutrition Label' });
    expect(result.status).toBe('incomplete');
    expect(result.missingFields).toHaveLength(6);
    expect(result.dataQuality).toBe('partial');
  });

  it('respects explicit verified dataQuality even when provided', () => {
    const result = scoreProduct(makeCompleteInput({ dataQuality: 'verified' }));
    expect(result.dataQuality).toBe('verified');
  });
});

describe('exhaustive threshold & edge-case coverage', () => {
  it('scores all 11 general energy kJ tiers from 0 to 10 points', () => {
    const bounds = [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350];
    bounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: bound,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      const aboveBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: bound + 0.1,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      expect(atBound.componentPoints.energy).toBe(idx);
      expect(aboveBound.componentPoints.energy).toBe(idx + 1);
    });
  });

  it('scores all 11 general sodium mg tiers from 0 to 10 points', () => {
    const bounds = [90, 180, 270, 360, 450, 540, 630, 720, 810, 900];
    bounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: bound,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      const aboveBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: bound + 0.5,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      expect(atBound.componentPoints.sodium).toBe(idx);
      expect(aboveBound.componentPoints.sodium).toBe(idx + 1);
    });
  });

  it('scores all 11 general saturated fat tiers from 0 to 10 points', () => {
    const bounds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    bounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: bound,
              saturatedFatG: bound,
              sugarsG: 0,
              sodiumMg: 0,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      const aboveBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: bound + 1,
              saturatedFatG: bound + 0.1,
              sugarsG: 0,
              sodiumMg: 0,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      expect(atBound.componentPoints.saturatedFat).toBe(idx);
      expect(aboveBound.componentPoints.saturatedFat).toBe(idx + 1);
    });
  });

  it('scores all 6 fiber and protein tiers from 0 to 5 points', () => {
    const fiberBounds = [0.9, 1.9, 2.8, 3.7, 4.7];
    fiberBounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              fiberG: bound,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      const aboveBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              fiberG: bound + 0.05,
              proteinG: 0,
            },
          }),
        ),
        'general',
      );
      expect(atBound.componentPoints.fiber).toBe(idx);
      expect(aboveBound.componentPoints.fiber).toBe(idx + 1);
    });

    const proteinBounds = [1.6, 3.2, 4.8, 6.4, 8.0];
    proteinBounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              fiberG: 0,
              proteinG: bound,
            },
          }),
        ),
        'general',
      );
      const aboveBound = computeNutriScore(
        normalizeNutrition(
          makeCompleteInput({
            nutritionPer100g: {
              energyKj: 0,
              fatG: 0,
              saturatedFatG: 0,
              sugarsG: 0,
              sodiumMg: 0,
              fiberG: 0,
              proteinG: bound + 0.05,
            },
          }),
        ),
        'general',
      );
      expect(atBound.componentPoints.protein).toBe(idx);
      expect(aboveBound.componentPoints.protein).toBe(idx + 1);
    });
  });

  it('scores all beverage sugar and energy steps accurately', () => {
    const sugarBounds = [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5];
    sugarBounds.forEach((bound, idx) => {
      const atBound = computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj: 0,
            fatG: 0,
            saturatedFatG: 0,
            sugarsG: bound,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
        'beverage',
      );
      expect(atBound.componentPoints.sugars).toBe(idx);
    });
    const overMaxSugar = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 0,
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 13.6,
          sodiumMg: 0,
          proteinG: 0,
        },
      }),
      'beverage',
    );
    expect(overMaxSugar.componentPoints.sugars).toBe(10);
  });

  it('excludes protein in beverages when N >= 11 and FVL < 10 pts', () => {
    const res = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 280, // 10
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 14, // 10 -> N = 20
          sodiumMg: 0,
          proteinG: 10, // 5 (blocked because FVL < 10)
        },
        fruitVegNutPct: 75, // 4 pts (< 10)
      }),
      'beverage',
    );
    expect(res.proteinCounted).toBe(false);
    expect(res.positive).toBe(4);
    expect(res.points).toBe(16);
    expect(res.grade).toBe('E');
  });

  it('includes protein in beverages when N >= 11 and FVL == 10 (>80%)', () => {
    const res = computeNutriScore(
      normalizeNutrition({
        nutritionPer100g: {
          energyKj: 190, // 7
          fatG: 0,
          saturatedFatG: 0,
          sugarsG: 9.5, // 7 -> N = 14
          sodiumMg: 0,
          proteinG: 2.0, // 1
        },
        fruitVegNutPct: 90, // 10 pts
      }),
      'beverage',
    );
    expect(res.proteinCounted).toBe(true);
    expect(res.positive).toBe(11);
    expect(res.points).toBe(3);
    expect(res.grade).toBe('C');
  });

  it('scores all added_fat SFA/total-fat ratio steps from 0 to 10', () => {
    const upperBounds = [10, 16, 22, 28, 34, 40, 46, 52, 58, 64];
    upperBounds.forEach((upper, idx) => {
      const justBelow = computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj: 3700,
            fatG: 100,
            saturatedFatG: upper - 0.1,
            sugarsG: 0,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
        'added_fat',
      );
      const exact = computeNutriScore(
        normalizeNutrition({
          nutritionPer100g: {
            energyKj: 3700,
            fatG: 100,
            saturatedFatG: upper,
            sugarsG: 0,
            sodiumMg: 0,
            proteinG: 0,
          },
        }),
        'added_fat',
      );
      expect(justBelow.componentPoints.saturatedFat).toBe(idx);
      expect(exact.componentPoints.saturatedFat).toBe(idx + 1);
    });
  });

  it('triggers UK FSA solid portion > 100 g Red overrides for fat, satFat, sugars, and salt', () => {
    const lights = computeTrafficLights(
      normalizeNutrition({
        nutritionPer100g: {
          energyKcal: 200,
          fatG: 12.0, // yellow per 100 g, 24 g per 200 g (>21 g Red)
          saturatedFatG: 3.5, // yellow per 100 g, 7 g per 200 g (>6 g Red)
          sugarsG: 15.0, // yellow per 100 g, 30 g per 200 g (>27 g Red)
          saltG: 1.0, // yellow per 100 g, 2 g per 200 g (>1.8 g Red)
          proteinG: 5,
        },
      }),
      'general',
      200,
    );
    expect(lights.fat.level).toBe('red');
    expect(lights.saturatedFat.level).toBe('red');
    expect(lights.sugars.level).toBe('red');
    expect(lights.salt.level).toBe('red');
  });

  it('generates deterministic pros and cons for high-fiber/low-sugar vs trans-fat/high-salt foods', () => {
    const healthy = scoreProduct({
      name: 'High Fiber Whole Oats',
      nutritionPer100g: {
        energyKcal: 360,
        fatG: 6,
        saturatedFatG: 1.0,
        sugarsG: 1.0,
        saltG: 0.05,
        fiberG: 10,
        proteinG: 12,
      },
      fruitVegNutPct: 0,
      ingredientsText: '100% Wholegrain Oats',
    });
    expect(healthy.pros.some((p) => p.includes('High fiber'))).toBe(true);
    expect(healthy.pros.some((p) => p.includes('High protein'))).toBe(true);
    expect(healthy.pros.some((p) => p.includes('Low sugar'))).toBe(true);
    expect(healthy.pros.some((p) => p.includes('Minimally processed'))).toBe(true);
    expect(healthy.cons).toEqual([]);

    const risky = scoreProduct({
      name: 'Fried Snack',
      nutritionPer100g: {
        energyKcal: 520,
        fatG: 30,
        saturatedFatG: 14,
        transFatG: 1.2,
        sugarsG: 25,
        saltG: 2.2,
        fiberG: 1,
        proteinG: 4,
      },
      ingredientsText: 'Refined Flour, Vanaspati, Sugar, Salt, Artificial Flavour',
    });
    expect(risky.cons.some((c) => c.includes('High sugar'))).toBe(true);
    expect(risky.cons.some((c) => c.includes('High saturated fat'))).toBe(true);
    expect(risky.cons.some((c) => c.includes('High total fat'))).toBe(true);
    expect(risky.cons.some((c) => c.includes('High salt'))).toBe(true);
    expect(risky.cons.some((c) => c.includes('trans fat'))).toBe(true);
    expect(risky.cons.some((c) => c.includes('Ultra-processed'))).toBe(true);
  });

  it('handles empty or missing ingredient text in estimateNova without throwing', () => {
    expect(estimateNova(undefined)).toEqual({ group: 1, source: 'estimated', triggers: [] });
    expect(estimateNova('   ')).toEqual({ group: 1, source: 'estimated', triggers: [] });
  });

  it('caps adjusted stars at maxStars 5.0', () => {
    const res = computeStars({
      nutriPoints: -10,
      category: 'general',
      nova: { group: 1, source: 'estimated', triggers: [] },
    });
    expect(res.base).toBe(5.0);
    expect(res.adjusted).toBe(5.0);
  });

  it('maps beverage star cut points accurately across B, C, D, E', () => {
    const starsFor = (pts: number) =>
      computeStars({
        nutriPoints: pts,
        category: 'beverage',
        nova: { group: 1, source: 'estimated', triggers: [] },
      }).base;
    expect(starsFor(0)).toBe(4.0);
    expect(starsFor(1)).toBe(3.5);
    expect(starsFor(3)).toBe(3.0);
    expect(starsFor(5)).toBe(2.5);
    expect(starsFor(7)).toBe(2.0);
    expect(starsFor(9)).toBe(1.5);
    expect(starsFor(10)).toBe(1.0);
  });

  it('scores added_fat grades differently for unsaturated oil vs saturated butter/ghee', () => {
    const mustardOil = scoreProduct({
      name: 'Mustard Oil',
      category: 'added_fat',
      nutritionPer100g: {
        energyKcal: 884,
        fatG: 100,
        saturatedFatG: 6.0, // 6% (<10% -> 0 pts)
        sugarsG: 0,
        sodiumMg: 0,
        proteinG: 0,
      },
      fruitVegNutPct: 0,
      ingredientsText: 'Mustard Oil',
    });
    const butter = scoreProduct({
      name: 'Salted Butter',
      category: 'added_fat',
      nutritionPer100g: {
        energyKcal: 717,
        fatG: 80,
        saturatedFatG: 52, // 65% (>=64% -> 10 pts)
        sugarsG: 0,
        saltG: 2.0, // 800 mg -> 8 pts
        proteinG: 0.5,
      },
      ingredientsText: 'Milk Fat, Common Salt',
    });
    expect(mustardOil.nutriScore.points).toBe(10);
    expect(mustardOil.nutriScore.grade).toBe('C');
    expect(butter.nutriScore.grade).toBe('E');
  });

  it('marks derivedFromServing false and incomplete when perServing lacks servingSizeG', () => {
    const norm = normalizeNutrition({
      nutritionPerServing: {
        energyKcal: 120,
        fatG: 5,
      },
    });
    expect(norm.derivedFromServing).toBe(false);
    expect(norm.missingFields).toHaveLength(6);
  });

  it('property test: scoreProduct is strictly deterministic and bounded across 100 generated inputs', () => {
    // Seeded LCG PRNG so the property sweep is 100% reproducible across CI runs.
    let seed = 20261212;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const categories = ['general', 'beverage', 'added_fat', 'cheese'] as const;
    const samplesIngs = [
      'Whole Oats, Almonds',
      'Refined Wheat Flour (Maida), Sugar, Palm Oil, Salt, E102, E322',
      'Carbonated Water, Sugar, Caffeine, Flavour',
      'Mustard Oil',
    ];

    for (let i = 0; i < 100; i += 1) {
      const cat = categories[i % categories.length]!;
      const fatG = Math.round(nextRand() * 45 * 10) / 10;
      const satFatG = Math.round(nextRand() * Math.min(fatG, 30) * 10) / 10;
      const input = {
        name: `Fixture-${i}`,
        category: cat,
        nutritionPer100g: {
          energyKcal: Math.round(nextRand() * 880),
          fatG,
          saturatedFatG: satFatG,
          sugarsG: Math.round(nextRand() * 60 * 10) / 10,
          saltG: Math.round(nextRand() * 4 * 100) / 100,
          fiberG: Math.round(nextRand() * 15 * 10) / 10,
          proteinG: Math.round(nextRand() * 35 * 10) / 10,
        },
        fruitVegNutPct: Math.round(nextRand() * 100),
        ingredientsText: samplesIngs[i % samplesIngs.length]!,
        highConcernAdditives: i % 5 === 0 ? ['Tartrazine'] : [],
      };

      const first = scoreProduct(input);
      const second = scoreProduct(input);

      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(first.stars.adjusted).toBeGreaterThanOrEqual(1);
      expect(first.stars.adjusted).toBeLessThanOrEqual(5);
      expect(['A', 'B', 'C', 'D', 'E']).toContain(first.nutriScore.grade);
      for (const light of Object.values(first.trafficLights)) {
        expect(['green', 'yellow', 'red']).toContain(light.level);
      }
    }
  });
});
