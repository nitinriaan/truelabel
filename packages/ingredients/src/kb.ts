import {
  AdditivesKbSchema,
  FatAliasesKbSchema,
  IngredientsKbSchema,
  SugarAliasesKbSchema,
} from '@truelabel/schemas';
import type { IngredientKnowledgeBase } from './types.js';

export interface KbValidationResult {
  valid: boolean;
  errors: string[];
  counts: {
    additives: number;
    ingredients: number;
    sugarAliases: number;
    fatAliases: number;
  };
}

/**
 * Validates all four KB datasets against Zod schemas, source citation rules,
 * `last_reviewed` dates, and unique identifiers.
 */
export function validateKnowledgeBase(raw: unknown): KbValidationResult {
  const errors: string[] = [];
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;

  const additivesRes = AdditivesKbSchema.safeParse(obj.additives);
  if (!additivesRes.success) {
    errors.push(
      `additives.json: ${additivesRes.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }

  const ingredientsRes = IngredientsKbSchema.safeParse(obj.ingredients);
  if (!ingredientsRes.success) {
    errors.push(
      `ingredients.json: ${ingredientsRes.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }

  const sugarRes = SugarAliasesKbSchema.safeParse(obj.sugarAliases);
  if (!sugarRes.success) {
    errors.push(
      `sugar_aliases.json: ${sugarRes.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }

  const fatRes = FatAliasesKbSchema.safeParse(obj.fatAliases);
  if (!fatRes.success) {
    errors.push(
      `fat_aliases.json: ${fatRes.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }

  if (additivesRes.success) {
    const seenIns = new Set<string>();
    for (const entry of additivesRes.data) {
      const key = entry.ins.toLowerCase();
      if (seenIns.has(key)) {
        errors.push(`Duplicate additive INS code: ${entry.ins}`);
      }
      seenIns.add(key);
    }
  }

  if (ingredientsRes.success) {
    const seenIds = new Set<string>();
    for (const entry of ingredientsRes.data) {
      if (seenIds.has(entry.id)) {
        errors.push(`Duplicate ingredient id: ${entry.id}`);
      }
      seenIds.add(entry.id);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    counts: {
      additives: additivesRes.success ? additivesRes.data.length : 0,
      ingredients: ingredientsRes.success ? ingredientsRes.data.length : 0,
      sugarAliases: sugarRes.success ? sugarRes.data.length : 0,
      fatAliases: fatRes.success ? fatRes.data.length : 0,
    },
  };
}

export function assertValidKnowledgeBase(raw: unknown): IngredientKnowledgeBase {
  const result = validateKnowledgeBase(raw);
  if (!result.valid) {
    throw new Error(`Knowledge base validation failed:\n${result.errors.join('\n')}`);
  }
  return raw as IngredientKnowledgeBase;
}
