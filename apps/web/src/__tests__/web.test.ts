import type { ProductApiResponse } from '@truelabel/schemas';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyCameraError,
  isCameraContextAllowed,
  normalizeBarcode,
} from '../lib/barcode-utils.js';
import {
  fetchProductWithOfflineFallback,
  OFFLINE_CACHE_KEY,
  OfflineProductCache,
} from '../lib/offline-cache.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      return store.get(key) ?? null;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key) {
      store.delete(key);
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

function makeSampleResponse(barcode = '8901000000002'): ProductApiResponse {
  return {
    product: {
      barcode,
      name: 'Packaged Toned Milk Dahi (Curd)',
      brand: 'TrueLabel Fixture',
      category: 'general',
      scoringCategory: 'general',
      isBeverage: false,
      isPlainWater: false,
      quantityText: null,
      servingSizeG: 100,
      ingredientsText: 'Pasteurized Toned Milk, Active Lactic Culture',
      nutritionPer100g: {
        energyKcal: 60,
        fatG: 3,
        saturatedFatG: 1.9,
        sugarsG: 4.5,
        sodiumMg: 50,
        fiberG: 0,
        proteinG: 3.5,
      },
      nutritionPerServing: null,
      fruitVegNutPct: 0,
      novaGroup: 1,
      claimsOnPack: [],
      allergens: [],
      imageUrl: null,
      source: 'verified',
      dataQuality: 'verified',
    },
    score: {
      status: 'ok',
      missingFields: [],
      nutriScore: {
        points: -1,
        negative: 1,
        positive: 2,
        grade: 'A',
      },
      stars: {
        base: 4.5,
        adjusted: 4.5,
        adjustments: [],
      },
      trafficLights: {
        fat: { value: 3, level: 'green' },
        saturatedFat: { value: 1.9, level: 'yellow' },
        sugars: { value: 4.5, level: 'green' },
        salt: { value: 0.13, level: 'green' },
      },
      nova: {
        group: 1,
        source: 'estimated',
        triggers: [],
      },
      pros: ['Minimally processed'],
      cons: [],
      dataQuality: 'verified',
      methodVersion: '2017-v1.0.0',
    },
    claims: {
      checkedClaims: [],
      flags: [],
      passedChecks: [],
    },
    ingredientSummary: {
      totalIngredients: 2,
      matchedAdditives: [],
      highConcernAdditives: [],
      sugarWarnings: [],
      fatWarnings: [],
      allergens: [],
    },
    attribution: {
      source: 'TrueLabel Curated Indian Fixture',
      credit: 'Verified fixture dataset',
    },
    cached: true,
  };
}

describe('barcode utilities', () => {
  it('normalizes whitespace/hyphens and validates 8-14 digit barcodes', () => {
    expect(normalizeBarcode(' 8901-4911-01837 ')).toBe('8901491101837');
    expect(normalizeBarcode('12345678')).toBe('12345678');
    expect(normalizeBarcode('1234567')).toBeNull();
    expect(normalizeBarcode('8901abc12345')).toBeNull();
  });

  it('classifies camera permission and device errors cleanly', () => {
    expect(classifyCameraError(new DOMException('Denied', 'NotAllowedError'))).toBe(
      'permission_denied',
    );
    expect(classifyCameraError(new DOMException('Missing', 'NotFoundError'))).toBe('not_found');
    expect(classifyCameraError(new DOMException('Busy', 'NotReadableError'))).toBe('not_readable');
    expect(classifyCameraError(new DOMException('HTTP', 'SecurityError'))).toBe('insecure_context');
  });

  it('allows localhost and HTTPS origins but rejects external plain HTTP', () => {
    expect(isCameraContextAllowed({ hostname: '192.168.1.10', protocol: 'http:' }, false)).toBe(
      false,
    );
    expect(isCameraContextAllowed({ hostname: 'localhost', protocol: 'http:' }, false)).toBe(true);
    expect(
      isCameraContextAllowed({ hostname: 'truelabel.trycloudflare.com', protocol: 'https:' }, true),
    ).toBe(true);
  });
});

describe('offline product cache and fetch fallback', () => {
  it('caches API hits and serves them offline on network failure', async () => {
    const storage = createMemoryStorage();
    const cache = new OfflineProductCache(storage, 10);
    const payload = makeSampleResponse('8901000000002');

    const okFetch = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    const first = await fetchProductWithOfflineFallback('8901000000002', {
      fetchImpl: okFetch,
      cache,
    });

    expect(first.status).toBe('ok');
    if (first.status === 'ok') {
      expect(first.fromOfflineCache).toBe(false);
      expect(first.data.product.name).toBe('Packaged Toned Milk Dahi (Curd)');
    }
    expect(storage.getItem(OFFLINE_CACHE_KEY)).toBeTruthy();

    const failingFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const offline = await fetchProductWithOfflineFallback('8901000000002', {
      fetchImpl: failingFetch,
      cache,
    });

    expect(offline.status).toBe('ok');
    if (offline.status === 'ok') {
      expect(offline.fromOfflineCache).toBe(true);
      expect(offline.data.score.nutriScore.grade).toBe('A');
    }
  });

  it('returns not_found on 404 and offline_miss when uncached and offline', async () => {
    const cache = new OfflineProductCache(createMemoryStorage(), 10);

    const notFoundFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: { code: 'PHOTO_OCR_REQUIRED', message: 'Missing' } }),
          {
            status: 404,
          },
        ),
    );
    const notFound = await fetchProductWithOfflineFallback('8909999999999', {
      fetchImpl: notFoundFetch,
      cache,
    });
    expect(notFound.status).toBe('not_found');

    const offlineFetch = vi.fn(async () => {
      throw new TypeError('Offline');
    });
    const miss = await fetchProductWithOfflineFallback('8909999999999', {
      fetchImpl: offlineFetch,
      cache,
    });
    expect(miss).toEqual({ status: 'offline_miss', barcode: '8909999999999' });
  });

  it('respects maxEntries cache bound', () => {
    const cache = new OfflineProductCache(createMemoryStorage(), 2);
    cache.put(makeSampleResponse('8901000000001'));
    cache.put(makeSampleResponse('8901000000002'));
    cache.put(makeSampleResponse('8901000000003'));

    const entries = cache.list();
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.barcode)).toEqual(['8901000000003', '8901000000002']);
  });
});
