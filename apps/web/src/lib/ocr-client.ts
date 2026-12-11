import { parseLabelOcrText } from '@truelabel/ocr';
import type {
  OcrBudgetStatus,
  OcrExtraction,
  OcrResponse,
  ProductApiResponse,
  ScoreRequest,
} from '@truelabel/schemas';
import { OfflineProductCache } from './offline-cache.js';

export interface PreparedLabelImage {
  base64: string;
  mimeType: 'image/jpeg';
  sha256: string;
  blob: Blob;
  byteLength: number;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '0'.repeat(64);
}

/**
 * Resizes and compresses a label photo client-side (max 1280px, JPEG 0.82) to
 * keep upload latency and vision token cost minimal on mobile 4G.
 */
export async function compressLabelImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.82,
): Promise<PreparedLabelImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Image compression failed'));
        },
        'image/jpeg',
        quality,
      );
    });

    const buffer = await blob.arrayBuffer();
    const sha256 = await computeSha256Hex(buffer);
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);

    return {
      base64,
      mimeType: 'image/jpeg',
      sha256,
      blob,
      byteLength: buffer.byteLength,
    };
  } finally {
    bitmap.close();
  }
}

export async function runTesseractFallbackOcr(
  imageSource: File | Blob,
): Promise<{ extraction: OcrExtraction; rawText: string }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(imageSource);
    const rawText = result.data.text ?? '';
    const extraction = parseLabelOcrText(rawText, { confidencePenalty: 0.1 });
    return { extraction, rawText };
  } finally {
    await worker.terminate();
  }
}

export interface LabelOcrClientResult {
  status: 'ok';
  provider: OcrResponse['provider'];
  cached: boolean;
  imageHash: string;
  extraction: OcrExtraction;
  estimatedCostUsd: number;
  budgetStatus: OcrBudgetStatus | null;
  notice?: string;
  rawFallbackText?: string;
}

export async function extractLabelWithFallback(
  prepared: PreparedLabelImage,
  options: {
    barcode?: string;
    mode?: 'auto' | 'vision' | 'local_fallback';
    fetchImpl?: typeof fetch;
  } = {},
): Promise<LabelOcrClientResult> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  if (options.mode !== 'local_fallback') {
    try {
      const res = await fetchFn('/api/v1/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
          imageHash: prepared.sha256,
          barcode: options.barcode,
          mode: options.mode ?? 'auto',
        }),
      });

      if (res.ok) {
        const json = (await res.json()) as OcrResponse;
        if (json.status === 'ok' && json.extraction) {
          return {
            status: 'ok',
            provider: json.provider,
            cached: json.cached,
            imageHash: json.imageHash,
            extraction: json.extraction,
            estimatedCostUsd: json.estimatedCostUsd,
            budgetStatus: json.budgetStatus,
            notice: json.notice,
          };
        }

        const local = await runTesseractFallbackOcr(prepared.blob);
        return {
          status: 'ok',
          provider: 'tesseract_fallback',
          cached: false,
          imageHash: json.imageHash,
          extraction: local.extraction,
          estimatedCostUsd: 0,
          budgetStatus: json.budgetStatus,
          notice:
            json.notice ??
            'Using on-device Tesseract OCR fallback (lower accuracy—review fields carefully).',
          rawFallbackText: local.rawText,
        };
      }
    } catch {
      // Network/offline failure drops cleanly into free on-device Tesseract fallback.
    }
  }

  const local = await runTesseractFallbackOcr(prepared.blob);
  return {
    status: 'ok',
    provider: 'tesseract_fallback',
    cached: false,
    imageHash: prepared.sha256,
    extraction: local.extraction,
    estimatedCostUsd: 0,
    budgetStatus: null,
    notice:
      'Running offline Tesseract OCR fallback (lower accuracy—please verify every nutrition value).',
    rawFallbackText: local.rawText,
  };
}

export async function confirmAndScoreLabel(
  payload: ScoreRequest & { saveToCommunity?: boolean; allergens?: string[] },
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<ProductApiResponse> {
  const res = await fetchImpl('/api/v1/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(err?.error?.message ?? `Scoring failed with status ${res.status}`);
  }

  const data = (await res.json()) as ProductApiResponse;
  new OfflineProductCache().put(data);
  return data;
}
