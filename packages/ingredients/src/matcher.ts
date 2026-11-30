import type { AdditiveEntry, IngredientEntry } from '@truelabel/schemas';
import { normalizeIngredientText } from './parser.js';
import type { IngredientKnowledgeBase, ParsedIngredient } from './types.js';

export interface KbIndex {
  additivesByIns: Map<string, AdditiveEntry>;
  additivesByAlias: Array<{ alias: string; entry: AdditiveEntry }>;
  ingredientsByAlias: Array<{ alias: string; entry: IngredientEntry }>;
}

function normalizeKey(value: string): string {
  return normalizeIngredientText(value).replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesPhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  // Use word-boundary matching for Latin phrases, substring for non-ASCII scripts
  if (/[^\x20-\x7E]/.test(needle)) {
    return haystack.includes(needle);
  }
  const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}(?=$|[^a-z0-9])`, 'i');
  return regex.test(haystack);
}

/**
 * Builds an indexed lookup structure over additives and common ingredients,
 * sorting aliases longest-first so specific terms match before generic stems.
 */
export function buildKbIndex(kb: IngredientKnowledgeBase): KbIndex {
  const additivesByIns = new Map<string, AdditiveEntry>();
  const additivesByAlias: Array<{ alias: string; entry: AdditiveEntry }> = [];
  const ingredientsByAlias: Array<{ alias: string; entry: IngredientEntry }> = [];

  for (const additive of kb.additives) {
    const insKey = additive.ins.toLowerCase().replace(/\s+/g, '');
    additivesByIns.set(insKey, additive);
    const baseIns = insKey.replace(/\([ivx]+\)|[a-f]$/, '');
    if (baseIns && !additivesByIns.has(baseIns)) {
      additivesByIns.set(baseIns, additive);
    }
    if (additive.e_number) {
      additivesByIns.set(additive.e_number.toLowerCase().replace(/\s+/g, ''), additive);
    }

    const terms = new Set([additive.name, ...additive.aliases]);
    for (const term of terms) {
      const normalized = normalizeKey(term);
      if (normalized) {
        additivesByAlias.push({ alias: normalized, entry: additive });
      }
    }
  }

  for (const ingredient of kb.ingredients) {
    const terms = new Set([ingredient.canonical_name, ...ingredient.aliases]);
    for (const term of terms) {
      const normalized = normalizeKey(term);
      if (normalized) {
        ingredientsByAlias.push({ alias: normalized, entry: ingredient });
      }
    }
  }

  additivesByAlias.sort((a, b) => b.alias.length - a.alias.length);
  ingredientsByAlias.sort((a, b) => b.alias.length - a.alias.length);

  return {
    additivesByIns,
    additivesByAlias,
    ingredientsByAlias,
  };
}

function findAdditiveForNode(node: ParsedIngredient, index: KbIndex): AdditiveEntry | undefined {
  for (const code of node.insCodes) {
    const clean = code.toLowerCase().replace(/\s+/g, '');
    const exact = index.additivesByIns.get(clean);
    if (exact) return exact;
    const base = clean.replace(/\([ivx]+\)|[a-f]$/, '');
    const fallback = index.additivesByIns.get(base);
    if (fallback) return fallback;
  }

  const rawNorm = normalizeKey(node.raw);
  for (const { alias, entry } of index.additivesByAlias) {
    if (matchesPhrase(node.normalized, alias) || matchesPhrase(rawNorm, alias)) {
      return entry;
    }
  }

  return undefined;
}

function findIngredientForNode(
  node: ParsedIngredient,
  index: KbIndex,
): IngredientEntry | undefined {
  const rawNorm = normalizeKey(node.raw);
  // Check exact normalized match first, then phrase match (longest alias first)
  for (const { alias, entry } of index.ingredientsByAlias) {
    if (node.normalized === alias || rawNorm === alias) {
      return entry;
    }
  }
  for (const { alias, entry } of index.ingredientsByAlias) {
    if (matchesPhrase(node.normalized, alias) || matchesPhrase(rawNorm, alias)) {
      return entry;
    }
  }
  return undefined;
}

/**
 * Recursively annotates parsed ingredients against the additive and ingredient KBs.
 */
export function matchIngredientsWithKb(
  ingredients: ParsedIngredient[],
  index: KbIndex,
): ParsedIngredient[] {
  return ingredients.map((node) => {
    const subIngredients = matchIngredientsWithKb(node.subIngredients, index);
    const matchedAdditive = findAdditiveForNode(node, index);
    const matchedIngredient = findIngredientForNode(node, index);

    const allergens = new Set<string>(node.allergens);
    const flags = new Set<string>(node.flags);

    if (matchedIngredient) {
      for (const a of matchedIngredient.allergen_tags) allergens.add(a);
      for (const f of matchedIngredient.dietary_flags) flags.add(f);
    }

    if (matchedAdditive) {
      if (matchedAdditive.ins === '223') allergens.add('sulphites');
      if (matchedAdditive.ins === '322' && /\bsoy\b|\bsoya\b/i.test(node.raw)) {
        allergens.add('soy');
      }
      if (matchedAdditive.concern_level === 'high') {
        flags.add('high_concern_additive');
      }
    }

    for (const sub of subIngredients) {
      for (const a of sub.allergens) allergens.add(a);
      for (const f of sub.flags) flags.add(f);
    }

    const canonicalName =
      matchedIngredient?.canonical_name ?? matchedAdditive?.name ?? node.canonicalName;

    return {
      ...node,
      ...(canonicalName ? { canonicalName } : {}),
      ...(matchedAdditive ? { matchedAdditive } : {}),
      ...(matchedIngredient ? { matchedIngredient } : {}),
      subIngredients,
      allergens: Array.from(allergens),
      flags: Array.from(flags),
    };
  });
}
