export type CameraErrorCode =
  | 'permission_denied'
  | 'not_found'
  | 'not_readable'
  | 'insecure_context'
  | 'unsupported'
  | 'unknown';

const RETAIL_BARCODE_REGEX = /^\d{8,14}$/;

export const SAMPLE_INDIAN_BARCODES = [
  { barcode: '8901491101837', label: "Lay's Classic Salted" },
  { barcode: '8901262010016', label: 'Amul Butter' },
  { barcode: '8901764012273', label: 'Coca-Cola 750ml' },
  { barcode: '8904063200013', label: "Haldiram's Aloo Bhujia" },
  { barcode: '8901000000001', label: 'Rolled Oats (Fixture)' },
] as const;

/**
 * Strips whitespace/dashes from scanned or typed input and checks whether it is a valid
 * 8-14 digit EAN/UPC retail barcode matching `@truelabel/schemas` `BarcodeSchema`.
 */
export function normalizeBarcode(raw: string): string | null {
  const cleaned = raw.replace(/[\s-]+/g, '').trim();
  return RETAIL_BARCODE_REGEX.test(cleaned) ? cleaned : null;
}

/**
 * Checks whether the current browser context allows camera access.
 * Browsers block `getUserMedia` on non-HTTPS origins other than localhost/127.0.0.1.
 */
export function isCameraContextAllowed(
  loc: Pick<Location, 'hostname' | 'protocol'> = window.location,
  isSecureContext = window.isSecureContext,
): boolean {
  if (isSecureContext) return true;
  if (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' || loc.hostname === '[::1]') {
    return true;
  }
  return loc.protocol === 'https:';
}

export function classifyCameraError(error: unknown): CameraErrorCode {
  if (error instanceof DOMException || error instanceof Error) {
    const name = error.name;
    const message = error.message.toLowerCase();

    if (
      name === 'NotAllowedError' ||
      name === 'PermissionDeniedError' ||
      message.includes('permission') ||
      message.includes('denied')
    ) {
      return 'permission_denied';
    }
    if (
      name === 'NotFoundError' ||
      name === 'DevicesNotFoundError' ||
      message.includes('requested device not found')
    ) {
      return 'not_found';
    }
    if (
      name === 'NotReadableError' ||
      name === 'TrackStartError' ||
      message.includes('could not start video source')
    ) {
      return 'not_readable';
    }
    if (name === 'SecurityError' || message.includes('secure context')) {
      return 'insecure_context';
    }
    if (name === 'OverconstrainedError') {
      return 'not_found';
    }
  }
  return 'unknown';
}

export interface RecentScanSummary {
  barcode: string;
  name: string | null;
  brand: string | null;
  stars: number | null;
  grade: string | null;
}

export function readRecentScanSummaries(limit = 4): RecentScanSummary[] {
  try {
    const raw =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem('truelabel:scanned-products:v1')
        : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: RecentScanSummary[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as {
        barcode?: unknown;
        data?: {
          product?: { name?: unknown; brand?: unknown };
          score?: { stars?: { adjusted?: unknown }; nutriScore?: { grade?: unknown } };
        };
      };
      if (typeof rec.barcode !== 'string') continue;
      out.push({
        barcode: rec.barcode,
        name: typeof rec.data?.product?.name === 'string' ? rec.data.product.name : null,
        brand: typeof rec.data?.product?.brand === 'string' ? rec.data.product.brand : null,
        stars:
          typeof rec.data?.score?.stars?.adjusted === 'number'
            ? rec.data.score.stars.adjusted
            : null,
        grade:
          typeof rec.data?.score?.nutriScore?.grade === 'string'
            ? rec.data.score.nutriScore.grade
            : null,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}
