import { createApiHandler } from './app.js';
import { OpenFoodFactsClient } from './off-client.js';
import { SlidingWindowRateLimiter } from './rate-limiter.js';
import {
  InMemoryDataRepository,
  SupabaseDataRepository,
  type DataRepository,
} from './repository.js';
import { buildSeedEntriesFromFixtures } from './scripts/seed.js';

let cachedHandler: ((request: Request) => Promise<Response>) | undefined;

function createRepositoryFromEnv(): DataRepository {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceRoleKey) {
    return new SupabaseDataRepository(url, serviceRoleKey);
  }
  return new InMemoryDataRepository(buildSeedEntriesFromFixtures());
}

export function getDefaultHandler(): (request: Request) => Promise<Response> {
  if (!cachedHandler) {
    const repository = createRepositoryFromEnv();
    const rateLimiter = new SlidingWindowRateLimiter(60, 60_000);
    const offClient = new OpenFoodFactsClient({ rateLimiter });
    cachedHandler = createApiHandler({ repository, offClient });
  }
  return cachedHandler;
}

export default async function handler(request: Request): Promise<Response> {
  return getDefaultHandler()(request);
}
