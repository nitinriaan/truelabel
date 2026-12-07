import { z } from 'zod';
import { KbSourceSchema } from './ingredients.js';

export const ClaimCategorySchema = z.enum([
  'grain',
  'sugar',
  'fruit',
  'naturalness',
  'protein',
  'fat',
  'marketing',
  'serving_size',
]);
export type ClaimCategory = z.infer<typeof ClaimCategorySchema>;

export const ClaimCheckTypeSchema = z.enum([
  'multigrain_refined_first',
  'whole_wheat_maida',
  'no_added_sugar',
  'sugar_free',
  'real_fruit',
  'natural_pure',
  'high_protein',
  'source_of_protein',
  'low_fat',
  'light_diet',
  'marketing_healthy_immunity_energy',
  'tiny_serving_size',
]);
export type ClaimCheckType = z.infer<typeof ClaimCheckTypeSchema>;

export const ClaimVerdictSchema = z.enum([
  'misleading',
  'caution',
  'unverified_marketing',
  'verified_ok',
]);
export type ClaimVerdict = z.infer<typeof ClaimVerdictSchema>;

export const ClaimRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: ClaimCategorySchema,
  trigger_phrases: z.array(z.string().min(1)),
  check_type: ClaimCheckTypeSchema,
  thresholds: z.record(z.string(), z.number()).optional(),
  regulation: z.string().min(1),
  summary: z.string().min(1),
  sources: z.array(KbSourceSchema).min(1),
  last_reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
});
export type ClaimRule = z.infer<typeof ClaimRuleSchema>;

export const ClaimsRulesKbSchema = z.array(ClaimRuleSchema);

export const ClaimFlagSchema = z.object({
  ruleId: z.string().min(1),
  ruleName: z.string().min(1),
  category: ClaimCategorySchema,
  matchedClaim: z.string().min(1),
  verdict: z.enum(['misleading', 'caution', 'unverified_marketing']),
  message: z.string().min(1),
  evidence: z.array(z.string().min(1)).min(1),
  regulation: z.string().min(1),
  sources: z.array(KbSourceSchema).min(1),
});
export type ClaimFlag = z.infer<typeof ClaimFlagSchema>;

export const ClaimPassedCheckSchema = z.object({
  ruleId: z.string().min(1),
  matchedClaim: z.string().min(1),
  message: z.string().min(1),
});
export type ClaimPassedCheck = z.infer<typeof ClaimPassedCheckSchema>;

export const ClaimCheckResultSchema = z.object({
  checkedClaims: z.array(z.string()),
  flags: z.array(ClaimFlagSchema),
  passedChecks: z.array(ClaimPassedCheckSchema),
});
export type ClaimCheckResult = z.infer<typeof ClaimCheckResultSchema>;
