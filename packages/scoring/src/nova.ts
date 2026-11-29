export interface NovaOutput {
  group: 1 | 2 | 3 | 4;
  source: 'openfoodfacts' | 'estimated';
  triggers: string[];
}

interface MarkerRule {
  readonly label: string;
  readonly pattern: RegExp;
}

const NOVA_4_MARKERS: readonly MarkerRule[] = [
  {
    label: 'Added flavouring',
    pattern: /\b(artificial|nature[\s-]*identical|natural)?\s*flavou?r(ing)?s?\b|\bvanillin\b/i,
  },
  {
    label: 'Emulsifier',
    pattern:
      /\bemulsifier(s)?\b|\blecithin\b|\bmono[\s-]*and[\s-]*diglycerides\b|\bpolysorbate\b|\b(ins|e)[\s-]*(322|433|471|472[a-f]?|475|476)\b/i,
  },
  {
    label: 'Added / synthetic colour',
    pattern:
      /\b(synthetic|artificial|permitted)?\s*colou?r(s)?\b|\btartrazine\b|\bsunset yellow\b|\ballura red\b|\bcarmoisine\b|\bponceau\b|\bquinoline yellow\b|\bcaramel colou?r\b|\b(ins|e)[\s-]*(102|104|110|122|124|129|133|150[a-d]?)\b/i,
  },
  {
    label: 'Artificial / high-intensity sweetener',
    pattern:
      /\baspartame\b|\bacesulfame\b|\bsucralose\b|\bsaccharin\b|\bneotame\b|\bsteviol\b|\b(ins|e)[\s-]*(950|951|954|955|960|961)\b/i,
  },
  {
    label: 'Maltodextrin',
    pattern: /\bmaltodextrin\b/i,
  },
  {
    label: 'Modified starch',
    pattern: /\bmodif(ied)?\s*(corn|maize|tapioca|food)?\s*starch\b|\b(ins|e)[\s-]*14\d{2}\b/i,
  },
  {
    label: 'Hydrolysed protein',
    pattern: /\bhydrolys?ed\s*(vegetable|soy|whey|milk|plant)?\s*protein\b/i,
  },
  {
    label: 'Industrial sugar syrup / invert sugar',
    pattern:
      /\bhigh[\s-]*fructose corn syrup\b|\binvert\s*(sugar|syrup)\b|\bliquid glucose\b|\bglucose syrup\b|\bcorn syrup\b|\bdextrose\b/i,
  },
  {
    label: 'Hydrogenated / interesterified fat',
    pattern: /\b(partially\s*)?hydrogenated\b|\binteresterified\b|\bvanaspati\b/i,
  },
  {
    label: 'Flavour enhancer',
    pattern:
      /\bflavour enhancer\b|\bmonosodium glutamate\b|\bmsg\b|\bdisodium\s*(inosinate|guanylate)\b|\byeast extract\b|\b(ins|e)[\s-]*(621|627|631|635)\b/i,
  },
  {
    label: 'Thickener / stabilizer / gum',
    pattern:
      /\bcarrageenan\b|\bxanthan\b|\bguar gum\b|\bcarboxymethyl\s*cellulose\b|\bcellulose gum\b|\b(ins|e)[\s-]*(407|412|415|466)\b/i,
  },
  {
    label: 'Industrial preservative / antioxidant / anti-caking',
    pattern:
      /\btbhq\b|\bbha\b|\bbht\b|\bsodium benzoate\b|\bpotassium sorbate\b|\bsodium nitrite\b|\bpropylene glycol\b|\b(ins|e)[\s-]*(202|211|250|319|320|321|551|1520)\b/i,
  },
];

const ARTIFICIAL_SWEETENER_PATTERN =
  /\baspartame\b|\bacesulfame\b|\bsucralose\b|\bsaccharin\b|\bneotame\b|\b(ins|e)[\s-]*(950|951|954|955|961)\b/i;

const CULINARY_ADDITION_PATTERN =
  /\b(salt|iodis?ed salt|rock salt|sugar|jaggery|gur|oil|palm oil|sunflower oil|vegetable oil|butter|ghee|vinegar|citric acid|brine|honey|ins\s*330|e330)\b/i;

const PURE_CULINARY_INGREDIENT_PATTERN =
  /^(refined\s+|virgin\s+|extra\s+virgin\s+|cold[\s-]*pressed\s+)?(sunflower|olive|mustard|groundnut|peanut|coconut|soybean|sesame|rice bran|palm|vegetable)\s+oil$|^(cow\s+|desi\s+)?(ghee|butter|clarified\s+butter|milk\s+fat)$|^(sugar|cane sugar|jaggery|gur|honey|salt|iodis?ed salt)$/;

export function hasArtificialSweeteners(ingredientsText?: string): boolean {
  if (!ingredientsText) return false;
  return ARTIFICIAL_SWEETENER_PATTERN.test(ingredientsText);
}

export function detectUltraProcessingTriggers(ingredientsText?: string): string[] {
  if (!ingredientsText) return [];
  const triggers: string[] = [];
  for (const rule of NOVA_4_MARKERS) {
    const match = ingredientsText.match(rule.pattern);
    if (match) {
      triggers.push(`${rule.label} (${match[0].trim()})`);
    }
  }
  return triggers;
}

function splitTopLevelIngredients(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;

  for (const ch of text) {
    if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;

    if ((ch === ',' || ch === ';') && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Estimates NOVA group (1 to 4) transparently from ingredients when Open Food Facts
 * `novaGroup` is not provided, and always surfaces detected ultra-processing triggers.
 */
export function estimateNova(ingredientsText?: string, offNovaGroup?: 1 | 2 | 3 | 4): NovaOutput {
  const triggers = detectUltraProcessingTriggers(ingredientsText);

  if (offNovaGroup !== undefined) {
    return {
      group: offNovaGroup,
      source: 'openfoodfacts',
      triggers,
    };
  }

  if (!ingredientsText || !ingredientsText.trim()) {
    return {
      group: 1,
      source: 'estimated',
      triggers: [],
    };
  }

  if (triggers.length > 0) {
    return {
      group: 4,
      source: 'estimated',
      triggers,
    };
  }

  const normalized = ingredientsText.trim().toLowerCase().replace(/\.$/, '');
  const parts = splitTopLevelIngredients(normalized);

  if (parts.length === 1 && parts[0] && PURE_CULINARY_INGREDIENT_PATTERN.test(parts[0])) {
    return {
      group: 2,
      source: 'estimated',
      triggers: [],
    };
  }

  const hasCulinaryAdditions = CULINARY_ADDITION_PATTERN.test(normalized);
  if (hasCulinaryAdditions || parts.length >= 3) {
    return {
      group: 3,
      source: 'estimated',
      triggers: [],
    };
  }

  return {
    group: 1,
    source: 'estimated',
    triggers: [],
  };
}
