/* global Request, Response */
import { performance } from 'node:perf_hooks';
import {
  buildSeedEntriesFromFixtures,
  createApiHandler,
  InMemoryDataRepository,
  loadKnowledgeBase,
  OpenFoodFactsClient,
  SlidingWindowRateLimiter,
} from '../apps/api/dist/index.js';

const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY ?? 20);
const TOTAL_REQUESTS = Number(process.env.LOAD_REQUESTS ?? 400);

const repository = new InMemoryDataRepository(buildSeedEntriesFromFixtures());
const kb = loadKnowledgeBase();
const app = createApiHandler({
  repository,
  kb,
  rateLimiter: new SlidingWindowRateLimiter(10_000, 60_000),
  offClient: new OpenFoodFactsClient({
    fetchImpl: async () => new Response('', { status: 404 }),
  }),
});

const requestsFactory = [
  () => new Request('https://truelabel.test/api/v1/product/8901000000005'),
  () => new Request('https://truelabel.test/api/v1/alternatives/8901000000005'),
  () =>
    new Request('https://truelabel.test/api/v1/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Load Test Snack',
        nutritionPer100g: {
          energyKcal: 420,
          fatG: 14,
          saturatedFatG: 6,
          sugarsG: 20,
          saltG: 0.9,
          fiberG: 3,
          proteinG: 7,
        },
        ingredientsText: 'Whole Wheat Flour, Sugar, Sunflower Oil, Salt',
      }),
    }),
];

async function runWorker(workerId, latencies, failures) {
  for (let i = workerId; i < TOTAL_REQUESTS; i += CONCURRENCY) {
    const req = requestsFactory[i % requestsFactory.length]();
    const t0 = performance.now();
    const res = await app(req);
    await res.arrayBuffer();
    latencies.push(performance.now() - t0);
    if (!res.ok) failures.push(res.status);
  }
}

const latencies = [];
const failures = [];
const wallStart = performance.now();

await Promise.all(
  Array.from({ length: CONCURRENCY }, (_, idx) => runWorker(idx, latencies, failures)),
);

const wallMs = performance.now() - wallStart;
latencies.sort((a, b) => a - b);
const percentile = (p) =>
  latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))];

console.log(
  JSON.stringify(
    {
      totalRequests: TOTAL_REQUESTS,
      concurrency: CONCURRENCY,
      wallTimeMs: Math.round(wallMs),
      throughputReqPerSec: Math.round((TOTAL_REQUESTS / wallMs) * 1000),
      p50Ms: Math.round(percentile(0.5) * 100) / 100,
      p95Ms: Math.round(percentile(0.95) * 100) / 100,
      maxMs: Math.round(percentile(1.0) * 100) / 100,
      errorCount: failures.length,
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exit(1);
}
