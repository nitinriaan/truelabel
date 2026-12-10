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

      await page.getByRole('link', { name: /^Packaged Toned Milk Dahi/i }).click();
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

  test('walks through Phase 6 Result, Ingredient Sheet, Profile For You, Compare, How we score, and About screens', async ({
    page,
  }) => {
    // 1. Configure Profile conditions locally (Diabetes + Wheat allergy)
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: /Health profile/i })).toBeVisible();
    await page.getByText('Diabetes / pre-diabetes').click();
    await page.getByRole('button', { name: 'Wheat' }).click();

    // 2. Open Classic Glucose Biscuits result and inspect "For you", Why this score, and Ingredient Detail Sheet
    await page.goto('/product/8901000000005');
    await expect(page.getByRole('heading', { name: /Classic Glucose Biscuits/i })).toBeVisible();
    await expect(page.getByText('1 / 5')).toBeVisible();
    await expect(page.getByText('Nutri-Score D')).toBeVisible();
    await expect(page.getByText('Verified Fixture')).toBeVisible();

    // "For you" warnings present while base score remains 1 / 5
    await expect(page.getByText(/Allergen alert: contains or may contain wheat/i)).toBeVisible();
    await expect(page.getByText(/Sugars & glycemic watch/i)).toBeVisible();

    // Tap Lecithin / INS 322 ingredient chip to open Ingredient Detail Sheet
    await page.getByRole('button', { name: /322/i }).first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(/INS 322/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close ingredient details' }).click();
    await expect(sheet).toBeHidden();

    // Open and submit Report a data error modal
    await page.getByRole('button', { name: /Report a data error/i }).click();
    const reportDialog = page.getByRole('dialog', { name: /Report a data correction/i });
    await expect(reportDialog).toBeVisible();
    await reportDialog.getByLabel(/Correct value printed on the pack/i).fill('Sugars: 25.0 g');
    await reportDialog.getByRole('button', { name: 'Submit Correction' }).click();
    await expect(reportDialog.getByText(/Correction submitted for review/i)).toBeVisible();
    await reportDialog.getByRole('button', { name: 'Done' }).click();

    // 3. Walk through Compare, History, How we score, and About screens
    await page.goto('/compare?left=8901000000001&right=8901000000005');
    await expect(page.getByRole('heading', { name: /Compare products/i })).toBeVisible();
    await expect(page.getByRole('table')).toContainText('100% Wholegrain Rolled Oats');
    await expect(page.getByRole('table')).toContainText('Classic Glucose Biscuits');

    await page.goto('/history');
    await expect(page.getByText('Classic Glucose Biscuits')).toBeVisible();

    await page.goto('/how-we-score');
    await expect(page.getByRole('heading', { name: /How we score/i })).toBeVisible();

    await page.goto('/about');
    await expect(page.getByRole('heading', { name: /About & data sources/i })).toBeVisible();
    await expect(page.getByText(/Open Food Facts/i)).toBeVisible();
  });
});
