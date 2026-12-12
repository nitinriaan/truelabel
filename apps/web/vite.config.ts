import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { truelabelApiPlugin } from './vite-api-plugin.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../..');

function truelabelKbPlugin(): Plugin {
  const VIRTUAL_ID = 'virtual:truelabel-kb';
  const RESOLVED_ID = '\0' + VIRTUAL_ID;

  return {
    name: 'truelabel-kb-virtual',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const dataDir = existsSync(resolve(REPO_ROOT, 'data'))
        ? resolve(REPO_ROOT, 'data')
        : resolve(process.cwd(), 'data');
      const readJson = (file: string) => readFileSync(resolve(dataDir, file), 'utf8');
      return [
        `export const additives = ${readJson('additives.json')};`,
        `export const ingredients = ${readJson('ingredients.json')};`,
        `export const sugarAliases = ${readJson('sugar_aliases.json')};`,
        `export const fatAliases = ${readJson('fat_aliases.json')};`,
      ].join('\n');
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    truelabelKbPlugin(),
    truelabelApiPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'TrueLabel — Food Health Scanner',
        short_name: 'TrueLabel',
        description:
          'Transparent, deterministic packaged food health scanner for India with offline caching.',
        theme_color: '#0f766e',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        categories: ['food', 'health', 'shopping'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        globIgnores: [
          '**/zxing-worker*',
          '**/kb-worker*',
          '**/esm-*',
          '**/_virtual_truelabel-kb*',
          '**/dist-*',
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url, request }) =>
              request.method === 'GET' && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'truelabel-lazy-assets-v1',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url, request }) =>
              request.method === 'GET' && url.pathname.startsWith('/api/v1/product/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'truelabel-scanned-products-v1',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  worker: {
    format: 'es',
    plugins: () => [truelabelKbPlugin()],
  },
  build: {
    rollupOptions: {
      output: {
        experimentalMinChunkSize: 20_000,
        manualChunks(id) {
          if (
            id.includes('/node_modules/react/') ||
            id.includes('\\node_modules\\react\\') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('\\node_modules\\react-dom\\') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('\\node_modules\\scheduler\\') ||
            id.includes('/node_modules/react-router') ||
            id.includes('\\node_modules\\react-router')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('/node_modules/i18next') ||
            id.includes('\\node_modules\\i18next') ||
            id.includes('/node_modules/react-i18next') ||
            id.includes('\\node_modules\\react-i18next')
          ) {
            return 'vendor-i18n';
          }
          if (
            id.includes('/node_modules/lucide-react/') ||
            id.includes('\\node_modules\\lucide-react\\')
          ) {
            return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    port: 4173,
    allowedHosts: true,
  },
});
