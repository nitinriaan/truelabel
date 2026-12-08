import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  NutriGrade,
  NutritionPanel,
  ProductRecord,
  ReportCorrectionRequest,
  ReportCorrectionResponse,
  ScoringCategory,
} from '@truelabel/schemas';

export interface StoredProductEntry {
  record: ProductRecord;
  stars?: number;
  grade?: NutriGrade;
  ingredientsParsed?: unknown;
}

export interface DataRepository {
  getProduct(barcode: string): Promise<StoredProductEntry | null>;
  upsertProduct(entry: StoredProductEntry): Promise<void>;
  findAlternatives(params: {
    category: string | null;
    excludeBarcode: string;
    minStars: number;
    limit: number;
  }): Promise<StoredProductEntry[]>;
  createCorrection(input: ReportCorrectionRequest): Promise<ReportCorrectionResponse>;
}

/**
 * In-memory repository for deterministic unit/integration testing and zero-DB local runs.
 */
export class InMemoryDataRepository implements DataRepository {
  private readonly products = new Map<string, StoredProductEntry>();
  private readonly corrections: Array<ReportCorrectionRequest & ReportCorrectionResponse> = [];

  constructor(initialProducts: StoredProductEntry[] = []) {
    for (const item of initialProducts) {
      this.products.set(item.record.barcode, item);
    }
  }

  async getProduct(barcode: string): Promise<StoredProductEntry | null> {
    return this.products.get(barcode) ?? null;
  }

  async upsertProduct(entry: StoredProductEntry): Promise<void> {
    this.products.set(entry.record.barcode, entry);
  }

  async findAlternatives(params: {
    category: string | null;
    excludeBarcode: string;
    minStars: number;
    limit: number;
  }): Promise<StoredProductEntry[]> {
    if (!params.category) return [];
    const targetCategory = params.category.toLowerCase();

    return Array.from(this.products.values())
      .filter(
        (item) =>
          item.record.barcode !== params.excludeBarcode &&
          item.record.category?.toLowerCase() === targetCategory &&
          (item.stars ?? 0) > params.minStars,
      )
      .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0))
      .slice(0, params.limit);
  }

  async createCorrection(input: ReportCorrectionRequest): Promise<ReportCorrectionResponse> {
    const id = `corr-${this.corrections.length + 1}`;
    const createdAt = new Date().toISOString();
    const row = {
      ...input,
      id,
      status: 'pending' as const,
      createdAt,
    };
    this.corrections.push(row);
    return {
      id: row.id,
      barcode: row.barcode,
      status: row.status,
      createdAt: row.createdAt,
    };
  }

  getCorrections(): ReadonlyArray<ReportCorrectionRequest & ReportCorrectionResponse> {
    return this.corrections;
  }
}

interface SupabaseProductRow {
  barcode: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  scoring_category: ScoringCategory;
  is_beverage: boolean;
  quantity_text: string | null;
  serving_size_g: number | null;
  ingredients_text: string | null;
  ingredients_parsed: unknown;
  nutrition_per_100g: NutritionPanel | null;
  fruit_veg_nut_pct: number | null;
  nova_group: 1 | 2 | 3 | 4 | null;
  claims_on_pack: string[] | null;
  allergens: string[] | null;
  image_url: string | null;
  stars: number | null;
  grade: NutriGrade | null;
  source: ProductRecord['source'];
  data_quality: ProductRecord['dataQuality'];
}

function rowToStoredEntry(row: SupabaseProductRow): StoredProductEntry {
  return {
    record: {
      barcode: row.barcode,
      name: row.name,
      brand: row.brand,
      category: row.category,
      scoringCategory: row.scoring_category,
      isBeverage: row.is_beverage,
      isPlainWater: false,
      quantityText: row.quantity_text,
      servingSizeG: row.serving_size_g,
      ingredientsText: row.ingredients_text,
      nutritionPer100g: row.nutrition_per_100g,
      nutritionPerServing: null,
      fruitVegNutPct: row.fruit_veg_nut_pct,
      novaGroup: row.nova_group,
      claimsOnPack: row.claims_on_pack ?? [],
      allergens: row.allergens ?? [],
      imageUrl: row.image_url,
      source: row.source,
      dataQuality: row.data_quality,
    },
    ...(row.stars !== null ? { stars: row.stars } : {}),
    ...(row.grade !== null ? { grade: row.grade } : {}),
    ingredientsParsed: row.ingredients_parsed,
  };
}

/**
 * Production Supabase repository using service-role key for server-managed writes.
 */
export class SupabaseDataRepository implements DataRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async getProduct(barcode: string): Promise<StoredProductEntry | null> {
    const { data, error } = await this.client
      .from('products')
      .select('*')
      .eq('barcode', barcode)
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase getProduct failed: ${error.message}`);
    }
    if (!data) return null;
    return rowToStoredEntry(data as SupabaseProductRow);
  }

  async upsertProduct(entry: StoredProductEntry): Promise<void> {
    const { record } = entry;
    const payload = {
      barcode: record.barcode,
      name: record.name,
      brand: record.brand,
      category: record.category,
      scoring_category: record.scoringCategory,
      is_beverage: record.isBeverage,
      quantity_text: record.quantityText,
      serving_size_g: record.servingSizeG,
      ingredients_text: record.ingredientsText,
      ingredients_parsed: entry.ingredientsParsed ?? null,
      nutrition_per_100g: record.nutritionPer100g,
      fruit_veg_nut_pct: record.fruitVegNutPct,
      nova_group: record.novaGroup,
      claims_on_pack: record.claimsOnPack,
      allergens: record.allergens,
      image_url: record.imageUrl,
      stars: entry.stars ?? null,
      grade: entry.grade ?? null,
      source: record.source,
      data_quality: record.dataQuality,
    };

    const { error } = await this.client.from('products').upsert(payload, { onConflict: 'barcode' });

    if (error) {
      throw new Error(`Supabase upsertProduct failed: ${error.message}`);
    }
  }

  async findAlternatives(params: {
    category: string | null;
    excludeBarcode: string;
    minStars: number;
    limit: number;
  }): Promise<StoredProductEntry[]> {
    if (!params.category) return [];

    const { data, error } = await this.client
      .from('products')
      .select('*')
      .eq('category', params.category)
      .neq('barcode', params.excludeBarcode)
      .gt('stars', params.minStars)
      .order('stars', { ascending: false })
      .limit(params.limit);

    if (error) {
      throw new Error(`Supabase findAlternatives failed: ${error.message}`);
    }

    return ((data ?? []) as SupabaseProductRow[]).map(rowToStoredEntry);
  }

  async createCorrection(input: ReportCorrectionRequest): Promise<ReportCorrectionResponse> {
    const { data, error } = await this.client
      .from('corrections')
      .insert({
        barcode: input.barcode,
        field: input.field,
        suggested_value: input.suggestedValue,
        note: input.note ?? null,
      })
      .select('id, barcode, status, created_at')
      .single();

    if (error || !data) {
      throw new Error(`Supabase createCorrection failed: ${error?.message ?? 'no row returned'}`);
    }

    return {
      id: String(data.id),
      barcode: String(data.barcode),
      status: data.status as ReportCorrectionResponse['status'],
      createdAt: String(data.created_at),
    };
  }
}
