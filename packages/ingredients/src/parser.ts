import type { ParsedIngredient } from './types.js';

const SYNONYM_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bmaida\b/gi, 'refined wheat flour'],
  [/मैदा/g, 'refined wheat flour'],
  [/\b(chakki\s+)?atta\b/gi, 'whole wheat flour'],
  [/आटा/g, 'whole wheat flour'],
  [/\bvanaspati(\s+ghee)?\b/gi, 'hydrogenated vegetable fat'],
  [/वनस्पति/g, 'hydrogenated vegetable fat'],
  [/\b(gur|gud)\b/gi, 'jaggery'],
  [/गुड़/g, 'jaggery'],
  [/\b(cheeni|shakkar)\b/gi, 'sugar'],
  [/चीनी/g, 'sugar'],
  [/\bnamak\b/gi, 'salt'],
  [/नमक/g, 'salt'],
  [/\bbesan\b/gi, 'gram flour'],
  [/बेसन/g, 'gram flour'],
  [/\b(suji|sooji|rava)\b/gi, 'semolina'],
  [/सूजी/g, 'semolina'],
  [/\bhaldi\b/gi, 'turmeric'],
  [/हल्दी/g, 'turmeric'],
  [/\bbadam\b/gi, 'almonds'],
  [/\bkaju\b/gi, 'cashews'],
  [/\bmoongphali\b/gi, 'peanuts'],
  [/\bshahad\b/gi, 'honey'],
  [/शहद/g, 'honey'],
  [/पानी/g, 'water'],
  [/\btel\b/gi, 'oil'],
  [/\bchawal\b/gi, 'rice'],
  [/चावल/g, 'rice'],
  [/\bsoya\b/gi, 'soy'],
  [/\biodised\b/gi, 'iodized'],
  [/\bflavour(s)?\b/gi, 'flavouring'],
  [/\bflavors?\b/gi, 'flavouring'],
  [/\bcolou?rs?\b/gi, 'colour'],
];

const ADDITIVE_CLASS_HINT_PATTERN =
  /\b(colour|color|preservative|antioxidant|emulsifier|stabilizer|stabiliser|thickener|acidity regulator|raising agent|leavening|flavour enhancer|sweetener|anti-?caking|humectant|sequestrant|gelling|glazing|foaming|flour treatment|dough conditioner|ins|e[\s-]?\d{3})/i;

const MAY_CONTAIN_PATTERN =
  /(?:allergen\s*(?:advice|info(?:rmation)?)?\s*:?\s*)?may\s+contain\s+(?:traces\s+of\s+)?([^.;]+)/gi;

const ALLERGEN_NOTICE_SENTENCE_PATTERN =
  /\b(?:allergen\s*(?:advice|info(?:rmation)?)?|contains\s+allergens?)\s*:[^.]+(?:\.|$)/gi;

const CONTAINS_LESS_THAN_PATTERN =
  /\bcontains\s+(?:less\s+than\s+)?\d+(?:\.\d+)?%\s*(?:or\s+less\s+)?of\s*:?\s*/gi;

const TRAILING_CONTAINS_PERMITTED_PATTERN = /\bcontains\s+(?:permitted|added)\s+([^.]+)/gi;

export function normalizeIngredientText(text: string): string {
  let out = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of SYNONYM_MAP) {
    out = out.replace(pattern, replacement);
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function splitBalancedList(input: string): string[] {
  const result: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '(' || ch === '[') {
      depth += 1;
      current += ch;
    } else if ((ch === ')' || ch === ']') && depth > 0) {
      depth -= 1;
      current += ch;
    } else if ((ch === ',' || ch === ';') && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) result.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail) result.push(tail);
  return result;
}

export function extractPercentage(text: string): number | undefined {
  const match = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!match?.[1]) return undefined;
  const parsed = Number.parseFloat(match[1]);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 100) return undefined;
  return parsed;
}

export function extractInsCodes(raw: string, forceAdditiveContext = false): string[] {
  const codes = new Set<string>();
  const baseCodesSeen = new Set<string>();

  // 1. Explicit INS / E prefixes: e.g., INS 322(i), INS322, E471, E 150d, INS 500 (ii)
  const prefixedRegex = /\b(?:ins|e)[\s-]*(\d{3,4}(?:\s*\([ivx]+\)|[a-f])?)(?=$|[\s),;\]/])/gi;
  let match: RegExpExecArray | null = prefixedRegex.exec(raw);
  while (match !== null) {
    if (match[1]) {
      const normalizedCode = match[1].replace(/\s+/g, '').toLowerCase();
      codes.add(normalizedCode);
      baseCodesSeen.add(normalizedCode.replace(/\([ivx]+\)|[a-f]$/, ''));
    }
    match = prefixedRegex.exec(raw);
  }

  // 2. Bare numeric codes inside additive class labels or parentheses (e.g., "Raising Agents (500(ii), 503(ii))" or "Colour (150d)")
  if (forceAdditiveContext || ADDITIVE_CLASS_HINT_PATTERN.test(raw)) {
    const bareRegex = /(?:^|[\s(,;[\]/])(\d{3,4}(?:\s*\([ivx]+\)|[a-f])?)(?=$|[\s),;\]/])/gi;
    let bareMatch: RegExpExecArray | null = bareRegex.exec(raw);
    while (bareMatch !== null) {
      const code = bareMatch[1];
      if (code) {
        const idxAfter = bareMatch.index + bareMatch[0].length;
        const nextChar = raw[idxAfter];
        if (nextChar !== '%') {
          const normalizedCode = code.replace(/\s+/g, '').toLowerCase();
          const base = normalizedCode.replace(/\([ivx]+\)|[a-f]$/, '');
          if (!codes.has(normalizedCode) && !baseCodesSeen.has(base)) {
            codes.add(normalizedCode);
            baseCodesSeen.add(base);
          }
        }
      }
      bareMatch = bareRegex.exec(raw);
    }
  }

  return Array.from(codes);
}

function extractTopLevelParenGroup(text: string): {
  baseText: string;
  groups: string[];
} {
  const groups: string[] = [];
  let baseText = '';
  let depth = 0;
  let currentGroup = '';

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(' || ch === '[') {
      if (depth === 0) {
        currentGroup = '';
      } else {
        currentGroup += ch;
      }
      depth += 1;
    } else if ((ch === ')' || ch === ']') && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        if (currentGroup.trim()) groups.push(currentGroup.trim());
        currentGroup = '';
      } else {
        currentGroup += ch;
      }
    } else if (depth === 0) {
      baseText += ch;
    } else {
      currentGroup += ch;
    }
  }

  // Handle unclosed trailing parenthesis gracefully
  if (depth > 0 && currentGroup.trim()) {
    groups.push(currentGroup.trim());
  }

  return { baseText: baseText.replace(/\s+/g, ' ').trim(), groups };
}

function isJustPercentageOrRomanOrIns(group: string): boolean {
  const trimmed = group.trim();
  if (/^\d+(?:\.\d+)?\s*%$/.test(trimmed)) return true;
  if (/^[ivx]+$/i.test(trimmed)) return true;
  return false;
}

function cleanOuterText(raw: string): string {
  return raw
    .replace(/^\d+(?:\.\d+)?\s*%\s*/, '')
    .replace(/\(\s*\d+(?:\.\d+)?\s*%\s*\)/g, '')
    .replace(/\b\d+(?:\.\d+)?\s*%/g, '')
    .replace(/[.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseToken(rawToken: string, rank: number, inAdditiveContext = false): ParsedIngredient {
  const trimmed = rawToken
    .trim()
    .replace(/^[•*-]\s*/, '')
    .replace(/\.$/, '')
    .trim();
  const percentage = extractPercentage(trimmed);
  const hasAdditiveContext = inAdditiveContext || ADDITIVE_CLASS_HINT_PATTERN.test(trimmed);
  const insCodes = extractInsCodes(trimmed, hasAdditiveContext);
  const { baseText, groups } = extractTopLevelParenGroup(trimmed);

  const subIngredients: ParsedIngredient[] = [];
  let subRank = 1;

  for (const group of groups) {
    if (isJustPercentageOrRomanOrIns(group)) continue;

    // Split sub-items by comma/semicolon, or "and" inside trailing clauses
    const cleanedGroup = group.replace(CONTAINS_LESS_THAN_PATTERN, '');
    const subParts = splitBalancedList(cleanedGroup);
    for (const sub of subParts) {
      if (isJustPercentageOrRomanOrIns(sub)) continue;
      subIngredients.push(parseToken(sub, subRank, hasAdditiveContext));
      subRank += 1;
    }
  }

  const baseCleaned = cleanOuterText(baseText || trimmed);
  const fullNormalized = normalizeIngredientText(cleanOuterText(trimmed));
  const baseNormalized = normalizeIngredientText(baseCleaned);

  // If the base text is purely a generic wrapper and there's a synonym inside (e.g., "Flour (Maida)"),
  // keep fullNormalized accessible while setting `normalized` to baseNormalized when meaningful.
  const normalized = baseNormalized || fullNormalized;

  return {
    rank,
    raw: trimmed,
    normalized,
    ...(percentage !== undefined ? { percentage } : {}),
    insCodes,
    subIngredients,
    allergens: [],
    flags: [],
  };
}

export interface RawParseOutput {
  ingredients: ParsedIngredient[];
  mayContainAllergens: string[];
}

/**
 * Parses a messy packaged-food ingredient string into an ordered hierarchy,
 * preserving descending weight order, percentages, INS/E-numbers, and may-contain notes.
 */
export function parseIngredientsText(rawInput: string): RawParseOutput {
  if (!rawInput || !rawInput.trim()) {
    return { ingredients: [], mayContainAllergens: [] };
  }

  let working = rawInput.trim();
  working = working.replace(/^(?:ingredients?|सामग्री)\s*:?\s*/i, '').trim();

  // Extract "May contain ..." allergens before splitting ingredient list
  const mayContainSet = new Set<string>();
  working = working.replace(MAY_CONTAIN_PATTERN, (_full, captured: string) => {
    const items = captured
      .split(/,|&|\band\b/i)
      .map((s) => normalizeIngredientText(s).replace(/\.$/, '').trim())
      .filter(Boolean);
    for (const item of items) mayContainSet.add(item);
    return ' ';
  });

  // Remove pure allergen advice banners ("Allergen Advice: Contains Wheat, Soy.")
  working = working.replace(ALLERGEN_NOTICE_SENTENCE_PATTERN, ' ');

  // Convert "Contains permitted natural colour (150d) and added flavour..." into comma-separated tokens
  const extraClauses: string[] = [];
  working = working.replace(TRAILING_CONTAINS_PERMITTED_PATTERN, (_full, body: string) => {
    const parts = splitBalancedList(body.replace(/\s+\band\b\s+(?=[a-z])/gi, ', '));
    for (const p of parts) {
      if (p.trim()) extraClauses.push(p.trim());
    }
    return ' ';
  });

  // Strip "Contains 2% or less of:" prefixes inline while keeping the listed items
  working = working.replace(CONTAINS_LESS_THAN_PATTERN, ', ');

  // Handle period-separated clauses inside ingredients ("Sugar, Salt. Raising Agents (500).")
  working = working.replace(/\.\s+(?=[A-Za-z])/g, ', ');

  const rawTokens = [...splitBalancedList(working), ...extraClauses]
    .map((t) => t.replace(/^\band\b\s+/i, '').trim())
    .filter((t) => t.length > 0 && !/^(?:allergens?|contains)$/i.test(t));

  const ingredients = rawTokens.map((token, idx) => parseToken(token, idx + 1));

  return {
    ingredients,
    mayContainAllergens: Array.from(mayContainSet),
  };
}
