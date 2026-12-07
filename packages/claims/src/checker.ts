import type { IngredientAnalysisResult } from '@truelabel/ingredients';
import type {
  ClaimCheckResult,
  ClaimFlag,
  ClaimPassedCheck,
  ClaimRule,
  NutritionPanel,
  ScoreResult,
  ScoringCategory,
} from '@truelabel/schemas';
import { normalizeNutrition, type NormalizedNutrition } from '@truelabel/scoring';

export interface ClaimCheckInput {
  productName?: string;
  claimsOnPack?: string[];
  category?: ScoringCategory;
  isBeverage?: boolean;
  isCondimentOrConcentrate?: boolean;
  servingSizeG?: number;
  fruitVegNutPct?: number;
  nutritionPer100g?: NutritionPanel;
  nutritionPerServing?: NutritionPanel;
  ingredientAnalysis?: IngredientAnalysisResult;
  scoreResult?: ScoreResult;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatchedPhrase(claims: string[], phrases: string[]): string | undefined {
  const sorted = [...phrases].sort((a, b) => b.length - a.length);
  for (const claim of claims) {
    for (const phrase of sorted) {
      const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(phrase)}(?=$|[^a-z0-9])`, 'i');
      if (regex.test(claim)) {
        return claim;
      }
    }
  }
  return undefined;
}

function makeFlag(
  rule: ClaimRule,
  matchedClaim: string,
  verdict: ClaimFlag['verdict'],
  message: string,
  evidence: string[],
): ClaimFlag {
  return {
    ruleId: rule.id,
    ruleName: rule.name,
    category: rule.category,
    matchedClaim,
    verdict,
    message,
    evidence,
    regulation: rule.regulation,
    sources: rule.sources,
  };
}

function isRefinedFlourId(id?: string): boolean {
  return (
    id === 'refined-wheat-flour' ||
    id === 'corn-starch' ||
    id === 'tapioca-starch' ||
    id === 'rice-flour'
  );
}

function isWholeGrainId(id?: string): boolean {
  return (
    id === 'whole-wheat-flour' ||
    id === 'rolled-oats' ||
    id === 'millet-flour' ||
    id === 'barley' ||
    id === 'quinoa'
  );
}

function evaluateMultigrain(
  rule: ClaimRule,
  matchedClaim: string,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (!analysis || analysis.ingredients.length === 0) return {};

  const first = analysis.ingredients[0];
  const grainIngredients = analysis.ingredients.filter(
    (ing) => ing.matchedIngredient?.category === 'grain_flour',
  );
  const refinedFirst = first && isRefinedFlourId(first.matchedIngredient?.id);
  const minSecondaryPct = rule.thresholds?.minSecondaryGrainPct ?? 10;

  if (refinedFirst) {
    const pctText = first.percentage !== undefined ? ` (${first.percentage}%)` : '';
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but ingredient #1 is refined wheat flour (maida)${pctText}`,
        [
          `Ingredient #1: ${first.raw}`,
          grainIngredients.length > 1
            ? `Other grain(s): ${grainIngredients
                .slice(1)
                .map((g) => g.raw)
                .join(', ')}`
            : 'No substantial secondary whole grains detected',
        ],
      ),
    };
  }

  const secondaryGrainsWithPct = grainIngredients
    .slice(1)
    .filter((g) => g.percentage !== undefined);
  if (secondaryGrainsWithPct.length > 0) {
    const totalSecondaryPct = secondaryGrainsWithPct.reduce(
      (sum, g) => sum + (g.percentage ?? 0),
      0,
    );
    if (totalSecondaryPct < minSecondaryPct) {
      return {
        flag: makeFlag(
          rule,
          matchedClaim,
          'misleading',
          `Claims "${matchedClaim}" but declared secondary grains total only ${totalSecondaryPct}%`,
          secondaryGrainsWithPct.map((g) => `${g.raw}`),
        ),
      };
    }
  }

  if (grainIngredients.length < 2) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Claims "${matchedClaim}" but fewer than two distinct grain flours were identified`,
        [
          `Identified grain ingredients: ${grainIngredients.map((g) => g.raw).join(', ') || 'none'}`,
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Contains multiple grains led by ${first?.raw ?? 'whole grain'}`,
    },
  };
}

function evaluateWholeWheat(
  rule: ClaimRule,
  matchedClaim: string,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (!analysis || analysis.ingredients.length === 0) return {};

  const first = analysis.ingredients[0];
  const maidaIdx = analysis.ingredients.findIndex(
    (ing) => ing.matchedIngredient?.id === 'refined-wheat-flour',
  );
  const wholeIdx = analysis.ingredients.findIndex((ing) =>
    isWholeGrainId(ing.matchedIngredient?.id),
  );

  if (maidaIdx === 0) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but ingredient #1 is refined wheat flour (maida)`,
        [`Ingredient #1: ${first?.raw ?? 'Refined wheat flour'}`],
      ),
    };
  }

  if (maidaIdx > -1 && (wholeIdx === -1 || maidaIdx < wholeIdx)) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but refined wheat flour (maida) appears before whole grain in the ingredient list`,
        [
          `Refined flour at position #${maidaIdx + 1}: ${analysis.ingredients[maidaIdx]?.raw ?? ''}`,
          wholeIdx > -1
            ? `Whole grain at position #${wholeIdx + 1}: ${analysis.ingredients[wholeIdx]?.raw ?? ''}`
            : 'No whole-grain flour matched in ingredient list',
        ],
      ),
    };
  }

  if (wholeIdx === -1) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Claims "${matchedClaim}" but no whole wheat/whole grain ingredient was matched`,
        [`Ingredient #1: ${first?.raw ?? 'unknown'}`],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Whole grain leads refined flours (${analysis.ingredients[wholeIdx]?.raw ?? ''})`,
    },
  };
}

function evaluateNoAddedSugar(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  const hiddenSugars = analysis?.sugarReport.found ?? [];
  const addedSugarsG = nutrition.addedSugarsG;
  const hasAddedSugarNutrition = addedSugarsG !== undefined && addedSugarsG > 0;

  if (hiddenSugars.length > 0 || hasAddedSugarNutrition) {
    const evidence: string[] = [];
    if (hiddenSugars.length > 0) {
      evidence.push(
        `Sugar ingredient(s) present: ${hiddenSugars.map((s) => `${s.matchedText} (${s.canonical})`).join(', ')}`,
      );
    }
    if (hasAddedSugarNutrition) {
      evidence.push(`Added sugars declared: ${addedSugarsG} g/100 ${isBeverage ? 'ml' : 'g'}`);
    }
    if (nutrition.presentFields.sugarsG) {
      evidence.push(`Total sugars: ${nutrition.sugarsG} g/100 ${isBeverage ? 'ml' : 'g'}`);
    }
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but contains ${hiddenSugars[0]?.canonical ?? 'added sugar'} (${nutrition.sugarsG} g total sugar/100 ${isBeverage ? 'ml' : 'g'})`,
        evidence,
      ),
    };
  }

  const highNaturalCutoff = isBeverage
    ? (rule.thresholds?.highNaturalSugarBeverageG ?? 5)
    : (rule.thresholds?.highNaturalSugarSolidG ?? 10);
  if (nutrition.presentFields.sugarsG && nutrition.sugarsG > highNaturalCutoff) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `No added sugar detected, but still contains ${nutrition.sugarsG} g naturally occurring sugars per 100 ${isBeverage ? 'ml' : 'g'}`,
        [`Total sugars: ${nutrition.sugarsG} g/100 ${isBeverage ? 'ml' : 'g'}`],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: 'No added sugar ingredients or added sugars detected',
    },
  };
}

function evaluateSugarFree(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  const maxSugars = rule.thresholds?.maxSugarsPer100 ?? 0.5;
  const unit = isBeverage ? 'ml' : 'g';

  if (nutrition.presentFields.sugarsG && nutrition.sugarsG > maxSugars) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but contains ${nutrition.sugarsG} g sugar/100 ${unit} (FSSAI limit is <= ${maxSugars} g)`,
        [`Total sugars: ${nutrition.sugarsG} g/100 ${unit} (limit: ${maxSugars} g)`],
      ),
    };
  }

  const sweeteners = (analysis?.matchedAdditives ?? []).filter((a) => a.category === 'sweetener');
  if (sweeteners.length > 0) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Meets sugar threshold (<= ${maxSugars} g/100 ${unit}), sweetened with ${sweeteners.map((s) => `${s.name} (INS ${s.ins})`).join(', ')}`,
        [
          `Total sugars: ${nutrition.sugarsG} g/100 ${unit}`,
          `Non-sugar sweetener(s): ${sweeteners.map((s) => `${s.name} (INS ${s.ins})`).join(', ')}`,
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Sugars ${nutrition.sugarsG} g/100 ${unit} (within FSSAI <= ${maxSugars} g limit)`,
    },
  };
}

function evaluateRealFruit(
  rule: ClaimRule,
  matchedClaim: string,
  input: ClaimCheckInput,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  const analysis = input.ingredientAnalysis;
  const fruitIngredients = (analysis?.ingredients ?? []).filter(
    (ing) => ing.matchedIngredient?.category === 'fruit_veg',
  );
  const fruitPct =
    input.fruitVegNutPct ?? fruitIngredients.reduce((sum, item) => sum + (item.percentage ?? 0), 0);

  const veryLow = rule.thresholds?.veryLowFruitPct ?? 10;
  const low = rule.thresholds?.lowFruitPct ?? 20;

  if (
    fruitPct === 0 &&
    input.fruitVegNutPct === undefined &&
    fruitIngredients.length === 0 &&
    analysis &&
    analysis.ingredients.length > 0
  ) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but no fruit ingredient was found in the ingredient list`,
        [
          `Ingredients listed: ${analysis.ingredients
            .map((i) => i.raw)
            .slice(0, 5)
            .join(', ')}`,
        ],
      ),
    };
  }

  if (fruitPct > 0 && fruitPct < veryLow) {
    const unit = isBeverage ? 'ml' : 'g';
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but contains only ${fruitPct}% fruit`,
        [
          `Declared fruit content: ${fruitPct}%`,
          ...(nutrition.presentFields.sugarsG
            ? [`Total sugars: ${nutrition.sugarsG} g/100 ${unit}`]
            : []),
        ],
      ),
    };
  }

  if (fruitPct >= veryLow && fruitPct < low) {
    const unit = isBeverage ? 'ml' : 'g';
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Contains ${fruitPct}% fruit; remaining bulk is typically water and sugar (${nutrition.sugarsG} g/100 ${unit})`,
        [
          `Declared fruit content: ${fruitPct}%`,
          `Total sugars: ${nutrition.sugarsG} g/100 ${unit}`,
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Contains ${fruitPct}% fruit/vegetable ingredient content`,
    },
  };
}

function evaluateNaturalPure(
  rule: ClaimRule,
  matchedClaim: string,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (!analysis || analysis.ingredients.length === 0) return {};

  const nonNaturalAdditives = analysis.matchedAdditives.filter(
    (a) =>
      a.category === 'colour' ||
      a.category === 'preservative' ||
      a.category === 'sweetener' ||
      a.category === 'antioxidant' ||
      a.category === 'emulsifier' ||
      a.category === 'flavour_enhancer',
  );
  const upfIngredients = analysis.ingredients.filter(
    (ing) => ing.matchedIngredient?.processing_level === 'ultra_processed_marker',
  );

  if (nonNaturalAdditives.length > 0 || upfIngredients.length > 0) {
    const firstAdditive = nonNaturalAdditives[0];
    const evidence: string[] = [];
    if (nonNaturalAdditives.length > 0) {
      evidence.push(
        `Additives found: ${nonNaturalAdditives.map((a) => `${a.name} (INS ${a.ins})`).join(', ')}`,
      );
    }
    if (upfIngredients.length > 0) {
      evidence.push(`Ultra-processed markers: ${upfIngredients.map((u) => u.raw).join(', ')}`);
    }

    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        firstAdditive
          ? `Labelled "${matchedClaim}" but contains ${firstAdditive.name} (INS ${firstAdditive.ins})`
          : `Labelled "${matchedClaim}" but contains ultra-processed additives/flavourings`,
        evidence,
      ),
    };
  }

  const isPureClaim = /\bpure\b/i.test(matchedClaim);
  if (isPureClaim && analysis.ingredients.length > 1) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Claims "${matchedClaim}" on a multi-ingredient product (${analysis.ingredients.length} ingredients)`,
        [`Ingredients: ${analysis.ingredients.map((i) => i.raw).join(', ')}`],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: 'No synthetic additives or artificial flavourings detected',
    },
  };
}

function evaluateProtein(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
  isHighProtein: boolean,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (!nutrition.presentFields.proteinG) return {};

  const unit = isBeverage ? 'ml' : 'g';
  const minPer100 = isBeverage
    ? (rule.thresholds?.minLiquidPer100ml ?? (isHighProtein ? 5.4 : 2.7))
    : (rule.thresholds?.minSolidPer100g ?? (isHighProtein ? 10.8 : 5.4));
  const minPer100Kcal = rule.thresholds?.minPer100Kcal ?? (isHighProtein ? 5.4 : 2.7);

  const proteinPer100Kcal =
    nutrition.energyKcal > 0 ? (nutrition.proteinG / nutrition.energyKcal) * 100 : 0;

  const passesAbsolute = nutrition.proteinG >= minPer100;
  const passesPerKcal = nutrition.energyKcal > 0 && proteinPer100Kcal >= minPer100Kcal;

  if (!passesAbsolute && !passesPerKcal) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" with only ${nutrition.proteinG} g protein/100 ${unit} (FSSAI threshold >= ${minPer100} g/100 ${unit} or >= ${minPer100Kcal} g/100 kcal)`,
        [
          `Protein: ${nutrition.proteinG} g/100 ${unit} (required >= ${minPer100} g)`,
          ...(nutrition.energyKcal > 0
            ? [
                `Protein density: ${Math.round(proteinPer100Kcal * 10) / 10} g/100 kcal (required >= ${minPer100Kcal} g)`,
              ]
            : []),
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Meets FSSAI protein threshold (${nutrition.proteinG} g/100 ${unit})`,
    },
  };
}

function evaluateLowFat(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (!nutrition.presentFields.fatG) return {};

  const unit = isBeverage ? 'ml' : 'g';
  const isFatFree = /\b(fat[\s-]*free|zero fat)\b/i.test(matchedClaim);
  const maxFat = isFatFree
    ? (rule.thresholds?.maxFatFreeG ?? 0.5)
    : isBeverage
      ? (rule.thresholds?.maxLowFatLiquidG ?? 1.5)
      : (rule.thresholds?.maxLowFatSolidG ?? 3.0);

  if (nutrition.fatG > maxFat) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" but contains ${nutrition.fatG} g fat/100 ${unit} (FSSAI limit <= ${maxFat} g)`,
        [`Total fat: ${nutrition.fatG} g/100 ${unit} (limit: ${maxFat} g)`],
      ),
    };
  }

  const sugarCap = isBeverage
    ? (rule.thresholds?.sugarCompensationLiquidG ?? 7.5)
    : (rule.thresholds?.sugarCompensationSolidG ?? 15.0);
  if (nutrition.presentFields.sugarsG && nutrition.sugarsG > sugarCap) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Low fat (${nutrition.fatG} g/100 ${unit}) but high sugar (${nutrition.sugarsG} g/100 ${unit})`,
        [
          `Total fat: ${nutrition.fatG} g/100 ${unit}`,
          `Total sugars: ${nutrition.sugarsG} g/100 ${unit}`,
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `Meets FSSAI ${isFatFree ? 'fat-free' : 'low-fat'} limit (${nutrition.fatG} g/100 ${unit})`,
    },
  };
}

function evaluateLightDiet(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
  analysis?: IngredientAnalysisResult,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  const unit = isBeverage ? 'ml' : 'g';
  const isLowCalorie = /\blow[\s-]*calorie\b/i.test(matchedClaim);
  const maxKcal = isBeverage
    ? (rule.thresholds?.maxLowCalorieLiquidKcal ?? 20)
    : (rule.thresholds?.maxLowCalorieSolidKcal ?? 40);

  if (isLowCalorie && nutrition.presentFields.energy && nutrition.energyKcal > maxKcal) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'misleading',
        `Claims "${matchedClaim}" with ${Math.round(nutrition.energyKcal)} kcal/100 ${unit} (FSSAI limit <= ${maxKcal} kcal)`,
        [`Energy: ${Math.round(nutrition.energyKcal)} kcal/100 ${unit} (limit: ${maxKcal} kcal)`],
      ),
    };
  }

  const highSugarCap = isBeverage
    ? (rule.thresholds?.highSugarLiquidG ?? 7.5)
    : (rule.thresholds?.highSugarSolidG ?? 15.0);
  if (nutrition.presentFields.sugarsG && nutrition.sugarsG > highSugarCap) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Marketed as "${matchedClaim}" but high in sugar (${nutrition.sugarsG} g/100 ${unit})`,
        [`Total sugars: ${nutrition.sugarsG} g/100 ${unit}`],
      ),
    };
  }

  const highFatCap = isBeverage ? 8.75 : (rule.thresholds?.highFatSolidG ?? 17.5);
  if (nutrition.presentFields.fatG && nutrition.fatG > highFatCap) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Marketed as "${matchedClaim}" while still high in fat (${nutrition.fatG} g/100 ${unit})`,
        [`Total fat: ${nutrition.fatG} g/100 ${unit}`],
      ),
    };
  }

  const sweeteners = (analysis?.matchedAdditives ?? []).filter((a) => a.category === 'sweetener');
  if (sweeteners.length > 0) {
    return {
      flag: makeFlag(
        rule,
        matchedClaim,
        'caution',
        `Marketed as "${matchedClaim}" and contains non-sugar sweetener(s): ${sweeteners.map((s) => s.name).join(', ')}`,
        [`Sweetener(s): ${sweeteners.map((s) => `${s.name} (INS ${s.ins})`).join(', ')}`],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim,
      message: `No sugar or fat compensation detected for "${matchedClaim}"`,
    },
  };
}

function evaluateMarketingBuzzword(
  rule: ClaimRule,
  matchedClaim: string,
  nutrition: NormalizedNutrition,
  isBeverage: boolean,
  scoreResult?: ScoreResult,
): { flag?: ClaimFlag } {
  const unit = isBeverage ? 'ml' : 'g';
  const evidence: string[] = [
    `"${matchedClaim}" is a general marketing term without a standalone nutritional quality threshold under FSSAI Reg. 8/10`,
  ];

  const sugarCutoff = isBeverage
    ? (rule.thresholds?.highSugarLiquidG ?? 7.5)
    : (rule.thresholds?.highSugarSolidG ?? 15.0);
  if (nutrition.presentFields.sugarsG && nutrition.sugarsG > sugarCutoff) {
    evidence.push(`High sugar: ${nutrition.sugarsG} g/100 ${unit}`);
  }
  if (
    nutrition.presentFields.saltOrSodium &&
    nutrition.sodiumMg > (rule.thresholds?.highSodiumMg ?? 500)
  ) {
    evidence.push(`High sodium: ${nutrition.sodiumMg} mg/100 ${unit}`);
  }
  if (
    scoreResult &&
    (scoreResult.nutriScore.grade === 'D' || scoreResult.nutriScore.grade === 'E')
  ) {
    evidence.push(
      `Nutri-Score Grade ${scoreResult.nutriScore.grade} (${scoreResult.stars.adjusted}★)`,
    );
  }

  return {
    flag: makeFlag(
      rule,
      matchedClaim,
      'unverified_marketing',
      `Marketing term "${matchedClaim}" has no standalone nutritional standard`,
      evidence,
    ),
  };
}

function evaluateTinyServingSize(
  rule: ClaimRule,
  input: ClaimCheckInput,
  nutrition: NormalizedNutrition,
  category: ScoringCategory,
): { flag?: ClaimFlag; passed?: ClaimPassedCheck } {
  if (
    input.servingSizeG === undefined ||
    category === 'added_fat' ||
    category === 'cheese' ||
    input.isCondimentOrConcentrate
  ) {
    return {};
  }

  const isBeverage = category === 'beverage';
  const minRealistic = isBeverage
    ? (rule.thresholds?.minRealisticBeverageServingMl ?? 150)
    : (rule.thresholds?.minRealisticSolidServingG ?? 20);
  const typical = isBeverage
    ? (rule.thresholds?.typicalBeverageServingMl ?? 250)
    : (rule.thresholds?.typicalSolidServingG ?? 35);
  const unit = isBeverage ? 'ml' : 'g';

  if (input.servingSizeG < minRealistic) {
    const perServeSugar = nutrition.presentFields.sugarsG
      ? Math.round((nutrition.sugarsG * input.servingSizeG) / 10) / 10
      : undefined;
    const typicalSugar = nutrition.presentFields.sugarsG
      ? Math.round((nutrition.sugarsG * typical) / 10) / 10
      : undefined;

    return {
      flag: makeFlag(
        rule,
        `Serving size: ${input.servingSizeG} ${unit}`,
        'caution',
        `Label shows values for ${input.servingSizeG} ${unit}, while a realistic portion is ~${typical} ${unit}`,
        [
          `Declared serving size: ${input.servingSizeG} ${unit}`,
          ...(perServeSugar !== undefined && typicalSugar !== undefined
            ? [
                `Sugar per declared serve: ${perServeSugar} g vs. ${typicalSugar} g in a ${typical} ${unit} portion`,
              ]
            : []),
        ],
      ),
    };
  }

  return {
    passed: {
      ruleId: rule.id,
      matchedClaim: `Serving size: ${input.servingSizeG} ${unit}`,
      message: `Serving size (${input.servingSizeG} ${unit}) is realistic`,
    },
  };
}

/**
 * Evaluates front-of-pack claims and serving-size disclosures deterministically
 * against curated FSSAI claim rules (`data/claims_rules.json`), returning concrete
 * product-level evidence for every flag.
 */
export function checkClaims(input: ClaimCheckInput, rules: ClaimRule[]): ClaimCheckResult {
  const category: ScoringCategory = input.category ?? (input.isBeverage ? 'beverage' : 'general');
  const isBeverage = category === 'beverage';

  const normalized = normalizeNutrition({
    category,
    isBeverage,
    servingSizeG: input.servingSizeG,
    nutritionPer100g: input.nutritionPer100g,
    nutritionPerServing: input.nutritionPerServing,
    fruitVegNutPct: input.fruitVegNutPct,
  });

  const claimStrings = Array.from(
    new Set([
      ...(input.claimsOnPack ?? []).map((c) => c.trim()).filter(Boolean),
      ...(input.productName ? [input.productName.trim()] : []),
    ]),
  );

  const flags: ClaimFlag[] = [];
  const passedChecks: ClaimPassedCheck[] = [];

  const highProteinRule = rules.find((r) => r.check_type === 'high_protein');
  const highProteinMatchedClaim = highProteinRule
    ? findMatchedPhrase(claimStrings, highProteinRule.trigger_phrases)
    : undefined;

  for (const rule of rules) {
    if (rule.check_type === 'tiny_serving_size') {
      const outcome = evaluateTinyServingSize(rule, input, normalized, category);
      if (outcome.flag) flags.push(outcome.flag);
      if (outcome.passed) passedChecks.push(outcome.passed);
      continue;
    }

    const matchedClaim = findMatchedPhrase(claimStrings, rule.trigger_phrases);
    if (!matchedClaim) continue;

    // Avoid firing generic "source of protein" when the same phrase already triggered "high protein".
    if (
      rule.check_type === 'source_of_protein' &&
      highProteinMatchedClaim &&
      matchedClaim === highProteinMatchedClaim
    ) {
      continue;
    }

    switch (rule.check_type) {
      case 'multigrain_refined_first': {
        const res = evaluateMultigrain(rule, matchedClaim, input.ingredientAnalysis);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'whole_wheat_maida': {
        const res = evaluateWholeWheat(rule, matchedClaim, input.ingredientAnalysis);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'no_added_sugar': {
        const res = evaluateNoAddedSugar(
          rule,
          matchedClaim,
          normalized,
          isBeverage,
          input.ingredientAnalysis,
        );
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'sugar_free': {
        const res = evaluateSugarFree(
          rule,
          matchedClaim,
          normalized,
          isBeverage,
          input.ingredientAnalysis,
        );
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'real_fruit': {
        const res = evaluateRealFruit(rule, matchedClaim, input, normalized, isBeverage);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'natural_pure': {
        const res = evaluateNaturalPure(rule, matchedClaim, input.ingredientAnalysis);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'high_protein': {
        const res = evaluateProtein(rule, matchedClaim, normalized, isBeverage, true);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'source_of_protein': {
        const res = evaluateProtein(rule, matchedClaim, normalized, isBeverage, false);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'low_fat': {
        const res = evaluateLowFat(rule, matchedClaim, normalized, isBeverage);
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'light_diet': {
        const res = evaluateLightDiet(
          rule,
          matchedClaim,
          normalized,
          isBeverage,
          input.ingredientAnalysis,
        );
        if (res.flag) flags.push(res.flag);
        if (res.passed) passedChecks.push(res.passed);
        break;
      }
      case 'marketing_healthy_immunity_energy': {
        const res = evaluateMarketingBuzzword(
          rule,
          matchedClaim,
          normalized,
          isBeverage,
          input.scoreResult,
        );
        if (res.flag) flags.push(res.flag);
        break;
      }
    }
  }

  return {
    checkedClaims: claimStrings,
    flags,
    passedChecks,
  };
}
