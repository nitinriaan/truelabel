import { createHash } from 'node:crypto';
import {
  AccountExportSchema,
  AddScanHistoryRequestSchema,
  API_VERSION,
  ApiErrorSchema,
  BarcodeSchema,
  DeleteAccountResponseSchema,
  OcrRequestSchema,
  ReportCorrectionRequestSchema,
  ScoreRequestSchema,
  UserProfilePayloadSchema,
  type AlternativeItem,
  type AlternativesResponse,
  type OcrResponse,
  type ProductRecord,
  type ScanHistoryListResponse,
  type UserProfilePayload,
} from '@truelabel/schemas';
import { extractBearerToken, type AuthenticatedUser, type AuthVerifier } from './auth.js';
import { loadKnowledgeBase, type LoadedKnowledgeBase } from './kb-loader.js';
import { OcrBudgetTracker } from './ocr/budget-tracker.js';
import { HttpVisionOcrProvider, type VisionOcrProvider } from './ocr/vision-provider.js';
import type { OpenFoodFactsClient } from './off-client.js';
import { evaluateProduct, scoreRequestToProductRecord } from './pipeline.js';
import type { DataRepository, StoredProductEntry } from './repository.js';

export interface ApiDependencies {
  repository: DataRepository;
  offClient: OpenFoodFactsClient;
  kb?: LoadedKnowledgeBase;
  ocrBudget?: OcrBudgetTracker;
  visionProvider?: VisionOcrProvider | null;
  authVerifier?: AuthVerifier | null;
}

const MAX_OCR_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB limit

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

function stripBase64Prefix(raw: string): string {
  const idx = raw.indexOf('base64,');
  return idx !== -1 ? raw.slice(idx + 'base64,'.length) : raw;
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
  const ocrBudget = deps.ocrBudget ?? new OcrBudgetTracker();
  const envOcrKey = process.env.OCR_LLM_API_KEY?.trim();
  const visionProvider =
    deps.visionProvider !== undefined
      ? deps.visionProvider
      : envOcrKey
        ? new HttpVisionOcrProvider({ apiKey: envOcrKey })
        : null;

  const requireUser = async (
    request: Request,
  ): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; response: Response }> => {
    if (!deps.authVerifier) {
      return {
        ok: false,
        response: errorResponse(
          401,
          'AUTH_REQUIRED',
          'Account sign-in is not configured on this server. Use local-only guest mode.',
        ),
      };
    }
    const token = extractBearerToken(request);
    if (!token) {
      return {
        ok: false,
        response: errorResponse(401, 'UNAUTHORIZED', 'Missing Bearer access token.'),
      };
    }
    const user = await deps.authVerifier.verifyToken(token);
    if (!user) {
      return {
        ok: false,
        response: errorResponse(401, 'UNAUTHORIZED', 'Invalid or expired access token.'),
      };
    }
    return { ok: true, user };
  };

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

      if (parsed.data.saveToCommunity && parsed.data.barcode) {
        const validBarcode = BarcodeSchema.safeParse(parsed.data.barcode);
        if (validBarcode.success) {
          await deps.repository.upsertProduct({
            record: { ...bundle.response.product, barcode: validBarcode.data },
            stars: bundle.response.score.stars.adjusted,
            grade: bundle.response.score.nutriScore.grade,
            ingredientsParsed: bundle.ingredientAnalysis?.ingredients ?? null,
          });
        }
      }

      return jsonResponse(bundle.response, 200);
    }

    // GET /api/v1/ocr/stats
    if (request.method === 'GET' && pathname === `${prefix}/ocr/stats`) {
      return jsonResponse(ocrBudget.getAdminStats(), 200);
    }

    // POST /api/v1/ocr
    if (request.method === 'POST' && pathname === `${prefix}/ocr`) {
      const body = await parseJsonBody(request);
      if (!body.ok) {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
      }

      const parsed = OcrRequestSchema.safeParse(body.data);
      if (!parsed.success) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Invalid OCR payload', parsed.error.issues);
      }

      const rawB64 = stripBase64Prefix(parsed.data.imageBase64);
      const imageBytes = Buffer.from(rawB64, 'base64');
      if (imageBytes.length === 0 || imageBytes.length > MAX_OCR_IMAGE_BYTES) {
        return errorResponse(
          413,
          'IMAGE_TOO_LARGE',
          `Label photo must be between 1 byte and ${MAX_OCR_IMAGE_BYTES} bytes.`,
        );
      }

      const imageHash = createHash('sha256').update(imageBytes).digest('hex');
      const clientIp = getClientIp(request);

      // 1. Check cache by SHA-256 imageHash and optional barcode
      const cached = await deps.repository.getOcrCache({
        imageHash,
        barcode: parsed.data.barcode,
      });
      if (cached) {
        const budgetStatus = ocrBudget.recordUsage({
          clientIp,
          provider: 'cache',
          costUsd: 0,
          cached: true,
        });
        const payload: OcrResponse = {
          status: 'ok',
          provider: 'cache',
          cached: true,
          imageHash,
          extraction: cached.extraction,
          estimatedCostUsd: 0,
          budgetStatus,
        };
        return jsonResponse(payload, 200);
      }

      // 2. Enforce per-IP daily cap
      if (!ocrBudget.isIpAllowed(clientIp)) {
        return errorResponse(
          429,
          'OCR_RATE_LIMITED',
          'Daily OCR scan limit reached for your connection. Use offline Tesseract fallback or manual entry.',
          { budgetStatus: ocrBudget.getStatus(clientIp) },
        );
      }

      const currentBudget = ocrBudget.getStatus(clientIp);
      if (parsed.data.mode === 'local_fallback' || currentBudget.capReached || !visionProvider) {
        const notice = currentBudget.capReached
          ? 'Monthly cloud OCR budget cap reached. Switched to free offline Tesseract OCR (lower accuracy—please check fields).'
          : !visionProvider
            ? 'Cloud vision OCR key not configured. Switched to free on-device Tesseract OCR (lower accuracy—please check fields).'
            : 'Using free on-device Tesseract OCR (lower accuracy—please check fields).';

        const budgetStatus = ocrBudget.recordUsage({
          clientIp,
          provider: 'tesseract_fallback',
          costUsd: 0,
          cached: false,
        });
        const payload: OcrResponse = {
          status: 'fallback_required',
          provider: 'tesseract_fallback',
          cached: false,
          imageHash,
          extraction: null,
          estimatedCostUsd: 0,
          budgetStatus,
          notice,
        };
        return jsonResponse(payload, 200);
      }

      // 3. Extract via Vision provider (with 1 automatic Zod retry)
      const visionResult = await visionProvider.extract({
        imageBase64: rawB64,
        mimeType: parsed.data.mimeType,
      });

      if (!visionResult.ok) {
        const budgetStatus = ocrBudget.recordUsage({
          clientIp,
          provider: 'tesseract_fallback',
          costUsd: 0,
          cached: false,
        });
        const payload: OcrResponse = {
          status: 'fallback_required',
          provider: 'tesseract_fallback',
          cached: false,
          imageHash,
          extraction: null,
          estimatedCostUsd: 0,
          budgetStatus,
          notice: `${visionResult.reason}. Using on-device Tesseract OCR fallback (lower accuracy—please verify fields).`,
        };
        return jsonResponse(payload, 200);
      }

      const budgetStatus = ocrBudget.recordUsage({
        clientIp,
        provider: visionResult.provider,
        costUsd: visionResult.estimatedCostUsd,
        cached: false,
      });

      await deps.repository.upsertOcrCache({
        imageHash,
        barcode: parsed.data.barcode ?? null,
        provider: visionResult.provider,
        extraction: visionResult.extraction,
        estimatedCostUsd: visionResult.estimatedCostUsd,
      });

      const payload: OcrResponse = {
        status: 'ok',
        provider: visionResult.provider,
        cached: false,
        imageHash,
        extraction: visionResult.extraction,
        estimatedCostUsd: visionResult.estimatedCostUsd,
        budgetStatus,
      };
      return jsonResponse(payload, 200);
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

    // --- Authenticated Profile, Scan History, Data Export & Deletion ---

    // GET /api/v1/profile
    if (request.method === 'GET' && pathname === `${prefix}/profile`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      const profile = await deps.repository.getUserProfile(auth.user.id);
      const payload: UserProfilePayload = profile ?? {
        conditions: [],
        allergies: [],
        childAgeBand: null,
        language: 'en',
        localOnly: false,
      };
      return jsonResponse(payload, 200);
    }

    // PUT /api/v1/profile
    if (request.method === 'PUT' && pathname === `${prefix}/profile`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      const body = await parseJsonBody(request);
      if (!body.ok) {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
      }

      const parsed = UserProfilePayloadSchema.safeParse(body.data);
      if (!parsed.success) {
        return errorResponse(
          400,
          'VALIDATION_ERROR',
          'Invalid profile payload',
          parsed.error.issues,
        );
      }

      const saved = await deps.repository.upsertUserProfile(auth.user.id, parsed.data);
      return jsonResponse(saved, 200);
    }

    // DELETE /api/v1/profile
    if (request.method === 'DELETE' && pathname === `${prefix}/profile`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      await deps.repository.deleteUserProfile(auth.user.id);
      return jsonResponse({ deleted: true }, 200);
    }

    // GET /api/v1/history
    if (request.method === 'GET' && pathname === `${prefix}/history`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      const items = await deps.repository.listScanHistory(auth.user.id, 100);
      const payload: ScanHistoryListResponse = { items };
      return jsonResponse(payload, 200);
    }

    // POST /api/v1/history
    if (request.method === 'POST' && pathname === `${prefix}/history`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      const body = await parseJsonBody(request);
      if (!body.ok) {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
      }

      const parsed = AddScanHistoryRequestSchema.safeParse(body.data);
      if (!parsed.success) {
        return errorResponse(
          400,
          'VALIDATION_ERROR',
          'Invalid scan history payload',
          parsed.error.issues,
        );
      }

      const created = await deps.repository.addScanHistory(auth.user.id, parsed.data);
      return jsonResponse(created, 201);
    }

    // DELETE /api/v1/history
    if (request.method === 'DELETE' && pathname === `${prefix}/history`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      await deps.repository.clearScanHistory(auth.user.id);
      return jsonResponse({ cleared: true }, 200);
    }

    // GET /api/v1/account/export
    if (request.method === 'GET' && pathname === `${prefix}/account/export`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      const [profile, scanHistory] = await Promise.all([
        deps.repository.getUserProfile(auth.user.id),
        deps.repository.listScanHistory(auth.user.id, 200),
      ]);

      const payload = AccountExportSchema.parse({
        exportedAt: new Date().toISOString(),
        appVersion: API_VERSION,
        account: {
          mode: 'authenticated',
          userId: auth.user.id,
          email: auth.user.email,
        },
        profile: profile ?? {
          conditions: [],
          allergies: [],
          childAgeBand: null,
          language: 'en',
          localOnly: false,
        },
        scanHistory,
      });
      return jsonResponse(payload, 200);
    }

    // DELETE /api/v1/account
    if (request.method === 'DELETE' && pathname === `${prefix}/account`) {
      const auth = await requireUser(request);
      if (!auth.ok) return auth.response;

      await deps.repository.clearScanHistory(auth.user.id);
      await deps.repository.deleteUserProfile(auth.user.id);
      await deps.authVerifier!.deleteUser(auth.user.id);

      const payload = DeleteAccountResponseSchema.parse({
        deleted: true,
        deletedAt: new Date().toISOString(),
      });
      return jsonResponse(payload, 200);
    }

    return errorResponse(404, 'ROUTE_NOT_FOUND', `No handler for ${request.method} ${pathname}`);
  };
}
