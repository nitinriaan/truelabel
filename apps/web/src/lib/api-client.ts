import type {
  AlternativesResponse,
  ReportCorrectionRequest,
  ReportCorrectionResponse,
} from '@truelabel/schemas';

export async function fetchAlternatives(
  barcode: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<AlternativesResponse | null> {
  try {
    const res = await fetchImpl(`/api/v1/alternatives/${encodeURIComponent(barcode)}`, {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<AlternativesResponse> | null;
    return json && Array.isArray(json.alternatives) ? (json as AlternativesResponse) : null;
  } catch {
    return null;
  }
}

export async function submitCorrectionReport(
  payload: ReportCorrectionRequest,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<{ ok: true; data: ReportCorrectionResponse } | { ok: false; message: string }> {
  try {
    const res = await fetchImpl('/api/v1/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const errObj = json as { error?: { message?: string } } | null;
      return {
        ok: false,
        message: errObj?.error?.message ?? `Submission failed (${res.status}).`,
      };
    }
    const candidate = json as Partial<ReportCorrectionResponse> | null;
    if (!candidate || typeof candidate.id !== 'string' || typeof candidate.status !== 'string') {
      return { ok: false, message: 'Unexpected server response.' };
    }
    return { ok: true, data: candidate as ReportCorrectionResponse };
  } catch {
    return { ok: false, message: 'Network unavailable. Try again when online.' };
  }
}
