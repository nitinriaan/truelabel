import { z } from 'zod';

export const APP_NAME = 'TrueLabel' as const;
export const API_VERSION = 'v1' as const;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.unknown().optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

export * from './scoring.js';
export * from './ingredients.js';
export * from './claims.js';
export * from './api.js';
export * from './ocr.js';
export * from './account.js';
