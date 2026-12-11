import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@truelabel/schemas': fileURLToPath(
        new URL('./packages/schemas/src/index.ts', import.meta.url),
      ),
      '@truelabel/scoring': fileURLToPath(
        new URL('./packages/scoring/src/index.ts', import.meta.url),
      ),
      '@truelabel/ingredients': fileURLToPath(
        new URL('./packages/ingredients/src/index.ts', import.meta.url),
      ),
      '@truelabel/claims': fileURLToPath(
        new URL('./packages/claims/src/index.ts', import.meta.url),
      ),
      '@truelabel/ocr': fileURLToPath(new URL('./packages/ocr/src/index.ts', import.meta.url)),
      '@truelabel/i18n': fileURLToPath(new URL('./packages/i18n/src/index.ts', import.meta.url)),
      '@truelabel/api': fileURLToPath(new URL('./apps/api/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    passWithNoTests: false,
    testTimeout: 15000,
  },
});
