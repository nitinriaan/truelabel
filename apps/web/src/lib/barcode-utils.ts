import { BarcodeSchema } from '@truelabel/schemas';

export type CameraErrorCode =
  | 'permission_denied'
  | 'not_found'
  | 'not_readable'
  | 'insecure_context'
  | 'unsupported'
  | 'unknown';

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
  const parsed = BarcodeSchema.safeParse(cleaned);
  return parsed.success ? parsed.data : null;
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
