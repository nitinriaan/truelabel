import { describe, expect, it, vi } from 'vitest';
import {
  AlternativesResponseSchema,
  ApiErrorSchema,
  ProductApiResponseSchema,
  ReportCorrectionResponseSchema,
} from '@truelabel/schemas';
import {
  InMemoryDataRepository,
  OpenFoodFactsClient,
  SlidingWindowRateLimiter,
  buildSeedEntriesFromFixtures,
  createApiHandler,
} from '../index.js';

function createMockOffFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response>,
): typeof fetch {
  return handler as typeof fetch;
}

describe('Phase 4 API integration tests (mocked Open Food Facts)', () => {
  it('GET /api/v1/health returns ok', async () => {
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(async () => new Response('', { status: 404 })),
      }),
    });

    const res = await app(new Request('https://truelabel.test/api/v1/health'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: 'v1' });
  });

  it('rejects invalid barcodes with consistent ApiError JSON', async () => {
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(async () => new Response('', { status: 404 })),
      }),
    });

    const res = await app(new Request('https://truelabel.test/api/v1/product/abc'));
    expect(res.status).toBe(400);
    const json = ApiErrorSchema.parse(await res.json());
    expect(json.error.code).toBe('INVALID_BARCODE');
  });

  it('fetches from OFF with User-Agent, maps fields & ODbL attribution, caches in DB', async () => {
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('User-Agent')).toContain('TrueLabel');

      return new Response(
        JSON.stringify({
          status: 1,
          product: {
            code: '8901058851755',
            product_name_en: 'Maggi 2-Minute Masala Noodles',
            brands: 'Maggi, Nestle',
            quantity: '70 g',
            serving_quantity: 70,
            categories_tags: ['en:plant-based-foods-and-beverages', 'en:noodles'],
            ingredients_text_en:
              'Refined Wheat Flour (Maida), Palm Oil, Salt, Hydrolysed Groundnut Protein, Flavour Enhancers (627, 631), Colour (150d), Antioxidant (319)',
            nova_group: 4,
            allergens_tags: ['en:gluten', 'en:peanuts'],
            nutriments: {
              'energy-kcal_100g': 427,
              fat_100g: 15.7,
              'saturated-fat_100g': 7.5,
              sugars_100g: 2.5,
              fiber_100g: 2.8,
              proteins_100g: 8.2,
              sodium_100g: 1.02, // 1.02 g = 1020 mg
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const repo = new InMemoryDataRepository();
    const app = createApiHandler({
      repository: repo,
      offClient: new OpenFoodFactsClient({
        userAgent: 'TrueLabel/0.1.0 (test)',
        fetchImpl: createMockOffFetch(fetchSpy),
      }),
    });

    // First call: miss DB -> fetch OFF -> cache
    const res1 = await app(new Request('https://truelabel.test/api/v1/product/8901058851755'));
    expect(res1.status).toBe(200);
    const body1 = ProductApiResponseSchema.parse(await res1.json());
    expect(body1.cached).toBe(false);
    expect(body1.attribution.license).toBe('ODbL');
    expect(body1.product.dataQuality).toBe('complete');
    expect(body1.product.scoringCategory).toBe('general');
    expect(body1.product.isBeverage).toBe(false);
    expect(body1.score.status).toBe('ok');
    expect(body1.score.nutriScore.grade).toBe('E');
    expect(body1.ingredientSummary.highConcernAdditives).toEqual([
      'INS 319 (TBHQ (Tertiary-Butylhydroquinone))',
    ]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Second call: served from DB cache without calling OFF again
    const res2 = await app(new Request('https://truelabel.test/api/v1/product/8901058851755'));
    expect(res2.status).toBe(200);
    const body2 = ProductApiResponseSchema.parse(await res2.json());
    expect(body2.cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('handles OFF products with missing nutrition fields as incomplete/partial', async () => {
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(
          async () =>
            new Response(
              JSON.stringify({
                status: 1,
                product: {
                  code: '8901234567890',
                  product_name: 'Partial Indian Snack',
                  nutriments: {
                    'energy-kcal_100g': 450,
                    fat_100g: 20,
                  },
                },
              }),
              { status: 200 },
            ),
        ),
      }),
    });

    const res = await app(new Request('https://truelabel.test/api/v1/product/8901234567890'));
    expect(res.status).toBe(200);
    const body = ProductApiResponseSchema.parse(await res.json());
    expect(body.product.dataQuality).toBe('partial');
    expect(body.score.status).toBe('incomplete');
    expect(body.score.missingFields).toEqual([
      'saturatedFatG',
      'sugarsG',
      'sodiumOrSalt',
      'proteinG',
    ]);
  });

  it('returns 404 with photo_ocr fallback hint when product is not in DB or OFF', async () => {
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(
          async () => new Response(JSON.stringify({ status: 0 }), { status: 200 }),
        ),
      }),
    });

    const res = await app(new Request('https://truelabel.test/api/v1/product/8909999999999'));
    expect(res.status).toBe(404);
    const body = ApiErrorSchema.parse(await res.json());
    expect(body.error.code).toBe('PRODUCT_NOT_FOUND');
    expect(body.error.details).toEqual({ fallback: 'photo_ocr', barcode: '8909999999999' });
  });

  it('enforces Open Food Facts rate limiter with 429', async () => {
    let now = 1000;
    const limiter = new SlidingWindowRateLimiter(1, 60_000, () => now);
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        rateLimiter: limiter,
        fetchImpl: createMockOffFetch(
          async () => new Response(JSON.stringify({ status: 0 }), { status: 200 }),
        ),
      }),
    });

    const first = await app(new Request('https://truelabel.test/api/v1/product/8900000000001'));
    expect(first.status).toBe(404);
    const second = await app(new Request('https://truelabel.test/api/v1/product/8900000000002'));
    expect(second.status).toBe(429);

    now += 61_000;
    const third = await app(new Request('https://truelabel.test/api/v1/product/8900000000003'));
    expect(third.status).toBe(404);
  });

  it('POST /api/v1/score evaluates user-confirmed payload including claims', async () => {
    const app = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(async () => new Response('', { status: 404 })),
      }),
    });

    const res = await app(
      new Request('https://truelabel.test/api/v1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Multigrain Biscuit',
          claimsOnPack: ['Multigrain', 'No Added Sugar'],
          servingSizeG: 15,
          nutritionPer100g: {
            energyKcal: 460,
            fatG: 15,
            saturatedFatG: 7,
            sugarsG: 20,
            saltG: 0.9,
            proteinG: 6,
          },
          ingredientsText: 'Refined Wheat Flour (Maida), Palm Oil, Maltodextrin, Oats (5%)',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = ProductApiResponseSchema.parse(await res.json());
    expect(body.product.source).toBe('user_photo');
    expect(body.claims.flags.some((f) => f.ruleId === 'multigrain-refined-first')).toBe(true);
    expect(body.claims.flags.some((f) => f.ruleId === 'no-added-sugar')).toBe(true);
    expect(body.claims.flags.some((f) => f.ruleId === 'tiny-serving-size')).toBe(true);
  });

  it('GET /api/v1/alternatives/:barcode returns better products in the same category', async () => {
    const seeded = buildSeedEntriesFromFixtures();
    const repo = new InMemoryDataRepository(seeded);
    const app = createApiHandler({
      repository: repo,
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(async () => new Response('', { status: 404 })),
      }),
    });

    const res = await app(new Request('https://truelabel.test/api/v1/alternatives/8901000000014'));
    expect(res.status).toBe(200);
    const body = AlternativesResponseSchema.parse(await res.json());
    expect(body.category).toBe('beverages');
    expect(body.alternatives.length).toBeGreaterThanOrEqual(2);
    expect(body.alternatives[0]?.stars).toBeGreaterThan(1.0);
    expect(body.alternatives[0]?.starDiff).toBeGreaterThan(0);
  });

  it('POST /api/v1/report validates and stores data correction reports', async () => {
    const repo = new InMemoryDataRepository();
    const app = createApiHandler({
      repository: repo,
      offClient: new OpenFoodFactsClient({
        fetchImpl: createMockOffFetch(async () => new Response('', { status: 404 })),
      }),
    });

    const badRes = await app(
      new Request('https://truelabel.test/api/v1/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode: '123', field: 'unknown', suggestedValue: '' }),
      }),
    );
    expect(badRes.status).toBe(400);

    const goodRes = await app(
      new Request('https://truelabel.test/api/v1/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: '8901058851755',
          field: 'nutrition_per_100g',
          suggestedValue: 'sodium_mg: 820',
          note: 'Updated pack label shows lower sodium',
        }),
      }),
    );
    expect(goodRes.status).toBe(201);
    const created = ReportCorrectionResponseSchema.parse(await goodRes.json());
    expect(created.status).toBe('pending');
    expect(repo.getCorrections()).toHaveLength(1);
  });
});
