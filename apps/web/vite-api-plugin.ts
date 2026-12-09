import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../..');

function resolveDataDir(): string {
  const candidates = [resolve(REPO_ROOT, 'data'), resolve(process.cwd(), 'data')];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return candidates[0]!;
}

async function readNodeRequestBody(req: IncomingMessage): Promise<Uint8Array | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function mountApiMiddleware(
  middlewares: ViteDevServer['middlewares'] | PreviewServer['middlewares'],
) {
  const api = await import('@truelabel/api');
  const dataDir = resolveDataDir();
  const repoRoot = dirname(dataDir);
  const kb = api.loadKnowledgeBase(dataDir);
  const repository = new api.InMemoryDataRepository();

  try {
    const seeded = api.buildSeedEntriesFromFixtures(repoRoot);
    for (const entry of seeded) {
      await repository.upsertProduct(entry);
    }
  } catch {
    // Allow running cleanly even if fixture file is unavailable.
  }

  const handler = api.createApiHandler({
    repository,
    offClient: new api.OpenFoodFactsClient({ timeoutMs: 10000 }),
    kb,
  });

  middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const reqUrl = req.url ?? '/';
    if (!reqUrl.startsWith(api.API_PREFIX)) {
      next();
      return;
    }

    try {
      const host = req.headers.host ?? 'localhost';
      const protocol = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
      const url = new URL(reqUrl, `${protocol}://${host}`);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) {
          for (const v of value) headers.append(key, v);
        } else if (typeof value === 'string') {
          headers.set(key, value);
        }
      }

      const body = await readNodeRequestBody(req);
      const webRequest = new Request(url.toString(), {
        method: req.method ?? 'GET',
        headers,
        body: body ? Buffer.from(body) : undefined,
      });

      const webResponse = await handler(webRequest);
      res.statusCode = webResponse.status;
      webResponse.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const out = Buffer.from(await webResponse.arrayBuffer());
      res.end(out);
    } catch (error) {
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: error instanceof Error ? error.message : 'Unexpected API error',
          },
        }),
      );
    }
  });
}

/**
 * Serves `/api/v1/*` inside Vite dev and preview servers so mobile HTTPS tunnels
 * and Playwright tests work against one origin with real scoring + OFF lookups.
 */
export function truelabelApiPlugin(): Plugin {
  return {
    name: 'truelabel-local-api',
    async configureServer(server) {
      await mountApiMiddleware(server.middlewares);
    },
    async configurePreviewServer(server) {
      await mountApiMiddleware(server.middlewares);
    },
  };
}
