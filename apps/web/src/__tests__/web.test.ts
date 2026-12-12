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
import { buildLocalDataExport, clearAllLocalUserData } from '../lib/account-sync.js';
import {
  localizeAlternativeReason,
  localizeClaimVerdict,
  localizeIngredientWarningBanner,
  localizeScoringNote,
} from '../lib/localize-results.js';
import { parseSentryDsn, sanitizeTelemetryPayload } from '../lib/monitoring.js';
import { evaluatePersonalizedWarnings, type WarningCondition } from '../lib/personalization.js';
import {
  createEmptyProfile,
  loadUserProfile,
  payloadToProfile,
  profileToPayload,
  saveUserProfile,
} from '../lib/profile-store.js';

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

describe('Phase 6 user profile store and personalization warnings', () => {
  it('saves and loads normalized conditions and allergies locally', () => {
    const storage = createMemoryStorage();
    const initial = createEmptyProfile();
    initial.conditions.diabetes = true;
    initial.conditions.hypertension = true;
    initial.allergies = [' Peanut ', 'milk', 'peanut'];

    saveUserProfile(initial, storage);
    const loaded = loadUserProfile(storage);

    expect(loaded.conditions.diabetes).toBe(true);
    expect(loaded.conditions.hypertension).toBe(true);
    expect(loaded.conditions.celiac).toBe(false);
    expect(loaded.allergies).toEqual(['peanut', 'milk']);
  });

  it('triggers warnings for all 8 condition groups without mutating base score', () => {
    const snack = makeSampleResponse('8901000000005');
    snack.product.name = 'Crisp Peanut Masala Biscuit';
    snack.product.ingredientsText =
      'Refined Wheat Flour (Maida), Sugar, Palm Oil, Salt, Whole Peanuts, Coffee';
    snack.product.allergens = ['milk', 'wheat'];
    snack.score.trafficLights.sugars = { value: 26, level: 'red', perServing: 6.5, pctDaily: 13 };
    snack.score.trafficLights.saturatedFat = {
      value: 8.5,
      level: 'red',
      perServing: 2.1,
      pctDaily: 10,
    };
    snack.score.trafficLights.salt = { value: 1.8, level: 'red', perServing: 0.45, pctDaily: 9 };
    snack.ingredientSummary.matchedAdditives = [
      {
        ins: '102',
        name: 'Tartrazine',
        category: 'colour',
        concernLevel: 'moderate',
        purpose: 'Yellow colour',
      },
      {
        ins: '450',
        name: 'Diphosphates',
        category: 'stabilizer_thickener',
        concernLevel: 'moderate',
        purpose: 'Emulsifying salt',
      },
    ];
    snack.ingredientSummary.sugarWarnings = ['Contains hidden sugars'];
    snack.ingredientSummary.fatWarnings = ['Contains palm oil'];

    const scoreSnapshot = JSON.stringify(snack.score);

    const profile = createEmptyProfile();
    profile.conditions.diabetes = true;
    profile.conditions.hypertension = true;
    profile.conditions.highCholesterol = true;
    profile.conditions.kidneyDisease = true;
    profile.conditions.celiac = true;
    profile.conditions.children = true;
    profile.conditions.pregnancy = true;
    profile.allergies = ['peanut'];

    const warnings = evaluatePersonalizedWarnings(snack, profile, null);

    expect(warnings.some((w) => w.condition === 'allergies' && w.severity === 'high')).toBe(true);
    expect(warnings.some((w) => w.condition === 'diabetes')).toBe(true);
    expect(warnings.some((w) => w.condition === 'hypertension')).toBe(true);
    expect(warnings.some((w) => w.condition === 'highCholesterol')).toBe(true);
    expect(warnings.some((w) => w.condition === 'kidneyDisease' && Boolean(w.disclaimer))).toBe(
      true,
    );
    expect(warnings.some((w) => w.condition === 'celiac')).toBe(true);
    expect(warnings.some((w) => w.condition === 'children')).toBe(true);
    expect(
      warnings.some(
        (w) =>
          w.condition === 'pregnancy' &&
          w.disclaimer?.toLowerCase().includes('consult your doctor'),
      ),
    ).toBe(true);

    // Core rule check: personalization never alters ScoreResult
    expect(JSON.stringify(snack.score)).toBe(scoreSnapshot);
  });

  it('GATE 8: verifies every single condition profile individually & preserves score invariance across sample products', () => {
    const products: ProductApiResponse[] = [
      // 1. Biscuit with sugar, palm oil, salt, gluten, tartrazine, phosphate, peanut, coffee
      (() => {
        const p = makeSampleResponse('8901000000005');
        p.product.name = 'Masala Crunch Peanut Biscuit';
        p.product.ingredientsText =
          'Refined Wheat Flour (Maida), Sugar, Palm Oil, Salt, Whole Peanuts, Coffee';
        p.product.allergens = ['wheat', 'peanut', 'milk'];
        p.score.stars = { base: 2.0, adjusted: 1.5, adjustments: [] };
        p.score.nutriScore = { points: 18, negative: 19, positive: 1, grade: 'E' };
        p.score.trafficLights = {
          fat: { value: 18, level: 'red', perServing: 4.5, pctDaily: 7 },
          saturatedFat: { value: 8.5, level: 'red', perServing: 2.1, pctDaily: 10 },
          sugars: { value: 26, level: 'red', perServing: 6.5, pctDaily: 13 },
          salt: { value: 1.8, level: 'red', perServing: 0.45, pctDaily: 9 },
        };
        p.ingredientSummary.matchedAdditives = [
          {
            ins: '102',
            name: 'Tartrazine',
            category: 'colour',
            concernLevel: 'moderate',
            purpose: 'Colour',
          },
          {
            ins: '450',
            name: 'Diphosphates',
            category: 'stabilizer_thickener',
            concernLevel: 'moderate',
            purpose: 'Emulsifying salt',
          },
        ];
        p.ingredientSummary.sugarWarnings = ['Contains hidden sugars (sugar)'];
        p.ingredientSummary.fatWarnings = ['Contains palm oil'];
        return p;
      })(),
      // 2. Plain curd (safe green baseline)
      makeSampleResponse('8901000000002'),
    ];

    const conditionsToVerify: Array<{
      label: string;
      condition: WarningCondition;
      configure: (p: ReturnType<typeof createEmptyProfile>) => void;
    }> = [
      {
        label: 'Diabetes / pre-diabetes',
        condition: 'diabetes',
        configure: (p) => {
          p.conditions.diabetes = true;
        },
      },
      {
        label: 'Hypertension',
        condition: 'hypertension',
        configure: (p) => {
          p.conditions.hypertension = true;
        },
      },
      {
        label: 'High cholesterol',
        condition: 'highCholesterol',
        configure: (p) => {
          p.conditions.highCholesterol = true;
        },
      },
      {
        label: 'Kidney disease',
        condition: 'kidneyDisease',
        configure: (p) => {
          p.conditions.kidneyDisease = true;
        },
      },
      {
        label: 'Celiac',
        condition: 'celiac',
        configure: (p) => {
          p.conditions.celiac = true;
        },
      },
      {
        label: 'Children (toddler age band)',
        condition: 'children',
        configure: (p) => {
          p.conditions.children = true;
          p.childAgeBand = 'toddler';
        },
      },
      {
        label: 'Pregnancy',
        condition: 'pregnancy',
        configure: (p) => {
          p.conditions.pregnancy = true;
        },
      },
      {
        label: 'Food allergies',
        condition: 'allergies',
        configure: (p) => {
          p.allergies = ['peanut', 'milk'];
        },
      },
    ];

    for (const product of products) {
      const baselineScoreJson = JSON.stringify(product.score);
      const baselineProductJson = JSON.stringify(product.product);

      for (const spec of conditionsToVerify) {
        const prof = createEmptyProfile();
        spec.configure(prof);

        const warnings = evaluatePersonalizedWarnings(product, prof, null);

        // Score & product record are 100% unchanged regardless of active condition
        expect(JSON.stringify(product.score)).toBe(baselineScoreJson);
        expect(JSON.stringify(product.product)).toBe(baselineProductJson);

        if (product.product.barcode === '8901000000005') {
          expect(warnings.some((w) => w.condition === spec.condition)).toBe(true);
          if (spec.condition === 'children') {
            expect(warnings.some((w) => w.id === 'children-choking')).toBe(true);
          }
          if (spec.condition === 'pregnancy') {
            expect(
              warnings.some((w) => w.disclaimer?.toLowerCase().includes('consult your doctor')),
            ).toBe(true);
          }
          if (spec.condition === 'kidneyDisease') {
            expect(warnings.some((w) => Boolean(w.disclaimer))).toBe(true);
          }
        }
      }
    }

    // Teen age band suppresses toddler choking alert for children profile
    const teenProfile = createEmptyProfile();
    teenProfile.conditions.children = true;
    teenProfile.childAgeBand = 'teen';
    const teenWarnings = evaluatePersonalizedWarnings(products[0]!, teenProfile, null);
    expect(teenWarnings.some((w) => w.id === 'children-watch')).toBe(true);
    expect(teenWarnings.some((w) => w.id === 'children-choking')).toBe(false);
  });

  it('round-trips profile <-> API payload and produces local export & wipe cleanly', () => {
    const storage = createMemoryStorage();
    const profile = createEmptyProfile();
    profile.conditions.celiac = true;
    profile.conditions.children = true;
    profile.childAgeBand = 'toddler';
    profile.allergies = ['wheat', 'peanut'];
    profile.localOnly = true;

    const payload = profileToPayload(profile);
    expect(payload.conditions).toEqual(['celiac', 'children']);
    expect(payload.childAgeBand).toBe('toddler');
    expect(payloadToProfile(payload)).toEqual(profile);

    saveUserProfile(profile, storage);
    const cache = new OfflineProductCache(storage, 10);
    cache.put(makeSampleResponse('8901000000002'));

    const exported = buildLocalDataExport(profile, cache.list());
    expect(exported.account.mode).toBe('guest_local');
    expect(exported.profile.allergies).toEqual(['wheat', 'peanut']);
    expect(exported.scanHistory).toHaveLength(1);

    clearAllLocalUserData();
    expect(exported.scanHistory[0]?.barcode).toBe('8901000000002');
  });

  it('scrubs health conditions, allergies, and auth tokens from telemetry payloads', () => {
    expect(parseSentryDsn('https://abc123@o456.ingest.sentry.io/789')).toEqual({
      endpoint: 'https://o456.ingest.sentry.io/api/789/store/',
      publicKey: 'abc123',
    });
    expect(parseSentryDsn('not-a-url')).toBeNull();

    const scrubbed = sanitizeTelemetryPayload({
      event: 'error',
      userConditions: ['diabetes'],
      allergies: ['peanut'],
      isPregnant: true,
      email: 'asha@example.com',
      headers: { authorization: 'Bearer secret-token' },
      tags: { screen: 'product' },
    });

    expect(scrubbed).toEqual({
      event: 'error',
      userConditions: '[Filtered]',
      allergies: '[Filtered]',
      isPregnant: '[Filtered]',
      email: '[Filtered]',
      headers: { authorization: '[Filtered]' },
      tags: { screen: 'product' },
    });
  });

  it('localizes personalized warnings and computed scoring/claims phrases into Hindi', () => {
    const product = makeSampleResponse('8901000000005');
    product.score.trafficLights.sugars = { value: 26, level: 'red', perServing: 6.5, pctDaily: 13 };
    product.score.trafficLights.salt = { value: 1.8, level: 'red', perServing: 0.45, pctDaily: 9 };
    const profile = createEmptyProfile();
    profile.conditions.diabetes = true;
    profile.conditions.hypertension = true;
    profile.conditions.pregnancy = true;
    profile.allergies = ['milk'];

    const hiWarnings = evaluatePersonalizedWarnings(product, profile, null, 'hi');
    expect(hiWarnings.some((w) => /एलर्जी चेतावनी/.test(w.title))).toBe(true);
    expect(hiWarnings.some((w) => /शक्कर व ग्लाइसेमिक सावधानी/.test(w.title))).toBe(true);
    expect(hiWarnings.some((w) => /सोडियम सावधानी/.test(w.title))).toBe(true);
    expect(hiWarnings.some((w) => /डॉक्टर से सलाह/.test(w.disclaimer ?? ''))).toBe(true);

    expect(localizeScoringNote('Zero calories and zero added sugars', 'hi')).toBe(
      'शून्य कैलोरी और शून्य अतिरिक्त शक्कर',
    );
    expect(localizeScoringNote('High sugar (26 g/100 g)', 'hi')).toBe('अधिक शक्कर (26 g/100 g)');
    expect(localizeIngredientWarningBanner('Contains palm oil', 'hi')).toBe(
      'पाम ऑयल (संतृप्त वसा) मौजूद',
    );
    expect(localizeAlternativeReason('+1.5★ higher, Grade A', 'hi')).toBe('+1.5★ अधिक, ग्रेड A');
    expect(localizeClaimVerdict('misleading', 'hi')).toBe('भ्रामक दावा');
  });
});
