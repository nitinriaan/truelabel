import { z } from 'zod';

export const DataQualitySchema = z.enum(['verified', 'complete', 'partial', 'unverified']);
export type DataQuality = z.infer<typeof DataQualitySchema>;

export const ScoringCategorySchema = z.enum(['general', 'beverage', 'added_fat', 'cheese']);
export type ScoringCategory = z.infer<typeof ScoringCategorySchema>;

export const TrafficLightLevelSchema = z.enum(['green', 'yellow', 'red']);
export type TrafficLightLevel = z.infer<typeof TrafficLightLevelSchema>;

export const NutriGradeSchema = z.enum(['A', 'B', 'C', 'D', 'E']);
export type NutriGrade = z.infer<typeof NutriGradeSchema>;

export const NutritionPanelSchema = z.object({
  energyKcal: z.number().min(0).optional(),
  energyKj: z.number().min(0).optional(),
  fatG: z.number().min(0).optional(),
  saturatedFatG: z.number().min(0).optional(),
  transFatG: z.number().min(0).optional(),
  carbsG: z.number().min(0).optional(),
  sugarsG: z.number().min(0).optional(),
  addedSugarsG: z.number().min(0).optional(),
  fiberG: z.number().min(0).optional(),
  proteinG: z.number().min(0).optional(),
  sodiumMg: z.number().min(0).optional(),
  saltG: z.number().min(0).optional(),
});
export type NutritionPanel = z.infer<typeof NutritionPanelSchema>;

export const ScoringProductInputSchema = z.object({
  barcode: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  category: ScoringCategorySchema.optional(),
  isBeverage: z.boolean().optional(),
  isPlainWater: z.boolean().optional(),
  servingSizeG: z.number().positive().optional(),
  nutritionPer100g: NutritionPanelSchema.optional(),
  nutritionPerServing: NutritionPanelSchema.optional(),
  fruitVegNutPct: z.number().min(0).max(100).optional(),
  novaGroup: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  ingredientsText: z.string().optional(),
  claimsOnPack: z.array(z.string()).optional(),
  highConcernAdditives: z.array(z.string()).optional(),
  dataQuality: DataQualitySchema.optional(),
});
export type ScoringProductInput = z.infer<typeof ScoringProductInputSchema>;

export const StarAdjustmentSchema = z.object({
  label: z.string(),
  delta: z.number(),
  reason: z.string(),
});
export type StarAdjustment = z.infer<typeof StarAdjustmentSchema>;

export const TrafficLightEntrySchema = z.object({
  value: z.number(),
  level: TrafficLightLevelSchema,
  perServing: z.number().optional(),
  pctDaily: z.number().optional(),
});
export type TrafficLightEntry = z.infer<typeof TrafficLightEntrySchema>;

export const ScoreResultSchema = z.object({
  status: z.enum(['ok', 'incomplete']),
  missingFields: z.array(z.string()),
  nutriScore: z.object({
    points: z.number(),
    negative: z.number(),
    positive: z.number(),
    grade: NutriGradeSchema,
  }),
  stars: z.object({
    base: z.number(),
    adjusted: z.number(),
    adjustments: z.array(StarAdjustmentSchema),
  }),
  trafficLights: z.object({
    fat: TrafficLightEntrySchema,
    saturatedFat: TrafficLightEntrySchema,
    sugars: TrafficLightEntrySchema,
    salt: TrafficLightEntrySchema,
  }),
  nova: z.object({
    group: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    source: z.enum(['openfoodfacts', 'estimated']),
    triggers: z.array(z.string()),
  }),
  pros: z.array(z.string()),
  cons: z.array(z.string()),
  dataQuality: DataQualitySchema,
  methodVersion: z.string(),
  derivedFromServing: z.boolean().optional(),
});
export type ScoreResult = z.infer<typeof ScoreResultSchema>;
