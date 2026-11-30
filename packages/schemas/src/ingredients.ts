import { z } from 'zod';

export const KbSourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
});
export type KbSource = z.infer<typeof KbSourceSchema>;

export const ConcernLevelSchema = z.enum(['low', 'moderate', 'high']);
export type ConcernLevel = z.infer<typeof ConcernLevelSchema>;

export const EvidenceStrengthSchema = z.enum(['strong', 'moderate', 'limited']);
export type EvidenceStrength = z.infer<typeof EvidenceStrengthSchema>;

export const AdditiveCategorySchema = z.enum([
  'colour',
  'preservative',
  'antioxidant',
  'sweetener',
  'emulsifier',
  'stabilizer_thickener',
  'acidity_regulator',
  'flavour_enhancer',
  'raising_agent',
  'anti_caking',
  'humectant',
  'flour_treatment',
  'sequestrant',
  'other',
]);
export type AdditiveCategory = z.infer<typeof AdditiveCategorySchema>;

export const AdditiveEntrySchema = z.object({
  ins: z.string().min(1),
  e_number: z.string().min(1).nullable(),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)).default([]),
  category: AdditiveCategorySchema,
  purpose: z.string().min(1),
  concern_level: ConcernLevelSchema,
  evidence_strength: EvidenceStrengthSchema,
  merits: z.array(z.string().min(1)),
  demerits: z.array(z.string().min(1)),
  who_should_be_careful: z.array(z.string().min(1)),
  regulatory_notes: z.string().min(1),
  sources: z.array(KbSourceSchema).min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  translations: z
    .record(
      z.string(),
      z.object({
        name: z.string().optional(),
        purpose: z.string().optional(),
      }),
    )
    .optional(),
});
export type AdditiveEntry = z.infer<typeof AdditiveEntrySchema>;

export const IngredientCategorySchema = z.enum([
  'grain_flour',
  'sugar_sweetener',
  'oil_fat',
  'dairy',
  'nut_seed_legume',
  'fruit_veg',
  'spice_herb',
  'protein',
  'cocoa_coffee_tea',
  'salt_mineral',
  'water',
  'ferment_culture',
  'starch_fiber',
  'flavour_extract',
  'other',
]);
export type IngredientCategory = z.infer<typeof IngredientCategorySchema>;

export const ProcessingLevelSchema = z.enum([
  'whole',
  'minimally_processed',
  'culinary_ingredient',
  'processed',
  'ultra_processed_marker',
]);
export type ProcessingLevel = z.infer<typeof ProcessingLevelSchema>;

export const IngredientEntrySchema = z.object({
  id: z.string().min(1),
  canonical_name: z.string().min(1),
  aliases: z.array(z.string().min(1)).min(1),
  category: IngredientCategorySchema,
  processing_level: ProcessingLevelSchema,
  summary: z.string().min(1),
  merits: z.array(z.string().min(1)),
  demerits: z.array(z.string().min(1)),
  allergen_tags: z.array(z.string().min(1)).default([]),
  dietary_flags: z.array(z.string().min(1)).default([]),
  concern_level: ConcernLevelSchema,
  evidence_strength: EvidenceStrengthSchema,
  sources: z.array(KbSourceSchema).min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  translations: z
    .record(
      z.string(),
      z.object({
        canonical_name: z.string().optional(),
        summary: z.string().optional(),
      }),
    )
    .optional(),
});
export type IngredientEntry = z.infer<typeof IngredientEntrySchema>;

export const SugarAliasTypeSchema = z.enum([
  'refined_sugar',
  'syrup_concentrate',
  'natural_free_sugar',
  'starch_derived_sugar',
  'milk_sugar',
]);

export const SugarAliasEntrySchema = z.object({
  canonical: z.string().min(1),
  aliases: z.array(z.string().min(1)).min(1),
  type: SugarAliasTypeSchema,
  note: z.string().min(1),
  sources: z.array(KbSourceSchema).min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
});
export type SugarAliasEntry = z.infer<typeof SugarAliasEntrySchema>;

export const FatAliasFlagSchema = z.enum([
  'palm_oil',
  'unspecified_vegetable_oil',
  'trans_fat_risk',
  'interesterified_fat',
  'saturated_animal_fat',
  'unsaturated_plant_oil',
]);

export const FatAliasEntrySchema = z.object({
  canonical: z.string().min(1),
  aliases: z.array(z.string().min(1)).min(1),
  flag: FatAliasFlagSchema,
  trans_fat_risk: z.boolean(),
  note: z.string().min(1),
  sources: z.array(KbSourceSchema).min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
});
export type FatAliasEntry = z.infer<typeof FatAliasEntrySchema>;

export const AdditivesKbSchema = z.array(AdditiveEntrySchema);
export const IngredientsKbSchema = z.array(IngredientEntrySchema);
export const SugarAliasesKbSchema = z.array(SugarAliasEntrySchema);
export const FatAliasesKbSchema = z.array(FatAliasEntrySchema);
