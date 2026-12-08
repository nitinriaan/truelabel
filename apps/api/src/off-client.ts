import type { ProductRecord } from '@truelabel/schemas';
import { mapOffProductToRecord, type OffProductPayload } from './off-mapper.js';
import type { RateLimiter } from './rate-limiter.js';

export interface OffClientOptions {
  baseUrl?: string;
  userAgent?: string;
  timeoutMs?: number;
  rateLimiter?: RateLimiter;
  fetchImpl?: typeof fetch;
}

export interface OffLookupResult {
  found: boolean;
  rateLimited?: boolean;
  product?: ProductRecord;
}

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'quantity',
  'serving_size',
  'serving_quantity',
  'categories',
  'categories_tags',
  'ingredients_text',
  'ingredients_text_en',
  'nova_group',
  'allergens_tags',
  'labels_tags',
  'states_tags',
  'completeness',
  'image_front_url',
  'image_url',
  'nutriments',
].join(',');

export class OpenFoodFactsClient {
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly rateLimiter?: RateLimiter;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OffClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'https://world.openfoodfacts.org').replace(/\/$/, '');
    this.userAgent =
      options.userAgent ??
      process.env.OFF_USER_AGENT ??
      'TrueLabel/0.1.0 (https://github.com/nitinriaan/truelabel)';
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.rateLimiter = options.rateLimiter;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async fetchProduct(barcode: string): Promise<OffLookupResult> {
    if (this.rateLimiter && !this.rateLimiter.tryConsume()) {
      return { found: false, rateLimited: true };
    }

    const url = `${this.baseUrl}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        headers: {
          'User-Agent': this.userAgent,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 404) {
        return { found: false };
      }

      if (!response.ok) {
        throw new Error(`Open Food Facts returned HTTP ${response.status}`);
      }

      const json = (await response.json()) as {
        status?: number;
        product?: OffProductPayload;
      };

      if (json.status !== 1 || !json.product) {
        return { found: false };
      }

      return {
        found: true,
        product: mapOffProductToRecord(barcode, json.product),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
