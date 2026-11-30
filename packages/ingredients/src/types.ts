import type {
  AdditiveEntry,
  FatAliasEntry,
  IngredientEntry,
  SugarAliasEntry,
} from '@truelabel/schemas';

export interface IngredientKnowledgeBase {
  additives: AdditiveEntry[];
  ingredients: IngredientEntry[];
  sugarAliases: SugarAliasEntry[];
  fatAliases: FatAliasEntry[];
}

export interface ParsedIngredient {
  rank: number;
  raw: string;
  normalized: string;
  canonicalName?: string;
  percentage?: number;
  insCodes: string[];
  subIngredients: ParsedIngredient[];
  matchedAdditive?: AdditiveEntry;
  matchedIngredient?: IngredientEntry;
  allergens: string[];
  flags: string[];
}

export interface HiddenSugarMatch {
  canonical: string;
  matchedText: string;
  rank: number;
  type: SugarAliasEntry['type'];
  note: string;
}

export interface HiddenSugarReport {
  found: HiddenSugarMatch[];
  distinctCount: number;
  sugarInTopTwo: boolean;
  sugarSplittingWarning: boolean;
  warnings: string[];
}

export interface HiddenFatMatch {
  canonical: string;
  matchedText: string;
  rank: number;
  flag: FatAliasEntry['flag'];
  transFatRisk: boolean;
  note: string;
}

export interface HiddenFatReport {
  found: HiddenFatMatch[];
  hasPalmOil: boolean;
  hasUnspecifiedVegetableOil: boolean;
  hasTransFatRisk: boolean;
  warnings: string[];
}

export interface IngredientAnalysisResult {
  rawText: string;
  ingredients: ParsedIngredient[];
  mayContainAllergens: string[];
  matchedAdditives: AdditiveEntry[];
  highConcernAdditives: string[];
  sugarReport: HiddenSugarReport;
  fatReport: HiddenFatReport;
  allergens: string[];
  warnings: string[];
}
