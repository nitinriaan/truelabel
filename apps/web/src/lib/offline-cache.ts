import type { ProductApiResponse } from '@truelabel/schemas';
import { normalizeBarcode } from './barcode-utils.js';

export const OFFLINE_CACHE_KEY = 'truelabel:scanned-products:v1';
const MAX_CACHED_PRODUCTS = 100;

function isProductApiResponse(value: unknown): value is ProductApiResponse {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const product = v.product as Record<string, unknown> | undefined;
  const score = v.score as Record<string, unknown> | undefined;
  return Boolean(
    product &&
    typeof product.barcode === 'string' &&
    score &&
    typeof score.nutriScore === 'object' &&
    typeof score.stars === 'object' &&
    typeof score.trafficLights === 'object',
  );
}

export interface CachedProductEntry {
  barcode: string;
  cachedAt: string;
  data: ProductApiResponse;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export class OfflineProductCache {
  private readonly storage: Storage | null;
  private readonly maxEntries: number;

  constructor(storage: Storage | null = getDefaultStorage(), maxEntries = MAX_CACHED_PRODUCTS) {
    this.storage = storage;
    this.maxEntries = maxEntries;
  }

  list(): CachedProductEntry[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      const valid: CachedProductEntry[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const candidate = item as { barcode?: unknown; cachedAt?: unknown; data?: unknown };
        if (typeof candidate.barcode !== 'string' || typeof candidate.cachedAt !== 'string') {
          continue;
        }
        if (isProductApiResponse(candidate.data)) {
          valid.push({
            barcode: candidate.barcode,
            cachedAt: candidate.cachedAt,
            data: candidate.data,
          });
        }
      }
      return valid;
    } catch {
      return [];
    }
  }

  get(barcode: string): CachedProductEntry | null {
    const normalized = normalizeBarcode(barcode) ?? barcode.trim();
    return this.list().find((entry) => entry.barcode === normalized) ?? null;
  }

  put(data: ProductApiResponse, now = new Date()): void {
    if (!this.storage) return;
    const existing = this.list().filter((entry) => entry.barcode !== data.product.barcode);
    const next: CachedProductEntry[] = [
      {
        barcode: data.product.barcode,
        cachedAt: now.toISOString(),
        data,
      },
      ...existing,
    ].slice(0, this.maxEntries);

    try {
      this.storage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Trim aggressively if quota is tight.
      try {
        this.storage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(next.slice(0, 20)));
      } catch {
        // Ignore non-critical storage failures (e.g., private browsing quota 0).
      }
    }
  }

  clear(): void {
    try {
      this.storage?.removeItem(OFFLINE_CACHE_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }
}

export type ProductFetchOutcome =
  | {
      status: 'ok';
      data: ProductApiResponse;
      fromOfflineCache: boolean;
      cachedAt: string;
    }
  | {
      status: 'invalid_barcode';
      barcode: string;
    }
  | {
      status: 'not_found';
      barcode: string;
      message: string;
    }
  | {
      status: 'offline_miss';
      barcode: string;
    }
  | {
      status: 'error';
      barcode: string;
      message: string;
    };

const inFlightProductFetches = new Map<string, Promise<ProductFetchOutcome>>();

export function prefetchProduct(rawBarcode: string): Promise<ProductFetchOutcome> | null {
  const normalized = normalizeBarcode(rawBarcode);
  if (!normalized) return null;
  const existing = inFlightProductFetches.get(normalized);
  if (existing) return existing;
  const promise = fetchProductWithOfflineFallback(normalized).finally(() => {
    inFlightProductFetches.delete(normalized);
  });
  inFlightProductFetches.set(normalized, promise);
  return promise;
}

export async function fetchProductWithOfflineFallback(
  rawBarcode: string,
  options: {
    fetchImpl?: typeof fetch;
    cache?: OfflineProductCache;
  } = {},
): Promise<ProductFetchOutcome> {
  const normalized = normalizeBarcode(rawBarcode);
  if (!normalized) {
    return { status: 'invalid_barcode', barcode: rawBarcode };
  }

  if (!options.fetchImpl && !options.cache) {
    const existing = inFlightProductFetches.get(normalized);
    if (existing) return existing;
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const cache = options.cache ?? new OfflineProductCache();

  try {
    const response = await fetchFn(`/api/v1/product/${encodeURIComponent(normalized)}`, {
      headers: { accept: 'application/json' },
    });

    if (response.ok) {
      const json = (await response.json()) as unknown;
      if (!isProductApiResponse(json)) {
        return {
          status: 'error',
          barcode: normalized,
          message: 'Received an invalid product payload from the server.',
        };
      }
      const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const existing = isBrowserOffline ? cache.get(normalized) : null;
      const now = new Date().toISOString();
      if (!isBrowserOffline) {
        cache.put(json);
      }
      return {
        status: 'ok',
        data: json,
        fromOfflineCache: isBrowserOffline,
        cachedAt: existing?.cachedAt ?? now,
      };
    }

    if (response.status === 404) {
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return {
        status: 'not_found',
        barcode: normalized,
        message:
          payload?.error?.message ??
          'Barcode not found in database. Label-photo OCR fallback arrives in Phase 7.',
      };
    }

    const offlineHit = cache.get(normalized);
    if (offlineHit) {
      return {
        status: 'ok',
        data: offlineHit.data,
        fromOfflineCache: true,
        cachedAt: offlineHit.cachedAt,
      };
    }

    return {
      status: 'error',
      barcode: normalized,
      message: `Lookup failed with status ${response.status}.`,
    };
  } catch {
    const offlineHit = cache.get(normalized);
    if (offlineHit) {
      return {
        status: 'ok',
        data: offlineHit.data,
        fromOfflineCache: true,
        cachedAt: offlineHit.cachedAt,
      };
    }
    return {
      status: 'offline_miss',
      barcode: normalized,
    };
  }
}
