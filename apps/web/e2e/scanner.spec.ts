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

      // Ensure the PWA service worker has finished installing before simulating offline navigation.
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
        }
      });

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

  test('runs Phase 7 Photo-OCR fallback upload -> user confirmation/edit -> score & community save', async ({
    page,
  }) => {
    const testBarcode = '8909876543210';

    // Mock /api/v1/ocr returning structured extraction so confirmation UI can be verified offline/CI
    await page.route('**/api/v1/ocr', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'ok',
          provider: 'gemini',
          cached: false,
          imageHash: 'a'.repeat(64),
          estimatedCostUsd: 0.0004,
          budgetStatus: {
            monthKey: '2026-12',
            spentUsd: 0.0004,
            capUsd: 5,
            capReached: false,
            remainingDailyIp: 9,
            dailyIpLimit: 10,
          },
          extraction: {
            product_name: 'OCR Extracted Oat Cookie',
            brand: 'Gramin Bake',
            serving_size_g: 25,
            servings_per_pack: 4,
            nutrition_basis: 'per_100g',
            nutrition: {
              energy_kcal: 455,
              energy_kj: null,
              fat_g: 16.5,
              sat_fat_g: 7.2,
              trans_fat_g: 0,
              carbs_g: 68,
              sugars_g: 24,
              added_sugars_g: 20,
              fiber_g: 4.1,
              protein_g: 6.8,
              sodium_mg: 280,
              salt_g: null,
            },
            ingredients_text: 'Refined Wheat Flour (Maida), Sugar, Oats (18%), Palm Oil, Salt',
            claims_on_pack: ['Multigrain'],
            allergens: ['wheat'],
            confidence: {
              overall: 0.91,
              fields_needing_review: ['nutrition.salt_g'],
            },
          },
        }),
      });
    });

    await page.goto(`/scan-label?barcode=${testBarcode}`);
    await expect(page.getByRole('heading', { name: /Read food label photo/i })).toBeVisible();

    // Upload a PNG image (triggers client resize/compression + /api/v1/ocr + confirmation screen)
    await page.getByLabel('Upload nutrition label photo').setInputFiles(pngPath);
    await expect(page.getByLabel('Product name')).toHaveValue('OCR Extracted Oat Cookie');
    await expect(page.getByLabel('Ingredients list (exact pack text)')).toHaveValue(
      /Refined Wheat Flour \(Maida\)/,
    );

    // User confirms/edits the product name before deterministic scoring
    await page.getByLabel('Product name').fill('Confirmed Multigrain Oat Cookie');
    await page.getByRole('button', { name: /Confirm & Calculate Score/i }).click();

    await page.waitForURL(`**/product/${testBarcode}`, { timeout: 15_000 });
    await expect(
      page.getByRole('heading', { name: /Confirmed Multigrain Oat Cookie/i }),
    ).toBeVisible();
    // Multigrain claim flagged when maida is #1 ingredient
    await expect(page.getByText(/Misleading-claim checks/i)).toBeVisible();
  });

  test('Phase 8 GATE 8: profile conditions change For you warnings without changing base score + JSON export & deletion', async ({
    page,
  }) => {
    // 1. Visit product with empty guest profile -> capture baseline hero rating & Nutri-Score grade
    await page.goto('/product/8901000000005');
    await expect(page.getByRole('heading', { name: /Classic Glucose Biscuits/i })).toBeVisible();
    const heroRatingBaseline = await page
      .getByLabel(/Health Star Rating .* out of 5/i)
      .textContent();
    const gradeBaseline = await page.getByLabel(/Nutri-Score grade /i).textContent();

    // 2. Enable multiple health conditions + toddler age band + allergy on /profile
    await page.goto('/profile');
    await expect(page.getByText(/Guest mode active/i)).toBeVisible();

    await page.getByLabel(/Diabetes \/ pre-diabetes/i).check();
    await page.getByLabel(/Hypertension \(high BP\)/i).check();
    await page.getByLabel(/^Children/i).check();
    await page.getByRole('button', { name: /Toddler \(< 4 yrs\)/i }).click();
    await page.getByLabel(/^Pregnancy/i).check();
    await page.getByRole('button', { name: 'Milk / Dairy' }).click();

    // 3. Re-visit the exact same product -> base score & grade MUST be identical; "For you" shows alerts
    await page.goto('/product/8901000000005');
    await expect(page.getByRole('heading', { name: /Classic Glucose Biscuits/i })).toBeVisible();
    const heroRatingWithProfile = await page
      .getByLabel(/Health Star Rating .* out of 5/i)
      .textContent();
    const gradeWithProfile = await page.getByLabel(/Nutri-Score grade /i).textContent();

    expect(heroRatingWithProfile).toBe(heroRatingBaseline);
    expect(gradeWithProfile).toBe(gradeBaseline);

    const forYouSection = page.getByRole('region', { name: /For you health warnings/i });
    await expect(forYouSection).toContainText(/Sugars & glycemic watch/i);
    await expect(forYouSection).toContainText(/consult your doctor/i);

    // 4. Test Data Export & Local Data Deletion on /profile
    await page.goto('/profile');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export my data \(JSON\)/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('truelabel-data-export.json');

    await page.getByRole('button', { name: /Delete all local data/i }).click();
    await page.getByRole('button', { name: /Confirm permanent deletion/i }).click();
    await expect(
      page.getByText(/All local profile preferences and cached scans cleared/i),
    ).toBeVisible();

    // Verify history was cleared too
    await page.goto('/history');
    await expect(page.getByText(/No cached scans yet/i)).toBeVisible();
  });

  test('Phase 9 GATE 9: switches EN -> Hindi at 375px mobile width across screens without overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 844 });
    await page.goto('/');

    // Switch header language toggle from EN -> Hindi (हिं)
    await page.getByRole('button', { name: 'Hindi' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { name: /फ़ूड पैक स्कैन करें/i })).toBeVisible();

    // Check 375px mobile layout has no horizontal overflow on home
    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(homeOverflow).toBe(false);

    // Navigate to product 8901000000005 and verify Hindi verdict, For you, Why score & Ingredient Sheet
    await page.goto('/product/8901000000005');
    await expect(page.getByText(/आपके लिए/)).toBeVisible();
    await expect(page.getByText(/यह स्कोर क्यों/)).toBeVisible();
    await expect(page.getByText(/सामग्री और खाद्य योजक/)).toBeVisible();

    await page.getByRole('button', { name: /322/i }).first().click();
    await expect(page.getByRole('dialog')).toContainText(/लेसिथिन/);
    await page.getByRole('button', { name: /सामग्री विवरण बंद करें/i }).click();

    // Verify Compare, History, and Profile persist Hindi preference across navigation
    await page.goto('/compare?left=8901000000001&right=8901000000005');
    await expect(page.getByRole('heading', { name: /उत्पादों की तुलना करें/i })).toBeVisible();

    await page.goto('/history');
    await expect(page.getByRole('heading', { name: /स्कैन इतिहास/i })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: /स्वास्थ्य प्रोफ़ाइल और खाता/i })).toBeVisible();

    // Navigate to /about -> /legal in Hindi & verify disclaimer + ODbL + Privacy live
    await page.goto('/about');
    await page.getByRole('link', { name: /गोपनीयता नीति, शर्तें और अस्वीकरण/i }).click();
    await page.waitForURL('**/legal');
    await expect(
      page.getByRole('heading', { name: /गोपनीयता नीति, शर्तें और अस्वीकरण/i }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Open Food Facts ODbL श्रेय/i })).toBeVisible();
  });
});
