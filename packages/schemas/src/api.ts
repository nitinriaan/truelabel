import { z } from 'zod';
import { ClaimCheckResultSchema } from './claims.js';
import {
  DataQualitySchema,
  NutriGradeSchema,
  NutritionPanelSchema,
  ScoreResultSchema,
  ScoringCategorySchema,
} from './scoring.js';

export const BarcodeSchema = z
  .string()
  .trim()
  .regex(/^\d{8,14}$/, 'Barcode must be 8 to 14 digits (EAN/UPC)');

export const ProductSourceSchema = z.enum(['openfoodfacts', 'user_photo', 'verified']);
export type ProductSource = z.infer<typeof ProductSourceSchema>;

export const ProductRecordSchema = z.object({
  barcode: z.string().min(1),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  category: z.string().nullable(),
  scoringCategory: ScoringCategorySchema.default('general'),
  isBeverage: z.boolean().default(false),
  isPlainWater: z.boolean().default(false),
  quantityText: z.string().nullable().default(null),
  servingSizeG: z.number().positive().nullable().default(null),
  ingredientsText: z.string().nullable().default(null),
  nutritionPer100g: NutritionPanelSchema.nullable().default(null),
  nutritionPerServing: NutritionPanelSchema.nullable().default(null),
  fruitVegNutPct: z.number().min(0).max(100).nullable().default(null),
  novaGroup: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .nullable()
    .default(null),
  claimsOnPack: z.array(z.string()).default([]),
  allergens: z.array(z.string()).default([]),
  imageUrl: z.string().url().nullable().default(null),
  source: ProductSourceSchema,
  dataQuality: DataQualitySchema,
});
export type ProductRecord = z.infer<typeof ProductRecordSchema>;

export const AttributionSchema = z.object({
  source: z.string().min(1),
  license: z.string().optional(),
  url: z.string().url().optional(),
  credit: z.string().min(1),
});
export type Attribution = z.infer<typeof AttributionSchema>;

export const ProductApiResponseSchema = z.object({
  product: ProductRecordSchema,
  score: ScoreResultSchema,
  claims: ClaimCheckResultSchema,
  ingredientSummary: z.object({
    totalIngredients: z.number().int().min(0),
    matchedAdditives: z.array(
      z.object({
        ins: z.string(),
        name: z.string(),
        category: z.string(),
        concernLevel: z.enum(['low', 'moderate', 'high']),
        purpose: z.string(),
      }),
    ),
    highConcernAdditives: z.array(z.string()),
    sugarWarnings: z.array(z.string()),
    fatWarnings: z.array(z.string()),
    allergens: z.array(z.string()),
  }),
  attribution: AttributionSchema,
  cached: z.boolean(),
});
export type ProductApiResponse = z.infer<typeof ProductApiResponseSchema>;

export const ScoreRequestSchema = z.object({
  barcode: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  brand: z.string().optional(),
  category: z.string().optional(),
  scoringCategory: ScoringCategorySchema.optional(),
  isBeverage: z.boolean().optional(),
  isPlainWater: z.boolean().optional(),
  servingSizeG: z.number().positive().optional(),
  nutritionPer100g: NutritionPanelSchema.optional(),
  nutritionPerServing: NutritionPanelSchema.optional(),
  fruitVegNutPct: z.number().min(0).max(100).optional(),
  novaGroup: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  ingredientsText: z.string().optional(),
  claimsOnPack: z.array(z.string()).optional(),
  allergens: z.array(z.string()).optional(),
  saveToCommunity: z.boolean().optional(),
  dataQuality: DataQualitySchema.optional(),
});
export type ScoreRequest = z.infer<typeof ScoreRequestSchema>;

export const ReportCorrectionRequestSchema = z.object({
  barcode: BarcodeSchema,
  field: z.enum([
    'name',
    'brand',
    'serving_size_g',
    'ingredients_text',
    'nutrition_per_100g',
    'claims_on_pack',
    'category',
    'other',
  ]),
  suggestedValue: z.string().trim().min(1).max(2000),
  note: z.string().trim().max(1000).optional(),
});
export type ReportCorrectionRequest = z.infer<typeof ReportCorrectionRequestSchema>;

export const ReportCorrectionResponseSchema = z.object({
  id: z.string().min(1),
  barcode: z.string().min(1),
  status: z.enum(['pending', 'reviewed', 'accepted', 'rejected']),
  createdAt: z.string(),
});
export type ReportCorrectionResponse = z.infer<typeof ReportCorrectionResponseSchema>;

export const AlternativeItemSchema = z.object({
  barcode: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().nullable(),
  stars: z.number(),
  grade: NutriGradeSchema,
  starDiff: z.number(),
  reason: z.string().min(1),
});
export type AlternativeItem = z.infer<typeof AlternativeItemSchema>;

export const AlternativesResponseSchema = z.object({
  barcode: z.string().min(1),
  category: z.string().nullable(),
  alternatives: z.array(AlternativeItemSchema),
});
export type AlternativesResponse = z.infer<typeof AlternativesResponseSchema>;
