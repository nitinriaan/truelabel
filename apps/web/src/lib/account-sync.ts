import type {
  AccountExport,
  AddScanHistoryRequest,
  DeleteAccountResponse,
  ProductApiResponse,
  ScanHistoryItem,
  ScanHistoryListResponse,
  UserProfilePayload,
} from '@truelabel/schemas';
import { getCurrentAuthSession, signOutAuth } from './auth-client.js';
import { OfflineProductCache, type CachedProductEntry } from './offline-cache.js';
import {
  clearUserProfile,
  loadUserProfile,
  payloadToProfile,
  profileToPayload,
  saveUserProfile,
  type UserHealthProfile,
} from './profile-store.js';

function authHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    accept: 'application/json',
    authorization: `Bearer ${token}`,
    ...extra,
  };
}

export async function fetchCloudProfile(
  token: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<UserHealthProfile | null> {
  try {
    const res = await fetchImpl('/api/v1/profile', {
      headers: authHeaders(token),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as UserProfilePayload;
    return payloadToProfile(json);
  } catch {
    return null;
  }
}

export async function saveCloudProfile(
  token: string,
  profile: UserHealthProfile,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<boolean> {
  try {
    const payload = profileToPayload(profile);
    const res = await fetchImpl('/api/v1/profile', {
      method: 'PUT',
      headers: authHeaders(token, { 'content-type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudHistory(
  token: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<ScanHistoryItem[] | null> {
  try {
    const res = await fetchImpl('/api/v1/history', {
      headers: authHeaders(token),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<ScanHistoryListResponse>;
    return Array.isArray(json.items) ? json.items : [];
  } catch {
    return null;
  }
}

export async function recordCloudScan(
  product: ProductApiResponse,
  token?: string | null,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<boolean> {
  try {
    const session = token ? { accessToken: token } : await getCurrentAuthSession();
    if (!session?.accessToken) return false;
    const profile = loadUserProfile();
    if (profile.localOnly) return false;

    const payload: AddScanHistoryRequest = {
      barcode: product.product.barcode,
      productName: product.product.name ?? null,
      brand: product.product.brand ?? null,
      stars: product.score.stars.adjusted,
      grade: product.score.nutriScore.grade,
    };
    const res = await fetchImpl('/api/v1/history', {
      method: 'POST',
      headers: authHeaders(session.accessToken, { 'content-type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearCloudHistory(
  token: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<boolean> {
  try {
    const res = await fetchImpl('/api/v1/history', {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function buildLocalDataExport(
  profile: UserHealthProfile = loadUserProfile(),
  cachedEntries: CachedProductEntry[] = new OfflineProductCache().list(),
): AccountExport {
  return {
    exportedAt: new Date().toISOString(),
    appVersion: 'v1',
    account: {
      mode: 'guest_local',
      userId: null,
      email: null,
    },
    profile: profileToPayload(profile),
    scanHistory: cachedEntries.map((entry, idx) => ({
      id: `local-${idx}-${entry.barcode}`,
      barcode: entry.barcode,
      productName: entry.data.product.name ?? null,
      brand: entry.data.product.brand ?? null,
      stars: entry.data.score.stars.adjusted,
      grade: entry.data.score.nutriScore.grade,
      scannedAt: entry.cachedAt,
    })),
  };
}

export async function exportUserAccountData(
  token?: string | null,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<AccountExport> {
  const localExport = buildLocalDataExport();
  if (!token) return localExport;

  try {
    const res = await fetchImpl('/api/v1/account/export', {
      headers: authHeaders(token),
    });
    if (!res.ok) return localExport;
    const cloudExport = (await res.json()) as AccountExport;
    // Merge local profile if localOnly was chosen so user receives a complete snapshot.
    if (localExport.profile.localOnly) {
      return {
        ...cloudExport,
        profile: localExport.profile,
      };
    }
    return cloudExport;
  } catch {
    return localExport;
  }
}

export function clearAllLocalUserData(): void {
  clearUserProfile();
  new OfflineProductCache().clear();
}

export async function deleteFullUserAccount(
  token?: string | null,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<{ ok: boolean; mode: 'authenticated' | 'guest_local'; message?: string }> {
  if (!token) {
    clearAllLocalUserData();
    return { ok: true, mode: 'guest_local' };
  }

  try {
    const res = await fetchImpl('/api/v1/account', {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!res.ok) {
      return {
        ok: false,
        mode: 'authenticated',
        message: `Account deletion failed (${res.status}).`,
      };
    }
    const json = (await res.json()) as DeleteAccountResponse;
    if (!json.deleted) {
      return { ok: false, mode: 'authenticated', message: 'Account deletion did not complete.' };
    }
    clearAllLocalUserData();
    await signOutAuth();
    return { ok: true, mode: 'authenticated' };
  } catch {
    return { ok: false, mode: 'authenticated', message: 'Network error while deleting account.' };
  }
}

export function triggerJsonDownload(filename: string, data: unknown): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function hasProfilePreferences(profile: UserHealthProfile): boolean {
  return Object.values(profile.conditions).some(Boolean) || profile.allergies.length > 0;
}

export async function syncLocalAndCloudProfileOnLogin(
  token: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<UserHealthProfile> {
  const local = loadUserProfile();
  const cloud = await fetchCloudProfile(token, fetchImpl);
  if (cloud && !local.localOnly && !cloud.localOnly) {
    if (hasProfilePreferences(cloud)) {
      saveUserProfile(cloud);
      return cloud;
    }
    if (hasProfilePreferences(local)) {
      await saveCloudProfile(token, local, fetchImpl);
      return local;
    }
  }
  return local;
}
