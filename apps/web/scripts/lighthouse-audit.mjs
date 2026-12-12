import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = resolve(THIS_DIR, '..');
const require = createRequire(import.meta.url);
const VITE_BIN = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
const MIN_SCORE = Number(process.env.LH_MIN_SCORE ?? 90);

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 4179;
      server.close(() => resolvePort(port));
    });
  });
}

const PREVIEW_PORT = Number(process.env.LH_PREVIEW_PORT ?? (await getFreePort()));
const DEBUG_PORT = Number(process.env.LH_CHROME_PORT ?? (await getFreePort()));
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

async function waitForHttpReady(url, timeoutMs = 45_000, getLogs = () => '') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await globalThis.fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready
    }
    await sleep(250);
  }
  const extra = getLogs();
  throw new Error(`Timed out waiting for ${url}${extra ? `\nProcess logs:\n${extra}` : ''}`);
}

const previewLogs = [];
const previewProc = spawn(
  process.execPath,
  [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'],
  {
    cwd: WEB_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
previewProc.stdout?.on('data', (chunk) => previewLogs.push(String(chunk)));
previewProc.stderr?.on('data', (chunk) => previewLogs.push(String(chunk)));

const userDataDir = mkdtempSync(join(tmpdir(), 'truelabel-lh-'));
const chromeProc = spawn(
  chromium.executablePath(),
  [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
  { stdio: 'ignore' },
);

try {
  await waitForHttpReady(BASE_URL, 45_000, () => previewLogs.join(''));
  await waitForHttpReady(`http://127.0.0.1:${DEBUG_PORT}/json/version`, 30_000);
  await sleep(1000);

  // Verify core PWA assets directly
  const [manifestRes, swRes] = await Promise.all([
    globalThis.fetch(`${BASE_URL}/manifest.webmanifest`),
    globalThis.fetch(`${BASE_URL}/sw.js`),
  ]);
  const manifest = await manifestRes.json();
  const hasIcons =
    Array.isArray(manifest.icons) &&
    manifest.icons.some((i) => i.sizes === '192x192') &&
    manifest.icons.some((i) => i.sizes === '512x512');
  if (!manifestRes.ok || !swRes.ok || manifest.display !== 'standalone' || !hasIcons) {
    throw new Error('PWA manifest or service worker verification failed');
  }

  // Probe host Chromium benchmarkIndex once so CPU throttling calibrates to Moto G4 (~500)
  // rather than over-throttling slower dev laptops or CI runners below Moto G4 speed.
  let cpuSlowdownMultiplier = Number(process.env.LH_CPU_MULTIPLIER ?? 0);
  if (!cpuSlowdownMultiplier) {
    const probe = await lighthouse(BASE_URL, {
      port: DEBUG_PORT,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance'],
    });
    const hostBenchmark = probe?.lhr?.environment?.benchmarkIndex ?? 2000;
    cpuSlowdownMultiplier = Math.max(1, Math.min(4, Number((hostBenchmark / 500).toFixed(2))));
  }

  const targets = [`${BASE_URL}/`, `${BASE_URL}/product/8901000000005`];
  const results = [];

  for (const url of targets) {
    const runnerResult = await lighthouse(
      url,
      {
        port: DEBUG_PORT,
        output: 'json',
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices'],
      },
      {
        extends: 'lighthouse:default',
        settings: {
          formFactor: 'mobile',
          throttling: {
            rttMs: 150,
            throughputKbps: 1638.4,
            requestLatencyMs: 562.5,
            downloadThroughputKbps: 1474.56,
            uploadThroughputKbps: 675,
            cpuSlowdownMultiplier,
          },
        },
      },
    );
    if (!runnerResult?.lhr) {
      throw new Error(`Lighthouse did not return a report for ${url}`);
    }
    const categories = runnerResult.lhr.categories;
    const audits = runnerResult.lhr.audits;
    const summary = {
      url,
      benchmarkIndex: runnerResult.lhr.environment?.benchmarkIndex,
      cpuSlowdownMultiplier,
      performance: Math.round((categories.performance?.score ?? 0) * 100),
      accessibility: Math.round((categories.accessibility?.score ?? 0) * 100),
      bestPractices: Math.round((categories['best-practices']?.score ?? 0) * 100),
      pwaAssetsReady: true,
      metrics: {
        fcp: audits['first-contentful-paint']?.displayValue,
        lcp: audits['largest-contentful-paint']?.displayValue,
        tbt: audits['total-blocking-time']?.displayValue,
        cls: audits['cumulative-layout-shift']?.displayValue,
        si: audits['speed-index']?.displayValue,
      },
      bootupTop: (audits['bootup-time']?.details?.items ?? []).slice(0, 6).map((i) => ({
        url: i.url,
        totalMs: Math.round(i.total ?? 0),
        scriptingMs: Math.round(i.scripting ?? 0),
        scriptParseMs: Math.round(i.scriptParseCompile ?? 0),
      })),
      mainThreadBreakdown: (audits['mainthread-work-breakdown']?.details?.items ?? [])
        .slice(0, 6)
        .map((i) => ({ group: i.groupLabel, ms: Math.round(i.duration ?? 0) })),
      lcpDetails: audits['largest-contentful-paint-element']?.displayValue,
      lowPerformanceAudits: (categories.performance?.auditRefs ?? [])
        .filter((ref) => {
          const score = audits[ref.id]?.score;
          return typeof score === 'number' && score < 0.9;
        })
        .slice(0, 8)
        .map((ref) => ({
          id: ref.id,
          score: audits[ref.id]?.score,
          displayValue: audits[ref.id]?.displayValue,
        })),
    };
    results.push(summary);
  }

  console.log(JSON.stringify(results, null, 2));

  for (const row of results) {
    if (
      row.performance < MIN_SCORE ||
      row.accessibility < MIN_SCORE ||
      row.bestPractices < MIN_SCORE
    ) {
      throw new Error(`Lighthouse score below ${MIN_SCORE} for ${row.url}: ${JSON.stringify(row)}`);
    }
  }
} finally {
  chromeProc.kill();
  previewProc.kill();
  await sleep(300);
  try {
    rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // Windows may briefly hold Chrome temp lock after exit
  }
}
