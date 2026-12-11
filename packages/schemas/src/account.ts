import { z } from 'zod';
import { NutriGradeSchema } from './scoring.js';

export const HealthConditionKeySchema = z.enum([
  'diabetes',
  'hypertension',
  'highCholesterol',
  'kidneyDisease',
  'celiac',
  'children',
  'pregnancy',
]);
export type HealthConditionKeyDto = z.infer<typeof HealthConditionKeySchema>;

export const ChildAgeBandSchema = z.enum(['toddler', 'child', 'teen']);
export type ChildAgeBand = z.infer<typeof ChildAgeBandSchema>;

export const UserProfilePayloadSchema = z.object({
  conditions: z.array(HealthConditionKeySchema).max(10).default([]),
  allergies: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  childAgeBand: ChildAgeBandSchema.nullable().default(null),
  language: z.string().trim().min(2).max(10).default('en'),
  localOnly: z.boolean().default(false),
  updatedAt: z.string().optional(),
});
export type UserProfilePayload = z.infer<typeof UserProfilePayloadSchema>;

export const ScanHistoryItemSchema = z.object({
  id: z.string().min(1),
  barcode: z.string().nullable(),
  productName: z.string().nullable().default(null),
  brand: z.string().nullable().default(null),
  stars: z.number().nullable(),
  grade: NutriGradeSchema.nullable(),
  scannedAt: z.string(),
});
export type ScanHistoryItem = z.infer<typeof ScanHistoryItemSchema>;

export const AddScanHistoryRequestSchema = z.object({
  barcode: z.string().trim().min(1).max(32).nullable(),
  productName: z.string().trim().max(200).nullable().optional(),
  brand: z.string().trim().max(120).nullable().optional(),
  stars: z.number().min(0.5).max(5).nullable().optional(),
  grade: NutriGradeSchema.nullable().optional(),
});
export type AddScanHistoryRequest = z.infer<typeof AddScanHistoryRequestSchema>;

export const ScanHistoryListResponseSchema = z.object({
  items: z.array(ScanHistoryItemSchema),
});
export type ScanHistoryListResponse = z.infer<typeof ScanHistoryListResponseSchema>;

export const AccountExportSchema = z.object({
  exportedAt: z.string(),
  appVersion: z.string(),
  account: z.object({
    mode: z.enum(['authenticated', 'guest_local']),
    userId: z.string().nullable(),
    email: z.string().nullable(),
  }),
  profile: UserProfilePayloadSchema,
  scanHistory: z.array(ScanHistoryItemSchema),
});
export type AccountExport = z.infer<typeof AccountExportSchema>;

export const DeleteAccountResponseSchema = z.object({
  deleted: z.boolean(),
  deletedAt: z.string(),
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>;
