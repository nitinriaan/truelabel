import { createApiHandler } from './app.js';
import { SupabaseAuthVerifier, type AuthVerifier } from './auth.js';
import { OpenFoodFactsClient } from './off-client.js';
import { SlidingWindowRateLimiter } from './rate-limiter.js';
import {
  InMemoryDataRepository,
  SupabaseDataRepository,
  type DataRepository,
} from './repository.js';
import { buildSeedEntriesFromFixtures } from './scripts/seed.js';

let cachedHandler: ((request: Request) => Promise<Response>) | undefined;

function createBackendFromEnv(): {
  repository: DataRepository;
  authVerifier: AuthVerifier | null;
} {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceRoleKey) {
    return {
      repository: new SupabaseDataRepository(url, serviceRoleKey),
      authVerifier: new SupabaseAuthVerifier(url, serviceRoleKey),
    };
  }
  return {
    repository: new InMemoryDataRepository(buildSeedEntriesFromFixtures()),
    authVerifier: null,
  };
}

export function getDefaultHandler(): (request: Request) => Promise<Response> {
  if (!cachedHandler) {
    const { repository, authVerifier } = createBackendFromEnv();
    const rateLimiter = new SlidingWindowRateLimiter(60, 60_000);
    const offClient = new OpenFoodFactsClient({ rateLimiter });
    cachedHandler = createApiHandler({ repository, offClient, authVerifier });
  }
  return cachedHandler;
}

export default async function handler(request: Request): Promise<Response> {
  return getDefaultHandler()(request);
}
