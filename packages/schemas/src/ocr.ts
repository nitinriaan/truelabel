import { z } from 'zod';
import { BarcodeSchema } from './api.js';

export const OcrNutritionBasisSchema = z.enum(['per_100g', 'per_serving', 'unknown']);
export type OcrNutritionBasis = z.infer<typeof OcrNutritionBasisSchema>;

export const OcrExtractedNutritionSchema = z.object({
  energy_kcal: z.number().min(0).nullable(),
  energy_kj: z.number().min(0).nullable(),
  fat_g: z.number().min(0).nullable(),
  sat_fat_g: z.number().min(0).nullable(),
  trans_fat_g: z.number().min(0).nullable(),
  carbs_g: z.number().min(0).nullable(),
  sugars_g: z.number().min(0).nullable(),
  added_sugars_g: z.number().min(0).nullable(),
  fiber_g: z.number().min(0).nullable(),
  protein_g: z.number().min(0).nullable(),
  sodium_mg: z.number().min(0).nullable(),
  salt_g: z.number().min(0).nullable(),
});
export type OcrExtractedNutrition = z.infer<typeof OcrExtractedNutritionSchema>;

export const OcrExtractionSchema = z.object({
  product_name: z.string().nullable(),
  brand: z.string().nullable(),
  serving_size_g: z.number().positive().nullable(),
  servings_per_pack: z.number().positive().nullable(),
  nutrition_basis: OcrNutritionBasisSchema,
  nutrition: OcrExtractedNutritionSchema,
  ingredients_text: z.string().nullable(),
  claims_on_pack: z.array(z.string()),
  allergens: z.array(z.string()),
  confidence: z.object({
    overall: z.number().min(0).max(1),
    fields_needing_review: z.array(z.string()),
  }),
});
export type OcrExtraction = z.infer<typeof OcrExtractionSchema>;

export const OcrMimeTypeSchema = z.enum(['image/jpeg', 'image/png', 'image/webp']);
export type OcrMimeType = z.infer<typeof OcrMimeTypeSchema>;

export const OcrProviderNameSchema = z.enum(['gemini', 'openai', 'tesseract_fallback', 'cache']);
export type OcrProviderName = z.infer<typeof OcrProviderNameSchema>;

export const OcrRequestSchema = z.object({
  imageBase64: z.string().min(16).max(5_800_000),
  mimeType: OcrMimeTypeSchema.default('image/jpeg'),
  imageHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  barcode: BarcodeSchema.optional(),
  mode: z.enum(['auto', 'vision', 'local_fallback']).default('auto'),
});
export type OcrRequest = z.infer<typeof OcrRequestSchema>;

export const OcrBudgetStatusSchema = z.object({
  monthKey: z.string().min(1),
  spentUsd: z.number().min(0),
  capUsd: z.number().min(0),
  capReached: z.boolean(),
  remainingDailyIp: z.number().int().min(0),
  dailyIpLimit: z.number().int().min(1),
});
export type OcrBudgetStatus = z.infer<typeof OcrBudgetStatusSchema>;

export const OcrResponseSchema = z.object({
  status: z.enum(['ok', 'fallback_required']),
  provider: OcrProviderNameSchema,
  cached: z.boolean(),
  imageHash: z.string().min(1),
  extraction: OcrExtractionSchema.nullable(),
  estimatedCostUsd: z.number().min(0),
  budgetStatus: OcrBudgetStatusSchema,
  notice: z.string().optional(),
});
export type OcrResponse = z.infer<typeof OcrResponseSchema>;
