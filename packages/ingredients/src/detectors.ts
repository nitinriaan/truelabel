import type { FatAliasEntry, SugarAliasEntry } from '@truelabel/schemas';
import { normalizeIngredientText } from './parser.js';
import type {
  HiddenFatMatch,
  HiddenFatReport,
  HiddenSugarMatch,
  HiddenSugarReport,
  ParsedIngredient,
} from './types.js';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAlias(text: string, alias: string): boolean {
  const normText = normalizeIngredientText(text);
  const normAlias = normalizeIngredientText(alias);
  if (!normText || !normAlias) return false;
  if (normText === normAlias) return true;
  if (/[^\x20-\x7E]/.test(normAlias)) {
    return normText.includes(normAlias);
  }
  const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(normAlias)}(?=$|[^a-z0-9])`, 'i');
  return regex.test(normText);
}

function flattenWithTopRank(
  nodes: ParsedIngredient[],
  parentRank?: number,
): Array<{ node: ParsedIngredient; topRank: number }> {
  const out: Array<{ node: ParsedIngredient; topRank: number }> = [];
  for (const node of nodes) {
    const topRank = parentRank ?? node.rank;
    out.push({ node, topRank });
    if (node.subIngredients.length > 0) {
      out.push(...flattenWithTopRank(node.subIngredients, topRank));
    }
  }
  return out;
}

/**
 * Detects explicit and hidden sugar aliases (including jaggery, maltodextrin,
 * invert syrup, liquid glucose, and fruit concentrates) and flags sugar splitting.
 */
export function detectHiddenSugars(
  ingredients: ParsedIngredient[],
  sugarAliases: SugarAliasEntry[],
): HiddenSugarReport {
  // Sort (rule, alias) pairs globally longest-alias-first so "invert sugar syrup" matches before "sugar".
  const aliasPairs = sugarAliases
    .flatMap((rule) => rule.aliases.map((alias) => ({ rule, alias })))
    .sort((a, b) => b.alias.length - a.alias.length);

  const found: HiddenSugarMatch[] = [];
  const seenKey = new Set<string>();
  const distinctCanonicals = new Set<string>();

  for (const { node, topRank } of flattenWithTopRank(ingredients)) {
    const candidates = [node.normalized, node.raw];
    for (const { rule, alias } of aliasPairs) {
      if (candidates.some((c) => matchesAlias(c, alias))) {
        const dedupKey = `${rule.canonical}::${topRank}`;
        if (!seenKey.has(dedupKey)) {
          seenKey.add(dedupKey);
          distinctCanonicals.add(rule.canonical);
          found.push({
            canonical: rule.canonical,
            matchedText: node.raw,
            rank: topRank,
            type: rule.type,
            note: rule.note,
          });
        }
        break;
      }
    }
  }

  const distinctCount = distinctCanonicals.size;
  const sugarInTopTwo = found.some((m) => m.rank <= 2);
  const sugarSplittingWarning = distinctCount >= 3 || (distinctCount >= 2 && !sugarInTopTwo);

  const warnings: string[] = [];
  if (sugarInTopTwo) {
    const first = found.find((m) => m.rank <= 2);
    if (first) {
      warnings.push(`Sugar source is ingredient #${first.rank} (${first.canonical})`);
    }
  }
  if (sugarSplittingWarning) {
    warnings.push(
      `Sugar splitting detected: ${distinctCount} distinct sugar sources listed (${Array.from(distinctCanonicals).join(', ')})`,
    );
  }
  const jaggeryOrHoney = found.find(
    (m) => m.canonical.includes('Jaggery') || m.canonical === 'Honey',
  );
  if (jaggeryOrHoney) {
    warnings.push(`${jaggeryOrHoney.canonical} is still a free sugar`);
  }

  return {
    found,
    distinctCount,
    sugarInTopTwo,
    sugarSplittingWarning,
    warnings,
  };
}

/**
 * Detects palm oil, unspecified vegetable oils, vanaspati/partially hydrogenated
 * fats (trans-fat risk), and interesterified fats.
 */
export function detectHiddenFats(
  ingredients: ParsedIngredient[],
  fatAliases: FatAliasEntry[],
): HiddenFatReport {
  // Sort (rule, alias) pairs globally longest-alias-first so "hydrogenated vegetable oil" beats "vegetable oil".
  const aliasPairs = fatAliases
    .flatMap((rule) => rule.aliases.map((alias) => ({ rule, alias })))
    .sort((a, b) => b.alias.length - a.alias.length);

  const found: HiddenFatMatch[] = [];
  const seenKey = new Set<string>();

  for (const { node, topRank } of flattenWithTopRank(ingredients)) {
    const subHydrogenated = node.subIngredients.some((sub) =>
      /\b(partially\s*)?hydrogenated\b/i.test(sub.raw),
    );
    const subPalm =
      !/\b(partially\s*)?hydrogenated\b/i.test(node.normalized) &&
      /\b(oil|fat)\b/i.test(node.normalized) &&
      node.subIngredients.some((sub) => /\bpalm\b/i.test(sub.raw));
    const hasSpecificOilSub = node.subIngredients.some((sub) =>
      aliasPairs.some(
        ({ rule, alias }) =>
          rule.flag !== 'unspecified_vegetable_oil' &&
          (matchesAlias(sub.raw, alias) || matchesAlias(sub.normalized, alias)),
      ),
    );

    if (subHydrogenated) {
      const transRule = fatAliases.find((r) => r.trans_fat_risk);
      if (transRule) {
        const dedupKey = `${transRule.canonical}::${topRank}`;
        if (!seenKey.has(dedupKey)) {
          seenKey.add(dedupKey);
          found.push({
            canonical: transRule.canonical,
            matchedText: node.raw,
            rank: topRank,
            flag: transRule.flag,
            transFatRisk: transRule.trans_fat_risk,
            note: transRule.note,
          });
        }
        continue;
      }
    }

    if (subPalm) {
      const palmRule = fatAliases.find((r) => r.flag === 'palm_oil');
      if (palmRule) {
        const dedupKey = `${palmRule.canonical}::${topRank}`;
        if (!seenKey.has(dedupKey)) {
          seenKey.add(dedupKey);
          found.push({
            canonical: palmRule.canonical,
            matchedText: node.raw,
            rank: topRank,
            flag: palmRule.flag,
            transFatRisk: palmRule.trans_fat_risk,
            note: palmRule.note,
          });
        }
        continue;
      }
    }

    const candidates = [node.normalized, node.raw];
    for (const { rule, alias } of aliasPairs) {
      if (rule.flag === 'unspecified_vegetable_oil' && hasSpecificOilSub) {
        continue;
      }
      if (candidates.some((c) => matchesAlias(c, alias))) {
        const dedupKey = `${rule.canonical}::${topRank}`;
        if (!seenKey.has(dedupKey)) {
          seenKey.add(dedupKey);
          found.push({
            canonical: rule.canonical,
            matchedText: node.raw,
            rank: topRank,
            flag: rule.flag,
            transFatRisk: rule.trans_fat_risk,
            note: rule.note,
          });
        }
        break;
      }
    }
  }

  const hasPalmOil = found.some((f) => f.flag === 'palm_oil');
  const hasUnspecifiedVegetableOil = found.some((f) => f.flag === 'unspecified_vegetable_oil');
  const hasTransFatRisk = found.some((f) => f.transFatRisk);

  const warnings: string[] = [];
  if (hasTransFatRisk) {
    warnings.push('Trans-fat risk: contains hydrogenated fat / vanaspati / shortening');
  }
  if (hasPalmOil) {
    warnings.push('Contains palm oil / palmolein (high in saturated fat)');
  }
  if (hasUnspecifiedVegetableOil) {
    warnings.push('Contains unspecified "edible vegetable oil" (may be palm oil)');
  }

  return {
    found,
    hasPalmOil,
    hasUnspecifiedVegetableOil,
    hasTransFatRisk,
    warnings,
  };
}
