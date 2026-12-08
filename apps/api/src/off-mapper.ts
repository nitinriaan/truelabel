import type {
  DataQuality,
  NutritionPanel,
  ProductRecord,
  ScoringCategory,
} from '@truelabel/schemas';

export interface OffProductPayload {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  quantity?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  categories?: string;
  categories_tags?: string[];
  ingredients_text?: string;
  ingredients_text_en?: string;
  nova_group?: number | string;
  allergens_tags?: string[];
  labels_tags?: string[];
  states_tags?: string[];
  completeness?: number;
  image_front_url?: string;
  image_url?: string;
  nutriments?: Record<string, unknown>;
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return undefined;
}

function parseServingQuantity(product: OffProductPayload): number | null {
  const direct = asFiniteNumber(product.serving_quantity);
  if (direct && direct > 0) return direct;
  if (typeof product.serving_size === 'string') {
    const match = product.serving_size.match(/(\d+(?:\.\d+)?)\s*(g|ml)/i);
    if (match?.[1]) {
      const parsed = Number.parseFloat(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

function stripLangPrefix(tag: string): string {
  return tag
    .replace(/^[a-z]{2}:/, '')
    .replace(/-/g, ' ')
    .trim();
}

function inferCategories(product: OffProductPayload): {
  category: string | null;
  scoringCategory: ScoringCategory;
  isBeverage: boolean;
  isPlainWater: boolean;
} {
  const umbrellaTags = new Set([
    'en:plant-based-foods-and-beverages',
    'en:plant-based-foods',
    'en:snacks',
  ]);
  const tags = (product.categories_tags ?? []).map((t) => t.toLowerCase());
  const strippedTags = tags.map((t) => t.replace(/^[a-z]{2}:/, ''));
  const rawCats = (product.categories ?? '')
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c && c !== 'plant-based foods and beverages');

  const hasExactCategory = (needles: string[]): boolean =>
    needles.some((n) => strippedTags.includes(n) || rawCats.includes(n.replace(/-/g, ' ')));

  const isDairyMilkOrYogurt = hasExactCategory([
    'milks',
    'dairy-drinks',
    'yogurts',
    'fermented-milks',
    'curd',
  ]);
  const isPlainWaterTag =
    hasExactCategory(['waters', 'mineral-waters', 'spring-waters']) &&
    !hasExactCategory(['flavoured-waters', 'flavored-waters', 'sweetened-beverages']);

  const isBeverage =
    !isDairyMilkOrYogurt &&
    hasExactCategory([
      'beverages',
      'beverages-and-beverages-preparations',
      'sodas',
      'carbonated-drinks',
      'soft-drinks',
      'fruit-juices',
      'nectars',
      'waters',
      'mineral-waters',
      'spring-waters',
      'iced-teas',
      'energy-drinks',
      'sweetened-beverages',
    ]);

  let scoringCategory: ScoringCategory = 'general';
  if (isBeverage) {
    scoringCategory = 'beverage';
  } else if (hasExactCategory(['cheeses', 'cheese'])) {
    scoringCategory = 'cheese';
  } else if (
    hasExactCategory([
      'vegetable-oils',
      'fats',
      'butters',
      'ghee',
      'margarines',
      'cooking-oils',
      'dairy-spreads',
      'spreadable-fats',
    ])
  ) {
    scoringCategory = 'added_fat';
  }

  const specificTags = tags.filter((t) => !umbrellaTags.has(t));
  const primaryTag = specificTags[specificTags.length - 1] ?? tags[tags.length - 1];
  const category = primaryTag
    ? stripLangPrefix(primaryTag)
    : product.categories?.split(',')[0]?.trim() || null;

  return {
    category,
    scoringCategory,
    isBeverage,
    isPlainWater: isBeverage && isPlainWaterTag,
  };
}

function extractPanel(
  nutriments: Record<string, unknown>,
  suffix: '_100g' | '_serving',
): NutritionPanel | null {
  const get = (key: string) => asFiniteNumber(nutriments[`${key}${suffix}`]);

  const energyKcal = get('energy-kcal');
  // In Open Food Facts, `energy_100g` is stored in kJ.
  const energyKj = get('energy-kj') ?? get('energy');
  const fatG = get('fat');
  const saturatedFatG = get('saturated-fat');
  const transFatG = get('trans-fat');
  const carbsG = get('carbohydrates');
  const sugarsG = get('sugars');
  const addedSugarsG = get('added-sugars');
  const fiberG = get('fiber');
  const proteinG = get('proteins');
  const sodiumGrams = get('sodium');
  const sodiumMg =
    sodiumGrams !== undefined ? Math.round(sodiumGrams * 1000 * 100) / 100 : undefined;
  const saltG = get('salt');

  const panel: NutritionPanel = {
    ...(energyKcal !== undefined ? { energyKcal } : {}),
    ...(energyKj !== undefined ? { energyKj } : {}),
    ...(fatG !== undefined ? { fatG } : {}),
    ...(saturatedFatG !== undefined ? { saturatedFatG } : {}),
    ...(transFatG !== undefined ? { transFatG } : {}),
    ...(carbsG !== undefined ? { carbsG } : {}),
    ...(sugarsG !== undefined ? { sugarsG } : {}),
    ...(addedSugarsG !== undefined ? { addedSugarsG } : {}),
    ...(fiberG !== undefined ? { fiberG } : {}),
    ...(proteinG !== undefined ? { proteinG } : {}),
    ...(sodiumMg !== undefined ? { sodiumMg } : {}),
    ...(saltG !== undefined ? { saltG } : {}),
  };

  return Object.keys(panel).length > 0 ? panel : null;
}

function determineDataQuality(
  panel100g: NutritionPanel | null,
  ingredientsText: string | null,
): DataQuality {
  if (!panel100g && !ingredientsText) return 'unverified';
  if (!panel100g) return 'partial';

  const hasEnergy = panel100g.energyKcal !== undefined || panel100g.energyKj !== undefined;
  const hasFat = panel100g.fatG !== undefined;
  const hasSat = panel100g.saturatedFatG !== undefined;
  const hasSugars = panel100g.sugarsG !== undefined;
  const hasSodium = panel100g.sodiumMg !== undefined || panel100g.saltG !== undefined;
  const hasProtein = panel100g.proteinG !== undefined;

  if (hasEnergy && hasFat && hasSat && hasSugars && hasSodium && hasProtein && ingredientsText) {
    return 'complete';
  }
  return 'partial';
}

function extractClaimsFromTags(labelsTags?: string[]): string[] {
  if (!labelsTags || labelsTags.length === 0) return [];
  const claimLike = new Set<string>();
  for (const raw of labelsTags) {
    const clean = stripLangPrefix(raw);
    if (
      /\b(no added sugar|sugar free|high protein|source of protein|low fat|fat free|natural|organic|multigrain|whole grain|light|diet|low calorie)\b/i.test(
        clean,
      )
    ) {
      claimLike.add(clean);
    }
  }
  return Array.from(claimLike);
}

/**
 * Maps an Open Food Facts API v2 `product` payload into TrueLabel's ProductRecord,
 * accurately converting OFF sodium (g/100g -> mg/100g) and labeling data quality.
 */
export function mapOffProductToRecord(barcode: string, product: OffProductPayload): ProductRecord {
  const nutriments = product.nutriments ?? {};
  const nutritionPer100g = extractPanel(nutriments, '_100g');
  const nutritionPerServing = extractPanel(nutriments, '_serving');
  const servingSizeG = parseServingQuantity(product);
  const ingredientsText =
    product.ingredients_text_en?.trim() || product.ingredients_text?.trim() || null;

  const { category, scoringCategory, isBeverage, isPlainWater } = inferCategories(product);

  const fvnRaw =
    asFiniteNumber(nutriments['fruits-vegetables-nuts-estimate-from-ingredients_100g']) ??
    asFiniteNumber(nutriments['fruits-vegetables-nuts_100g']);
  const fruitVegNutPct =
    fvnRaw !== undefined ? Math.min(100, Math.round(fvnRaw * 100) / 100) : null;

  const novaCandidate = asFiniteNumber(product.nova_group ?? nutriments['nova-group']);
  const novaGroup =
    novaCandidate === 1 || novaCandidate === 2 || novaCandidate === 3 || novaCandidate === 4
      ? novaCandidate
      : null;

  const allergens = (product.allergens_tags ?? []).map(stripLangPrefix).filter(Boolean);

  const imageCandidate = product.image_front_url || product.image_url || null;
  const imageUrl = imageCandidate && /^https?:\/\//i.test(imageCandidate) ? imageCandidate : null;

  return {
    barcode: product.code?.trim() || barcode,
    name:
      product.product_name_en?.trim() ||
      product.product_name?.trim() ||
      product.generic_name?.trim() ||
      null,
    brand: product.brands?.split(',')[0]?.trim() || product.brands?.trim() || null,
    category,
    scoringCategory,
    isBeverage,
    isPlainWater,
    quantityText: product.quantity?.trim() || null,
    servingSizeG,
    ingredientsText,
    nutritionPer100g,
    nutritionPerServing,
    fruitVegNutPct,
    novaGroup,
    claimsOnPack: extractClaimsFromTags(product.labels_tags),
    allergens,
    imageUrl,
    source: 'openfoodfacts',
    dataQuality: determineDataQuality(nutritionPer100g ?? nutritionPerServing, ingredientsText),
  };
}
