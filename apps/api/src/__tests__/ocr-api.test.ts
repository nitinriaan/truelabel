import { resolve } from 'node:path';
import type { OcrExtraction } from '@truelabel/schemas';
import { describe, expect, it } from 'vitest';
import {
  createApiHandler,
  HttpVisionOcrProvider,
  InMemoryDataRepository,
  loadKnowledgeBase,
  OcrBudgetTracker,
  OpenFoodFactsClient,
  type VisionOcrProvider,
} from '../index.js';

const KB = loadKnowledgeBase(resolve(process.cwd(), 'data'));
const makeFakeJpegB64 = (label: string) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(label)]).toString('base64');

const SAMPLE_JPEG_B64 = makeFakeJpegB64('fake-jpeg-label-photo-bytes-123456');

const VALID_EXTRACTION: OcrExtraction = {
  product_name: 'Oats & Honey Bar',
  brand: 'Desi Nutrition',
  serving_size_g: 40,
  servings_per_pack: 1,
  nutrition_basis: 'per_100g',
  nutrition: {
    energy_kcal: 410,
    energy_kj: null,
    fat_g: 12,
    sat_fat_g: 3.5,
    trans_fat_g: 0,
    carbs_g: 62,
    sugars_g: 18,
    added_sugars_g: 12,
    fiber_g: 6,
    protein_g: 11,
    sodium_mg: 180,
    salt_g: null,
  },
  ingredients_text: 'Rolled Oats (45%), Honey, Almonds, Sunflower Oil, Salt',
  claims_on_pack: ['No added sugar'],
  allergens: ['almond'],
  confidence: {
    overall: 0.92,
    fields_needing_review: [],
  },
};

describe('Phase 7 OCR API endpoints, retry, caching, budget cap, and community save', () => {
  it('validates Vision output with 1 retry on malformed JSON and caches by imageHash and barcode', async () => {
    let visionCalls = 0;
    const provider = new HttpVisionOcrProvider({
      apiKey: 'fake-gemini-key',
      provider: 'gemini',
      fetchImpl: async () => {
        visionCalls += 1;
        // Attempt 1 fails Zod/JSON; attempt 2 returns valid schema JSON.
        const text =
          visionCalls === 1
            ? JSON.stringify({ product_name: 'Broken missing required fields' })
            : JSON.stringify(VALID_EXTRACTION);
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
          status: 200,
        });
      },
    });

    const repo = new InMemoryDataRepository();
    const handler = createApiHandler({
      repository: repo,
      offClient: new OpenFoodFactsClient({
        fetchImpl: async () => new Response(null, { status: 404 }),
      }),
      kb: KB,
      visionProvider: provider,
      ocrBudget: new OcrBudgetTracker({ monthlyCapUsd: 5, dailyIpLimit: 10 }),
    });

    const firstRes = await handler(
      new Request('http://localhost/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '1.2.3.4' },
        body: JSON.stringify({
          imageBase64: SAMPLE_JPEG_B64,
          mimeType: 'image/jpeg',
          barcode: '8905551112223',
        }),
      }),
    );

    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as {
      status: string;
      provider: string;
      cached: boolean;
      estimatedCostUsd: number;
      extraction: OcrExtraction;
      budgetStatus: { spentUsd: number };
    };
    expect(visionCalls).toBe(2); // initial attempt + 1 retry
    expect(firstBody.status).toBe('ok');
    expect(firstBody.provider).toBe('gemini');
    expect(firstBody.cached).toBe(false);
    expect(firstBody.estimatedCostUsd).toBeGreaterThan(0);
    expect(firstBody.extraction.product_name).toBe('Oats & Honey Bar');

    // Second request with a different image for the same barcode hits barcode cache at $0 cost!
    const secondRes = await handler(
      new Request('http://localhost/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '1.2.3.4' },
        body: JSON.stringify({
          imageBase64: makeFakeJpegB64('different-angle-photo-bytes-999'),
          mimeType: 'image/jpeg',
          barcode: '8905551112223',
        }),
      }),
    );
    const secondBody = (await secondRes.json()) as {
      provider: string;
      cached: boolean;
      estimatedCostUsd: number;
    };
    expect(visionCalls).toBe(2);
    expect(secondBody.provider).toBe('cache');
    expect(secondBody.cached).toBe(true);
    expect(secondBody.estimatedCostUsd).toBe(0);
  });

  it('returns fallback_required when monthly budget cap is hit and enforces per-IP daily limits', async () => {
    const budget = new OcrBudgetTracker({ monthlyCapUsd: 0.0004, dailyIpLimit: 2 });
    const mockVision: VisionOcrProvider = {
      async extract() {
        return {
          ok: true,
          provider: 'gemini',
          extraction: VALID_EXTRACTION,
          estimatedCostUsd: 0.0004,
          attempts: 1,
        };
      },
    };

    const handler = createApiHandler({
      repository: new InMemoryDataRepository(),
      offClient: new OpenFoodFactsClient({
        fetchImpl: async () => new Response(null, { status: 404 }),
      }),
      kb: KB,
      visionProvider: mockVision,
      ocrBudget: budget,
    });

    const req1 = await handler(
      new Request('http://localhost/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '9.9.9.9' },
        body: JSON.stringify({ imageBase64: makeFakeJpegB64('photo-1-xyz') }),
      }),
    );
    expect(((await req1.json()) as { provider: string }).provider).toBe('gemini');

    // Monthly cap ($0.0004) is now reached -> gracefully switches to tesseract fallback!
    const req2 = await handler(
      new Request('http://localhost/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '9.9.9.9' },
        body: JSON.stringify({ imageBase64: makeFakeJpegB64('photo-2-xyz') }),
      }),
    );
    const body2 = (await req2.json()) as {
      status: string;
      provider: string;
      budgetStatus: { capReached: boolean };
    };
    expect(body2.status).toBe('fallback_required');
    expect(body2.provider).toBe('tesseract_fallback');
    expect(body2.budgetStatus.capReached).toBe(true);

    // Third non-cached upload from same IP hits daily limit (2/day) -> 429
    const req3 = await handler(
      new Request('http://localhost/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '9.9.9.9' },
        body: JSON.stringify({ imageBase64: makeFakeJpegB64('photo-3-xyz') }),
      }),
    );
    expect(req3.status).toBe(429);

    const statsRes = await handler(new Request('http://localhost/api/v1/ocr/stats'));
    const stats = (await statsRes.json()) as { visionScans: number; fallbackScans: number };
    expect(stats.visionScans).toBe(1);
    expect(stats.fallbackScans).toBe(1);
  });

  it('saves user-confirmed label to community database when saveToCommunity is true', async () => {
    const repo = new InMemoryDataRepository();
    const handler = createApiHandler({
      repository: repo,
      offClient: new OpenFoodFactsClient({
        fetchImpl: async () => new Response(null, { status: 404 }),
      }),
      kb: KB,
      visionProvider: null,
    });

    const scoreRes = await handler(
      new Request('http://localhost/api/v1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: '8908887776665',
          name: 'Community Confirmed Chikki',
          servingSizeG: 30,
          nutritionPer100g: {
            energyKcal: 460,
            fatG: 18,
            saturatedFatG: 3,
            sugarsG: 28,
            sodiumMg: 45,
            fiberG: 5,
            proteinG: 12,
          },
          ingredientsText: 'Roasted Peanuts (58%), Jaggery (42%)',
          claimsOnPack: ['No added sugar'],
          saveToCommunity: true,
        }),
      }),
    );
    expect(scoreRes.status).toBe(200);

    // Subsequent GET /api/v1/product/:barcode resolves immediately from repository without OFF!
    const getRes = await handler(new Request('http://localhost/api/v1/product/8908887776665'));
    expect(getRes.status).toBe(200);
    const productBody = (await getRes.json()) as {
      product: { name: string; source: string };
      claims: { flags: Array<{ ruleId: string }> };
    };
    expect(productBody.product.name).toBe('Community Confirmed Chikki');
    expect(productBody.product.source).toBe('user_photo');
    expect(productBody.claims.flags.some((f) => f.ruleId === 'no-added-sugar')).toBe(true);
  });
});
