import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AddScanHistoryRequest,
  ChildAgeBand,
  HealthConditionKeyDto,
  NutriGrade,
  NutritionPanel,
  OcrExtraction,
  OcrProviderName,
  ProductRecord,
  ReportCorrectionRequest,
  ReportCorrectionResponse,
  ScanHistoryItem,
  ScoringCategory,
  UserProfilePayload,
} from '@truelabel/schemas';

export interface CachedOcrEntry {
  imageHash: string;
  barcode: string | null;
  provider: OcrProviderName;
  extraction: OcrExtraction;
  estimatedCostUsd: number;
}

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
  getOcrCache(params: { imageHash?: string; barcode?: string }): Promise<CachedOcrEntry | null>;
  upsertOcrCache(entry: CachedOcrEntry): Promise<void>;
  getUserProfile(userId: string): Promise<UserProfilePayload | null>;
  upsertUserProfile(userId: string, profile: UserProfilePayload): Promise<UserProfilePayload>;
  deleteUserProfile(userId: string): Promise<void>;
  listScanHistory(userId: string, limit?: number): Promise<ScanHistoryItem[]>;
  addScanHistory(userId: string, input: AddScanHistoryRequest): Promise<ScanHistoryItem>;
  clearScanHistory(userId: string): Promise<void>;
}

/**
 * In-memory repository for deterministic unit/integration testing and zero-DB local runs.
 */
export class InMemoryDataRepository implements DataRepository {
  private readonly products = new Map<string, StoredProductEntry>();
  private readonly corrections: Array<ReportCorrectionRequest & ReportCorrectionResponse> = [];
  private readonly ocrByHash = new Map<string, CachedOcrEntry>();
  private readonly ocrByBarcode = new Map<string, CachedOcrEntry>();
  private readonly profiles = new Map<string, UserProfilePayload>();
  private readonly scanHistory = new Map<string, ScanHistoryItem[]>();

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

  async getOcrCache(params: {
    imageHash?: string;
    barcode?: string;
  }): Promise<CachedOcrEntry | null> {
    if (params.imageHash) {
      const byHash = this.ocrByHash.get(params.imageHash);
      if (byHash) return byHash;
    }
    if (params.barcode) {
      const byBarcode = this.ocrByBarcode.get(params.barcode);
      if (byBarcode) return byBarcode;
    }
    return null;
  }

  async upsertOcrCache(entry: CachedOcrEntry): Promise<void> {
    this.ocrByHash.set(entry.imageHash, entry);
    if (entry.barcode) {
      this.ocrByBarcode.set(entry.barcode, entry);
    }
  }

  async getUserProfile(userId: string): Promise<UserProfilePayload | null> {
    return this.profiles.get(userId) ?? null;
  }

  async upsertUserProfile(
    userId: string,
    profile: UserProfilePayload,
  ): Promise<UserProfilePayload> {
    const sanitized: UserProfilePayload = profile.localOnly
      ? {
          conditions: [],
          allergies: [],
          childAgeBand: null,
          language: profile.language,
          localOnly: true,
          updatedAt: new Date().toISOString(),
        }
      : {
          ...profile,
          updatedAt: new Date().toISOString(),
        };
    this.profiles.set(userId, sanitized);
    return sanitized;
  }

  async deleteUserProfile(userId: string): Promise<void> {
    this.profiles.delete(userId);
  }

  async listScanHistory(userId: string, limit = 100): Promise<ScanHistoryItem[]> {
    const items = this.scanHistory.get(userId) ?? [];
    return items.slice(0, limit);
  }

  async addScanHistory(userId: string, input: AddScanHistoryRequest): Promise<ScanHistoryItem> {
    const existing = this.scanHistory.get(userId) ?? [];
    const product = input.barcode ? this.products.get(input.barcode) : null;
    const item: ScanHistoryItem = {
      id: randomUUID(),
      barcode: input.barcode,
      productName: input.productName ?? product?.record.name ?? null,
      brand: input.brand ?? product?.record.brand ?? null,
      stars: input.stars ?? product?.stars ?? null,
      grade: input.grade ?? product?.grade ?? null,
      scannedAt: new Date().toISOString(),
    };
    const filtered = input.barcode
      ? existing.filter((row) => row.barcode !== input.barcode)
      : existing;
    this.scanHistory.set(userId, [item, ...filtered].slice(0, 200));
    return item;
  }

  async clearScanHistory(userId: string): Promise<void> {
    this.scanHistory.delete(userId);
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

  async getOcrCache(params: {
    imageHash?: string;
    barcode?: string;
  }): Promise<CachedOcrEntry | null> {
    if (params.imageHash) {
      const { data, error } = await this.client
        .from('ocr_cache')
        .select('image_hash, barcode, provider, extraction, estimated_cost_usd')
        .eq('image_hash', params.imageHash)
        .maybeSingle();
      if (!error && data) {
        return {
          imageHash: String(data.image_hash),
          barcode: data.barcode ? String(data.barcode) : null,
          provider: data.provider as OcrProviderName,
          extraction: data.extraction as OcrExtraction,
          estimatedCostUsd: Number(data.estimated_cost_usd ?? 0),
        };
      }
    }
    if (params.barcode) {
      const { data, error } = await this.client
        .from('ocr_cache')
        .select('image_hash, barcode, provider, extraction, estimated_cost_usd')
        .eq('barcode', params.barcode)
        .maybeSingle();
      if (!error && data) {
        return {
          imageHash: String(data.image_hash),
          barcode: data.barcode ? String(data.barcode) : null,
          provider: data.provider as OcrProviderName,
          extraction: data.extraction as OcrExtraction,
          estimatedCostUsd: Number(data.estimated_cost_usd ?? 0),
        };
      }
    }
    return null;
  }

  async upsertOcrCache(entry: CachedOcrEntry): Promise<void> {
    const { error } = await this.client.from('ocr_cache').upsert(
      {
        image_hash: entry.imageHash,
        barcode: entry.barcode,
        provider: entry.provider,
        extraction: entry.extraction,
        estimated_cost_usd: entry.estimatedCostUsd,
      },
      { onConflict: 'image_hash' },
    );
    if (error) {
      throw new Error(`Supabase upsertOcrCache failed: ${error.message}`);
    }
  }

  async getUserProfile(userId: string): Promise<UserProfilePayload | null> {
    const { data, error } = await this.client
      .from('profiles')
      .select(
        'conditions, allergies, is_pregnant, child_age_band, language, local_only, updated_at',
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase getUserProfile failed: ${error.message}`);
    }
    if (!data) return null;

    const rawConditions = Array.isArray(data.conditions) ? (data.conditions as string[]) : [];
    const conditionSet = new Set<HealthConditionKeyDto>(rawConditions as HealthConditionKeyDto[]);
    if (data.is_pregnant) {
      conditionSet.add('pregnancy');
    }

    return {
      conditions: Array.from(conditionSet),
      allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
      childAgeBand: (data.child_age_band as ChildAgeBand | null) ?? null,
      language: typeof data.language === 'string' ? data.language : 'en',
      localOnly: Boolean(data.local_only),
      ...(data.updated_at ? { updatedAt: String(data.updated_at) } : {}),
    };
  }

  async upsertUserProfile(
    userId: string,
    profile: UserProfilePayload,
  ): Promise<UserProfilePayload> {
    const conditions = profile.localOnly ? [] : profile.conditions;
    const allergies = profile.localOnly ? [] : profile.allergies;
    const childAgeBand = profile.localOnly ? null : profile.childAgeBand;
    const isPregnant = !profile.localOnly && conditions.includes('pregnancy');

    const { data, error } = await this.client
      .from('profiles')
      .upsert(
        {
          user_id: userId,
          conditions,
          allergies,
          is_pregnant: isPregnant,
          child_age_band: childAgeBand,
          language: profile.language,
          local_only: profile.localOnly,
        },
        { onConflict: 'user_id' },
      )
      .select('updated_at')
      .single();

    if (error) {
      throw new Error(`Supabase upsertUserProfile failed: ${error.message}`);
    }

    return {
      conditions,
      allergies,
      childAgeBand,
      language: profile.language,
      localOnly: profile.localOnly,
      ...(data?.updated_at ? { updatedAt: String(data.updated_at) } : {}),
    };
  }

  async deleteUserProfile(userId: string): Promise<void> {
    const { error } = await this.client.from('profiles').delete().eq('user_id', userId);
    if (error) {
      throw new Error(`Supabase deleteUserProfile failed: ${error.message}`);
    }
  }

  async listScanHistory(userId: string, limit = 100): Promise<ScanHistoryItem[]> {
    const { data, error } = await this.client
      .from('scan_history')
      .select('id, barcode, product_name, brand, stars, grade, scanned_at')
      .eq('user_id', userId)
      .order('scanned_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`Supabase listScanHistory failed: ${error.message}`);
    }

    return (data ?? []).map((row) => ({
      id: String(row.id),
      barcode: row.barcode ? String(row.barcode) : null,
      productName: row.product_name ? String(row.product_name) : null,
      brand: row.brand ? String(row.brand) : null,
      stars:
        typeof row.stars === 'number' ? row.stars : row.stars !== null ? Number(row.stars) : null,
      grade: (row.grade as NutriGrade | null) ?? null,
      scannedAt: String(row.scanned_at),
    }));
  }

  async addScanHistory(userId: string, input: AddScanHistoryRequest): Promise<ScanHistoryItem> {
    if (input.barcode) {
      await this.client
        .from('scan_history')
        .delete()
        .eq('user_id', userId)
        .eq('barcode', input.barcode);
    }

    const { data, error } = await this.client
      .from('scan_history')
      .insert({
        user_id: userId,
        barcode: input.barcode,
        product_name: input.productName ?? null,
        brand: input.brand ?? null,
        stars: input.stars ?? null,
        grade: input.grade ?? null,
      })
      .select('id, barcode, product_name, brand, stars, grade, scanned_at')
      .single();

    if (error || !data) {
      throw new Error(`Supabase addScanHistory failed: ${error?.message ?? 'no row returned'}`);
    }

    return {
      id: String(data.id),
      barcode: data.barcode ? String(data.barcode) : null,
      productName: data.product_name ? String(data.product_name) : null,
      brand: data.brand ? String(data.brand) : null,
      stars:
        typeof data.stars === 'number'
          ? data.stars
          : data.stars !== null
            ? Number(data.stars)
            : null,
      grade: (data.grade as NutriGrade | null) ?? null,
      scannedAt: String(data.scanned_at),
    };
  }

  async clearScanHistory(userId: string): Promise<void> {
    const { error } = await this.client.from('scan_history').delete().eq('user_id', userId);
    if (error) {
      throw new Error(`Supabase clearScanHistory failed: ${error.message}`);
    }
  }
}
