import {
  API_VERSION,
  ApiErrorSchema,
  BarcodeSchema,
  ReportCorrectionRequestSchema,
  ScoreRequestSchema,
  type AlternativeItem,
  type AlternativesResponse,
  type ProductRecord,
} from '@truelabel/schemas';
import { loadKnowledgeBase, type LoadedKnowledgeBase } from './kb-loader.js';
import type { OpenFoodFactsClient } from './off-client.js';
import { evaluateProduct, scoreRequestToProductRecord } from './pipeline.js';
import type { DataRepository, StoredProductEntry } from './repository.js';

export interface ApiDependencies {
  repository: DataRepository;
  offClient: OpenFoodFactsClient;
  kb?: LoadedKnowledgeBase;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function errorResponse(status: number, code: string, message: string, details?: unknown): Response {
  const payload = ApiErrorSchema.parse({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
  return jsonResponse(payload, status);
}

async function parseJsonBody(
  request: Request,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

function summarizeAlternativeReason(
  target: ProductRecord,
  candidate: StoredProductEntry,
  starDiff: number,
): string {
  const reasons: string[] = [`+${starDiff.toFixed(1)}★ higher`];
  const targetSugar = target.nutritionPer100g?.sugarsG;
  const candSugar = candidate.record.nutritionPer100g?.sugarsG;
  if (targetSugar !== undefined && candSugar !== undefined && targetSugar - candSugar >= 2) {
    reasons.push(`${Math.round((targetSugar - candSugar) * 10) / 10} g less sugar/100 g`);
  }

  const targetSalt = target.nutritionPer100g?.saltG;
  const candSalt = candidate.record.nutritionPer100g?.saltG;
  if (targetSalt !== undefined && candSalt !== undefined && targetSalt - candSalt >= 0.3) {
    reasons.push(`${Math.round((targetSalt - candSalt) * 100) / 100} g less salt/100 g`);
  }

  if (candidate.grade) {
    reasons.push(`Grade ${candidate.grade}`);
  }
  return reasons.join(', ');
}

export function createApiHandler(deps: ApiDependencies): (request: Request) => Promise<Response> {
  const loadedKb = deps.kb ?? loadKnowledgeBase();

  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const prefix = `/api/${API_VERSION}`;

    if (request.method === 'GET' && pathname === `${prefix}/health`) {
      return jsonResponse({ ok: true, version: API_VERSION });
    }

    // GET /api/v1/product/:barcode
    if (request.method === 'GET' && pathname.startsWith(`${prefix}/product/`)) {
      const rawBarcode = decodeURIComponent(pathname.slice(`${prefix}/product/`.length));
      const barcodeParsed = BarcodeSchema.safeParse(rawBarcode);
      if (!barcodeParsed.success) {
        return errorResponse(400, 'INVALID_BARCODE', 'Barcode must be 8 to 14 digits');
      }
      const barcode = barcodeParsed.data;

      // 1. Check own DB first
      const existing = await deps.repository.getProduct(barcode);
      if (existing) {
        const bundle = evaluateProduct(existing.record, loadedKb, true);
        return jsonResponse(bundle.response, 200);
      }

      // 2. Fallback to Open Food Facts
      try {
        const offResult = await deps.offClient.fetchProduct(barcode);
        if (offResult.rateLimited) {
          return errorResponse(
            429,
            'UPSTREAM_RATE_LIMITED',
            'Rate limit reached for Open Food Facts lookups; please try again shortly.',
          );
        }

        if (!offResult.found || !offResult.product) {
          return errorResponse(
            404,
            'PRODUCT_NOT_FOUND',
            'Product not found in database or Open Food Facts. Use photo label fallback.',
            { fallback: 'photo_ocr', barcode },
          );
        }

        const bundle = evaluateProduct(offResult.product, loadedKb, false);

        // Cache fetched OFF product into our DB (best effort)
        await deps.repository.upsertProduct({
          record: bundle.response.product,
          stars: bundle.response.score.stars.adjusted,
          grade: bundle.response.score.nutriScore.grade,
          ingredientsParsed: bundle.ingredientAnalysis?.ingredients ?? null,
        });

        return jsonResponse(bundle.response, 200);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upstream lookup failed';
        return errorResponse(502, 'UPSTREAM_ERROR', message);
      }
    }

    // POST /api/v1/score
    if (request.method === 'POST' && pathname === `${prefix}/score`) {
      const body = await parseJsonBody(request);
      if (!body.ok) {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
      }

      const parsed = ScoreRequestSchema.safeParse(body.data);
      if (!parsed.success) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Invalid score payload', parsed.error.issues);
      }

      const record = scoreRequestToProductRecord(parsed.data);
      const bundle = evaluateProduct(record, loadedKb, false);
      return jsonResponse(bundle.response, 200);
    }

    // GET /api/v1/alternatives/:barcode
    if (request.method === 'GET' && pathname.startsWith(`${prefix}/alternatives/`)) {
      const rawBarcode = decodeURIComponent(pathname.slice(`${prefix}/alternatives/`.length));
      const barcodeParsed = BarcodeSchema.safeParse(rawBarcode);
      if (!barcodeParsed.success) {
        return errorResponse(400, 'INVALID_BARCODE', 'Barcode must be 8 to 14 digits');
      }
      const barcode = barcodeParsed.data;

      const current = await deps.repository.getProduct(barcode);
      if (!current) {
        return errorResponse(404, 'PRODUCT_NOT_FOUND', 'Product not found for alternatives lookup');
      }

      const currentBundle = evaluateProduct(current.record, loadedKb, true);
      const currentStars = current.stars ?? currentBundle.response.score.stars.adjusted;

      const better = await deps.repository.findAlternatives({
        category: current.record.category,
        excludeBarcode: barcode,
        minStars: currentStars,
        limit: 3,
      });

      const alternatives: AlternativeItem[] = better.map((item) => {
        const stars = item.stars ?? 1.0;
        const starDiff = Math.round((stars - currentStars) * 10) / 10;
        return {
          barcode: item.record.barcode,
          name: item.record.name ?? 'Alternative product',
          brand: item.record.brand,
          stars,
          grade: item.grade ?? 'C',
          starDiff,
          reason: summarizeAlternativeReason(current.record, item, starDiff),
        };
      });

      const payload: AlternativesResponse = {
        barcode,
        category: current.record.category,
        alternatives,
      };
      return jsonResponse(payload, 200);
    }

    // POST /api/v1/report
    if (request.method === 'POST' && pathname === `${prefix}/report`) {
      const body = await parseJsonBody(request);
      if (!body.ok) {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
      }

      const parsed = ReportCorrectionRequestSchema.safeParse(body.data);
      if (!parsed.success) {
        return errorResponse(
          400,
          'VALIDATION_ERROR',
          'Invalid correction report payload',
          parsed.error.issues,
        );
      }

      const created = await deps.repository.createCorrection(parsed.data);
      return jsonResponse(created, 201);
    }

    return errorResponse(404, 'ROUTE_NOT_FOUND', `No handler for ${request.method} ${pathname}`);
  };
}
