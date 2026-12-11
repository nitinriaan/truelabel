import {
  AccountExportSchema,
  ApiErrorSchema,
  DeleteAccountResponseSchema,
  ScanHistoryListResponseSchema,
  UserProfilePayloadSchema,
} from '@truelabel/schemas';
import { describe, expect, it } from 'vitest';
import {
  buildSeedEntriesFromFixtures,
  createApiHandler,
  InMemoryAuthVerifier,
  InMemoryDataRepository,
  OpenFoodFactsClient,
} from '../index.js';

function createTestApp() {
  const repository = new InMemoryDataRepository(buildSeedEntriesFromFixtures());
  const authVerifier = new InMemoryAuthVerifier([
    {
      token: 'valid-user-token',
      user: { id: 'user-1111', email: 'asha@example.com' },
    },
    {
      token: 'other-user-token',
      user: { id: 'user-2222', email: 'rohan@example.com' },
    },
  ]);

  const app = createApiHandler({
    repository,
    authVerifier,
    offClient: new OpenFoodFactsClient({
      fetchImpl: (async () => new Response('', { status: 404 })) as typeof fetch,
    }),
  });

  return { app, repository, authVerifier };
}

describe('Phase 8 accounts, profile sync, scan history, export & deletion API', () => {
  it('rejects unauthenticated and invalid bearer requests with 401 ApiError', async () => {
    const { app } = createTestApp();

    const noHeader = await app(new Request('https://truelabel.test/api/v1/profile'));
    expect(noHeader.status).toBe(401);
    expect(ApiErrorSchema.safeParse(await noHeader.json()).success).toBe(true);

    const badToken = await app(
      new Request('https://truelabel.test/api/v1/history', {
        headers: { authorization: 'Bearer invalid-token' },
      }),
    );
    expect(badToken.status).toBe(401);
    expect(ApiErrorSchema.safeParse(await badToken.json()).success).toBe(true);
  });

  it('syncs user profile, enforces localOnly privacy stripping, and isolates users', async () => {
    const { app } = createTestApp();

    // Default empty profile
    const initial = await app(
      new Request('https://truelabel.test/api/v1/profile', {
        headers: { authorization: 'Bearer valid-user-token' },
      }),
    );
    expect(initial.status).toBe(200);
    const initialParsed = UserProfilePayloadSchema.parse(await initial.json());
    expect(initialParsed.conditions).toEqual([]);
    expect(initialParsed.localOnly).toBe(false);

    // Update profile
    const saveRes = await app(
      new Request('https://truelabel.test/api/v1/profile', {
        method: 'PUT',
        headers: {
          authorization: 'Bearer valid-user-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          conditions: ['diabetes', 'children', 'pregnancy'],
          allergies: ['peanut', 'milk'],
          childAgeBand: 'toddler',
          language: 'en',
          localOnly: false,
        }),
      }),
    );
    expect(saveRes.status).toBe(200);
    const saved = UserProfilePayloadSchema.parse(await saveRes.json());
    expect(saved.conditions).toEqual(['diabetes', 'children', 'pregnancy']);
    expect(saved.allergies).toEqual(['peanut', 'milk']);
    expect(saved.childAgeBand).toBe('toddler');

    // Other user remains isolated
    const otherRes = await app(
      new Request('https://truelabel.test/api/v1/profile', {
        headers: { authorization: 'Bearer other-user-token' },
      }),
    );
    expect(UserProfilePayloadSchema.parse(await otherRes.json()).conditions).toEqual([]);

    // Enabling localOnly clears cloud health conditions/allergies
    const localOnlyRes = await app(
      new Request('https://truelabel.test/api/v1/profile', {
        method: 'PUT',
        headers: {
          authorization: 'Bearer valid-user-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          conditions: ['diabetes'],
          allergies: ['peanut'],
          childAgeBand: 'toddler',
          language: 'en',
          localOnly: true,
        }),
      }),
    );
    expect(localOnlyRes.status).toBe(200);
    const localSaved = UserProfilePayloadSchema.parse(await localOnlyRes.json());
    expect(localSaved.localOnly).toBe(true);
    expect(localSaved.conditions).toEqual([]);
    expect(localSaved.allergies).toEqual([]);
    expect(localSaved.childAgeBand).toBeNull();
  });

  it('records scan history, deduplicates barcode, exports all data, and deletes full account', async () => {
    const { app, authVerifier } = createTestApp();

    // Sync profile & two scans
    await app(
      new Request('https://truelabel.test/api/v1/profile', {
        method: 'PUT',
        headers: {
          authorization: 'Bearer valid-user-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          conditions: ['hypertension', 'kidneyDisease'],
          allergies: ['soy'],
          childAgeBand: null,
          language: 'hi',
          localOnly: false,
        }),
      }),
    );

    const add1 = await app(
      new Request('https://truelabel.test/api/v1/history', {
        method: 'POST',
        headers: {
          authorization: 'Bearer valid-user-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          barcode: '8901000000005',
          productName: 'Classic Glucose Biscuits',
          brand: 'Fixture',
          stars: 1.5,
          grade: 'E',
        }),
      }),
    );
    expect(add1.status).toBe(201);

    // Repeat scan of same barcode deduplicates instead of duplicating row
    await app(
      new Request('https://truelabel.test/api/v1/history', {
        method: 'POST',
        headers: {
          authorization: 'Bearer valid-user-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          barcode: '8901000000005',
          productName: 'Classic Glucose Biscuits',
          brand: 'Fixture',
          stars: 1.5,
          grade: 'E',
        }),
      }),
    );

    const listRes = await app(
      new Request('https://truelabel.test/api/v1/history', {
        headers: { authorization: 'Bearer valid-user-token' },
      }),
    );
    expect(listRes.status).toBe(200);
    const listParsed = ScanHistoryListResponseSchema.parse(await listRes.json());
    expect(listParsed.items).toHaveLength(1);
    expect(listParsed.items[0]?.barcode).toBe('8901000000005');

    // Data export
    const exportRes = await app(
      new Request('https://truelabel.test/api/v1/account/export', {
        headers: { authorization: 'Bearer valid-user-token' },
      }),
    );
    expect(exportRes.status).toBe(200);
    const exported = AccountExportSchema.parse(await exportRes.json());
    expect(exported.account).toEqual({
      mode: 'authenticated',
      userId: 'user-1111',
      email: 'asha@example.com',
    });
    expect(exported.profile.conditions).toEqual(['hypertension', 'kidneyDisease']);
    expect(exported.scanHistory).toHaveLength(1);

    // Full account deletion
    const deleteRes = await app(
      new Request('https://truelabel.test/api/v1/account', {
        method: 'DELETE',
        headers: { authorization: 'Bearer valid-user-token' },
      }),
    );
    expect(deleteRes.status).toBe(200);
    expect(DeleteAccountResponseSchema.parse(await deleteRes.json()).deleted).toBe(true);
    expect(authVerifier.deletedUserIds).toEqual(['user-1111']);

    // Token is invalidated immediately after deletion
    const afterDelete = await app(
      new Request('https://truelabel.test/api/v1/profile', {
        headers: { authorization: 'Bearer valid-user-token' },
      }),
    );
    expect(afterDelete.status).toBe(401);
  });
});
