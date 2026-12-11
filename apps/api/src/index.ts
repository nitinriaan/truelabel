export const API_PREFIX = '/api/v1' as const;

export { createApiHandler } from './app.js';
export type { ApiDependencies } from './app.js';
export { InMemoryAuthVerifier, SupabaseAuthVerifier, extractBearerToken } from './auth.js';
export type { AuthenticatedUser, AuthVerifier } from './auth.js';
export { loadKnowledgeBase } from './kb-loader.js';
export type { LoadedKnowledgeBase } from './kb-loader.js';
export { OpenFoodFactsClient } from './off-client.js';
export type { OffClientOptions, OffLookupResult } from './off-client.js';
export { mapOffProductToRecord } from './off-mapper.js';
export type { OffProductPayload } from './off-mapper.js';
export { evaluateProduct, buildAttribution, scoreRequestToProductRecord } from './pipeline.js';
export { SlidingWindowRateLimiter } from './rate-limiter.js';
export type { RateLimiter } from './rate-limiter.js';
export { InMemoryDataRepository, SupabaseDataRepository } from './repository.js';
export type { DataRepository, StoredProductEntry, CachedOcrEntry } from './repository.js';
export { OcrBudgetTracker } from './ocr/budget-tracker.js';
export type { OcrBudgetOptions, OcrAdminStats } from './ocr/budget-tracker.js';
export { HttpVisionOcrProvider } from './ocr/vision-provider.js';
export type {
  VisionOcrProvider,
  VisionProviderInput,
  VisionExtractionResult,
} from './ocr/vision-provider.js';
export { buildSeedEntriesFromFixtures } from './scripts/seed.js';
