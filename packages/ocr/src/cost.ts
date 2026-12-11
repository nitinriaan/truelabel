import type { OcrProviderName } from '@truelabel/schemas';

/**
 * Conservative per-scan cost estimate in USD for compressed 1024px food label images.
 * Reflects representative low-cost vision-LLM pricing (~300-600 image+prompt tokens + ~250 JSON output tokens).
 */
export const VISION_COST_PER_SCAN_USD: Record<OcrProviderName, number> = {
  gemini: 0.0004,
  openai: 0.0015,
  tesseract_fallback: 0,
  cache: 0,
};

export function estimateVisionOcrCostUsd(provider: OcrProviderName): number {
  return VISION_COST_PER_SCAN_USD[provider] ?? 0;
}

export function normalizeMonthKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function normalizeDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
