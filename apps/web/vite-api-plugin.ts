import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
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

function mountStaticGzipPreview(middlewares: PreviewServer['middlewares'], webRoot: string) {
  const distAssetsDir = resolve(webRoot, 'dist', 'assets');
  const mimeByExt: Record<string, string> = {
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
  };
  const cache = new Map<string, { gzip: Buffer; mime: string }>();

  middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const urlPath = (req.url ?? '').split('?')[0] ?? '';
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    if (
      req.method !== 'GET' ||
      !acceptEncoding.includes('gzip') ||
      !urlPath.startsWith('/assets/')
    ) {
      next();
      return;
    }

    const fileName = basename(urlPath);
    const ext = extname(fileName).toLowerCase();
    const mime = mimeByExt[ext];
    if (!mime) {
      next();
      return;
    }

    let entry = cache.get(fileName);
    if (!entry) {
      const fullPath = resolve(distAssetsDir, fileName);
      if (!existsSync(fullPath)) {
        next();
        return;
      }
      entry = { gzip: gzipSync(readFileSync(fullPath)), mime };
      cache.set(fileName, entry);
    }

    res.statusCode = 200;
    res.setHeader('content-type', entry.mime);
    res.setHeader('content-encoding', 'gzip');
    res.setHeader('vary', 'Accept-Encoding');
    res.setHeader('cache-control', 'public, max-age=31536000, immutable');
    res.setHeader('content-length', String(entry.gzip.length));
    res.end(entry.gzip);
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
      mountStaticGzipPreview(server.middlewares, server.config.root);
      await mountApiMiddleware(server.middlewares);
    },
  };
}
