import {
  OcrExtractionSchema,
  type OcrExtraction,
  type OcrNutritionBasis,
} from '@truelabel/schemas';

const CLAIM_PHRASES: Array<{ regex: RegExp; label: string }> = [
  { regex: /\bno added sugars?\b/i, label: 'No added sugar' },
  { regex: /\bsugar[- ]free\b/i, label: 'Sugar free' },
  { regex: /\bzero sugar\b/i, label: 'Zero sugar' },
  { regex: /\bmultigrain\b/i, label: 'Multigrain' },
  { regex: /\bwhole wheat\b/i, label: 'Whole wheat' },
  { regex: /\b100%\s*atta\b/i, label: '100% Atta' },
  { regex: /\bhigh protein\b/i, label: 'High protein' },
  { regex: /\bsource of protein\b/i, label: 'Source of protein' },
  { regex: /\blow fat\b/i, label: 'Low fat' },
  { regex: /\bmade with real fruit\b/i, label: 'Made with real fruit' },
  { regex: /\b100%\s*natural\b/i, label: '100% Natural' },
  { regex: /\bimmunity\b/i, label: 'Immunity' },
];

const KNOWN_ALLERGENS = [
  'wheat',
  'gluten',
  'milk',
  'dairy',
  'soy',
  'soya',
  'peanut',
  'peanuts',
  'tree nuts',
  'almond',
  'almonds',
  'cashew',
  'cashews',
  'sesame',
  'mustard',
  'egg',
  'fish',
  'sulfite',
] as const;

interface ColumnLayout {
  basis: OcrNutritionBasis;
  per100gIndex: number | null;
  perServeIndex: number | null;
}

function cleanOcrLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

function normalizeNumericToken(token: string): number | null {
  // Replace common OCR confusions inside numeric strings only (e.g., "12,5" -> "12.5", "O" -> "0").
  const repaired = token
    .replace(/,/g, '.')
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/^<\s*/, '')
    .trim();
  if (!/^\d+(\.\d+)?$/.test(repaired)) return null;
  const val = Number.parseFloat(repaired);
  return Number.isFinite(val) ? val : null;
}

function detectColumnLayout(lines: string[]): ColumnLayout {
  for (const raw of lines) {
    const line = raw.toLowerCase();
    if (/^(?:serving\s*size|servings?\s*per\s*pack|सर्विंग\s*आकार)/i.test(line)) {
      continue;
    }
    const idx100 = line.search(/per\s*100\s*(g|gm|ml)|100\s*(g|gm|ml)|प्रति\s*100/);
    const idxServe = line.search(/per\s*(serve|serving|pack|portion)|प्रति\s*(सर्व|सर्विंग)/);
    if (idx100 !== -1 && idxServe !== -1) {
      return idx100 <= idxServe
        ? { basis: 'per_100g', per100gIndex: 0, perServeIndex: 1 }
        : { basis: 'per_100g', per100gIndex: 1, perServeIndex: 0 };
    }
  }

  for (const raw of lines) {
    const line = raw.toLowerCase();
    if (/^(?:serving\s*size|servings?\s*per\s*pack|सर्विंग\s*आकार)/i.test(line)) {
      continue;
    }
    if (/per\s*100\s*(g|gm|ml)|100\s*(g|gm|ml)|प्रति\s*100/.test(line)) {
      return { basis: 'per_100g', per100gIndex: 0, perServeIndex: null };
    }
    if (/per\s*(serve|serving|pack|portion)|प्रति\s*(सर्व|सर्विंग)/.test(line)) {
      return { basis: 'per_serving', per100gIndex: null, perServeIndex: 0 };
    }
  }
  return { basis: 'unknown', per100gIndex: 0, perServeIndex: null };
}

function extractNumbersOnLine(line: string): Array<{ value: number; unit: string }> {
  const results: Array<{ value: number; unit: string }> = [];
  // Require at least one real ASCII digit so letters like "l" or "O" in English words never match.
  const regex =
    /(?<![a-zA-Z])(<\s*)?((?=[0-9OoIl|,.]*[0-9])[0-9OoIl|]+(?:[.,][0-9OoIl|]+)?)\s*(kcal|kj|mg|mcg|g|gm|%)?(?![a-zA-Z])/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    const rawNum = match[2] ?? '';
    const parsed = normalizeNumericToken(rawNum);
    if (parsed === null) continue;
    const unit = (match[3] ?? '').toLowerCase();
    if (unit === '%') continue; // Ignore % RDA columns when extracting nutrient quantities.
    results.push({ value: parsed, unit });
  }
  return results;
}

function pickColumnValue(
  items: Array<{ value: number; unit: string }>,
  layout: ColumnLayout,
): { value: number; unit: string } | null {
  if (items.length === 0) return null;
  if (layout.basis === 'per_100g' && layout.per100gIndex !== null && items[layout.per100gIndex]) {
    return items[layout.per100gIndex]!;
  }
  if (
    layout.basis === 'per_serving' &&
    layout.perServeIndex !== null &&
    items[layout.perServeIndex]
  ) {
    return items[layout.perServeIndex]!;
  }
  return items[0] ?? null;
}

function extractServingSizeG(text: string): number | null {
  const match =
    /(?:serving\s*size|serve\s*size|सर्विंग\s*आकार)\s*[:-]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:g|gm|ml)?/i.exec(
      text,
    );
  if (!match?.[1]) return null;
  const n = Number.parseFloat(match[1]);
  return Number.isFinite(n) && n > 0 && n <= 2000 ? n : null;
}

function extractServingsPerPack(text: string): number | null {
  const match =
    /(?:servings?\s*per\s*pack(?:age)?|number\s*of\s*servings)\s*[:-]?\s*([0-9]+(?:\.[0-9]+)?)/i.exec(
      text,
    );
  if (!match?.[1]) return null;
  const n = Number.parseFloat(match[1]);
  return Number.isFinite(n) && n > 0 && n <= 500 ? n : null;
}

function extractIngredientsText(lines: string[]): string | null {
  const startIdx = lines.findIndex((line) =>
    /^(ingredients?|ingr\.?|सामग्री)\s*[:-]?/i.test(cleanOcrLine(line)),
  );
  if (startIdx === -1) return null;

  const collected: string[] = [];
  const firstLine = cleanOcrLine(lines[startIdx]!).replace(
    /^(ingredients?|ingr\.?|सामग्री)\s*[:-]?\s*/i,
    '',
  );
  if (firstLine) collected.push(firstLine);

  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const clean = cleanOcrLine(lines[i]!);
    if (!clean) break;
    if (
      /^(nutritional?\s*information|nutrition\s*facts|allergen|contains:|best before|storage|mfd\.?\s*by|marketed\s*by|fssai\s*lic)/i.test(
        clean,
      )
    ) {
      break;
    }
    collected.push(clean);
  }

  const joined = collected.join(' ').replace(/\s+/g, ' ').trim();
  return joined.length >= 3 ? joined : null;
}

function extractAllergens(text: string, ingredientsText: string | null): string[] {
  const found = new Set<string>();
  const combined = `${text}\n${ingredientsText ?? ''}`;
  const allergenLine =
    /(?:allergen(?:s|\s*information)?|contains|may contain)\s*[:-]?\s*([^\n]+)/gi;
  let m: RegExpExecArray | null;
  const haystacks: string[] = [];
  while ((m = allergenLine.exec(combined)) !== null) {
    if (m[1]) haystacks.push(m[1]);
  }
  const sourceText =
    haystacks.length > 0 ? `${ingredientsText ?? ''} ${haystacks.join(' ')}` : combined;
  for (const token of KNOWN_ALLERGENS) {
    if (new RegExp(`\\b${token}\\b`, 'i').test(sourceText)) {
      const canonical =
        token === 'peanuts'
          ? 'peanut'
          : token === 'soya'
            ? 'soy'
            : token === 'almonds'
              ? 'almond'
              : token === 'cashews'
                ? 'cashew'
                : token;
      found.add(canonical);
    }
  }
  return Array.from(found);
}

function extractClaims(text: string): string[] {
  const found: string[] = [];
  for (const rule of CLAIM_PHRASES) {
    if (rule.regex.test(text)) {
      found.push(rule.label);
    }
  }
  return found;
}

function extractProductHeader(lines: string[]): {
  productName: string | null;
  brand: string | null;
} {
  let productName: string | null = null;
  let brand: string | null = null;

  for (const raw of lines.slice(0, 6)) {
    const clean = cleanOcrLine(raw);
    if (!clean) continue;
    const prodMatch = /^(?:product\s*(?:name)?|उत्पाद)\s*[:-]\s*(.+)$/i.exec(clean);
    if (prodMatch?.[1]) {
      productName = prodMatch[1].trim();
      continue;
    }
    const brandMatch = /^(?:brand|ब्रांड)\s*[:-]\s*(.+)$/i.exec(clean);
    if (brandMatch?.[1]) {
      brand = brandMatch[1].trim();
      continue;
    }
  }

  return { productName, brand };
}

/**
 * Deterministically extracts structured nutrition, serving size, ingredients, claims,
 * and allergens from noisy English/Hindi/bilingual OCR text without guessing missing fields.
 */
export function parseLabelOcrText(
  rawText: string,
  overrides: {
    confidencePenalty?: number;
  } = {},
): OcrExtraction {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const layout = detectColumnLayout(lines);
  const servingSizeG = extractServingSizeG(rawText);
  const servingsPerPack = extractServingsPerPack(rawText);
  const ingredientsText = extractIngredientsText(lines);
  const { productName, brand } = extractProductHeader(lines);

  const nutrition: OcrExtraction['nutrition'] = {
    energy_kcal: null,
    energy_kj: null,
    fat_g: null,
    sat_fat_g: null,
    trans_fat_g: null,
    carbs_g: null,
    sugars_g: null,
    added_sugars_g: null,
    fiber_g: null,
    protein_g: null,
    sodium_mg: null,
    salt_g: null,
  };

  for (const rawLine of lines) {
    const line = cleanOcrLine(rawLine);
    const lower = line.toLowerCase();
    const nums = extractNumbersOnLine(line);
    if (nums.length === 0) continue;

    // Strip numeric prefix artifacts when matching labels (Devanagari words are non-\w, so avoid \b around them)
    if (/(?:\b(?:energy|calories?)\b|ऊर्जा)/i.test(lower)) {
      const kcalItems = nums.filter((n) => n.unit === 'kcal');
      const kjItems = nums.filter((n) => n.unit === 'kj');
      const kcalPicked = pickColumnValue(kcalItems, layout);
      const kjPicked = pickColumnValue(kjItems, layout);
      if (kcalPicked && nutrition.energy_kcal === null) nutrition.energy_kcal = kcalPicked.value;
      if (kjPicked && nutrition.energy_kj === null) nutrition.energy_kj = kjPicked.value;
      if (kcalItems.length === 0 && kjItems.length === 0 && nutrition.energy_kcal === null) {
        const picked = pickColumnValue(nums, layout);
        if (picked) nutrition.energy_kcal = picked.value;
      }
      continue;
    }

    if (/(?:saturated\s*fat|sat\.?\s*fat|saturated\s*fatty\s*acids|संतृप्त\s*वसा)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.sat_fat_g === null) nutrition.sat_fat_g = picked.value;
      continue;
    }

    if (/(?:trans\s*fat|trans\s*fatty\s*acids|ट्रांस\s*वसा)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.trans_fat_g === null) nutrition.trans_fat_g = picked.value;
      continue;
    }

    if (/(?:total\s*fat|वसा|\bfat\b)/i.test(lower) && !/(mono|poly|sat|trans)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.fat_g === null) nutrition.fat_g = picked.value;
      continue;
    }

    if (/(?:carbohydrates?|carbs|कार्बोहाइड्रेट)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.carbs_g === null) nutrition.carbs_g = picked.value;
      continue;
    }

    if (/(?:added\s*sugars?|अतिरिक्त\s*चीनी)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.added_sugars_g === null) nutrition.added_sugars_g = picked.value;
      continue;
    }

    if (/(?:total\s*sugars?|\bsugars?\b|चीनी|शर्करा)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.sugars_g === null) nutrition.sugars_g = picked.value;
      continue;
    }

    if (/(?:dietary\s*fib(?:er|re)|fib(?:er|re)|आहारीय\s*रेशा)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.fiber_g === null) nutrition.fiber_g = picked.value;
      continue;
    }

    if (/(?:protein|प्रोटीन)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.protein_g === null) nutrition.protein_g = picked.value;
      continue;
    }

    if (/(?:sodium|सोडियम)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.sodium_mg === null) {
        nutrition.sodium_mg =
          picked.unit === 'g' || picked.unit === 'gm' ? picked.value * 1000 : picked.value;
      }
      continue;
    }

    if (/(?:\bsalt\b|नमक)/i.test(lower)) {
      const picked = pickColumnValue(nums, layout);
      if (picked && nutrition.salt_g === null) {
        nutrition.salt_g = picked.unit === 'mg' ? picked.value / 1000 : picked.value;
      }
    }
  }

  const fieldsNeedingReview: string[] = [];
  if (layout.basis === 'unknown') fieldsNeedingReview.push('nutrition_basis');
  if (nutrition.energy_kcal === null && nutrition.energy_kj === null) {
    fieldsNeedingReview.push('nutrition.energy_kcal');
  }
  if (nutrition.fat_g === null) fieldsNeedingReview.push('nutrition.fat_g');
  if (nutrition.sat_fat_g === null) fieldsNeedingReview.push('nutrition.sat_fat_g');
  if (nutrition.sugars_g === null) fieldsNeedingReview.push('nutrition.sugars_g');
  if (nutrition.protein_g === null) fieldsNeedingReview.push('nutrition.protein_g');
  if (nutrition.sodium_mg === null && nutrition.salt_g === null) {
    fieldsNeedingReview.push('nutrition.sodium_mg');
  }
  if (!ingredientsText) fieldsNeedingReview.push('ingredients_text');

  const coreCount = 7;
  const extractedCore =
    coreCount -
    Math.min(coreCount, fieldsNeedingReview.filter((f) => f !== 'nutrition_basis').length);
  const rawScore = extractedCore / coreCount - (overrides.confidencePenalty ?? 0);
  const overall = Math.max(0, Math.min(1, Math.round(rawScore * 100) / 100));

  return OcrExtractionSchema.parse({
    product_name: productName,
    brand,
    serving_size_g: servingSizeG,
    servings_per_pack: servingsPerPack,
    nutrition_basis: layout.basis,
    nutrition,
    ingredients_text: ingredientsText,
    claims_on_pack: extractClaims(rawText),
    allergens: extractAllergens(rawText, ingredientsText),
    confidence: {
      overall,
      fields_needing_review: fieldsNeedingReview,
    },
  });
}
