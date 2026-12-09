import { resolve } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { ensureFakeBarcodeMedia } from './barcode-media.js';

const TEST_EAN13 = '8901000000002';
const MEDIA_DIR = resolve(process.cwd(), 'test-results/barcode-media');
const { y4mPath, pngPath } = ensureFakeBarcodeMedia(TEST_EAN13, MEDIA_DIR);

test.describe('Phase 5 PWA & barcode scanner E2E', () => {
  test('decodes EAN-13 barcode from fake Chromium camera stream, loads product, and works offline', async () => {
    const browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-video-capture=${y4mPath}`,
      ],
    });

    try {
      const context = await browser.newContext({
        permissions: ['camera'],
        viewport: { width: 390, height: 844 },
      });
      const page = await context.newPage();

      await page.goto('http://127.0.0.1:4173/');

      // Scanner auto-detects the EAN-13 barcode from the fake camera video stream and navigates.
      await page.waitForURL(`**/product/${TEST_EAN13}`, { timeout: 20_000 });
      await expect(page.getByRole('heading', { name: /Packaged Toned Milk Dahi/i })).toBeVisible();
      await expect(page.getByText('4.5 / 5')).toBeVisible();
      await expect(page.getByText('Nutri-Score A')).toBeVisible();
      await expect(page.getByText('Verified Fixture')).toBeVisible();

      // Verify offline cache renders the previously scanned product when offline.
      await context.setOffline(true);
      await page.goto('http://127.0.0.1:4173/history');
      await expect(page.getByRole('heading', { name: /Scan history/i })).toBeVisible();
      await expect(page.getByText(/Packaged Toned Milk Dahi/i)).toBeVisible();

      await page.getByRole('link', { name: /Packaged Toned Milk Dahi/i }).click();
      await page.waitForURL(`**/product/${TEST_EAN13}`);
      await expect(page.getByText(/Offline cached result/i)).toBeVisible();
      await expect(page.getByText('4.5 / 5')).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test('handles denied camera permission gracefully and scans barcode image + manual entry + manifest', async ({
    page,
    request,
  }) => {
    // Check PWA manifest endpoint & health endpoint
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { short_name: string; display: string };
    expect(manifest.short_name).toBe('TrueLabel');
    expect(manifest.display).toBe('standalone');

    const healthRes = await request.get('/api/v1/health');
    expect(healthRes.status()).toBe(200);

    // Override getUserMedia to simulate denied permission cleanly
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () =>
            Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
          enumerateDevices: () => Promise.resolve([]),
        },
      });
    });

    await page.goto('/');
    await expect(page.getByRole('alert').getByText(/Camera permission was denied/i)).toBeVisible();

    // Test manual entry invalid feedback
    await page.getByLabel('Enter barcode number manually').fill('1234');
    await page.getByRole('button', { name: 'Check Product' }).click();
    await expect(page.getByRole('alert').getByText(/valid 8 to 14 digit/i)).toBeVisible();

    // Test image upload barcode decoding fallback using the generated EAN-13 PNG
    await page.getByLabel('Upload barcode image file').setInputFiles(pngPath);
    await page.waitForURL(`**/product/${TEST_EAN13}`, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: /Packaged Toned Milk Dahi/i })).toBeVisible();
  });
});
