# Architectural & Engineering Decisions

This log records key product, architectural, and dependency decisions made for **TrueLabel** (decision, rationale, and alternatives rejected).

---

## Product & Platform Defaults (Phase 0)

- **App name: `TrueLabel`**
  - _Why:_ Matches the project directory and user direction.
  - _Alternatives rejected:_ `LabelSach` (placeholder in initial specification).
- **Monorepo with `pnpm` workspaces**
  - _Why:_ Fast, disk-efficient dependency linking across `apps/*` and `packages/*`, keeping `packages/scoring` cleanly isolated from browser/server code.
  - _Alternatives rejected:_ npm workspaces (slower/looser hoisting), Turborepo (unnecessary overhead at MVP scale).
- **Hosting target: Vercel (free tier) + Supabase (Postgres, Auth, RLS)**
  - _Why:_ Zero-config Vite PWA hosting alongside TypeScript serverless functions, plus managed Postgres with Row Level Security.
  - _Alternatives rejected:_ Cloudflare Workers + custom Postgres (more setup for Node-compatible tooling); self-hosted VPS (ops overhead).
- **Internationalization priority: English + Hindi at MVP**
  - _Why:_ Broadest initial reach in India while proving bilingual UX, with `packages/i18n` structured for Telugu, Tamil, Bengali, Marathi, Kannada, and Gujarati post-MVP.
  - _Alternatives rejected:_ English-only MVP (excludes Hindi-first shoppers); launching 8 languages in MVP (translation QA bottleneck).
- **OCR cost control: \$5/month cap + Tesseract.js fallback**
  - _Why:_ Keeps variable AI costs near zero via barcode-first lookup, image-hash caching, rate limits, and free offline OCR fallback.
  - _Alternatives rejected:_ Uncapped vision API calls (runaway cost risk); Tesseract-only (lower accuracy on curved/glossy Indian labels).
- **Distribution: PWA only for MVP**
  - _Why:_ Instant mobile camera access via browser without Play Store review cycles; architecture remains compatible with a future Capacitor/TWA wrapper.
  - _Alternatives rejected:_ Native React Native / Flutter app or TWA in MVP (doubles build and release effort).

---

## Scoring Engine Decisions & Spec Verification (Phase 1)

- **Nutri-Score 2017 specification selected (`METHOD_VERSION = '2017-v1.0.0'`)**
  - _Why:_ Verified against Santé publique France 2017 rules and Open Food Facts implementation reference (retrieved 2026-11-30). Provides stable, well-documented parity with existing Open Food Facts fixtures.
  - _Discrepancies resolved vs. initial draft notes:_
    1. **Cheese exception direction:** In the official 2017 spec, excluding protein when `N >= 11` and `FVL < 5` is the _general-food_ rule; **cheeses** are the explicit exception where protein _is_ always subtracted even when `N >= 11`. Implemented separate `'cheese'` category support.
    2. **Beverage grid & Grade A rule:** Beverages use strict 100 ml scales (`<= 0`, `<= 30`, `> 30...` kJ; `<= 0`, `<= 1.5`, `> 1.5...` g sugars; FVL `0 / 2 / 4 / 10`; `FVL < 10` protein block at `N >= 11`), and Grade **A** is reserved exclusively for plain water (`B <= 1`, `C: 2–5`, `D: 6–9`, `E >= 10`).
    3. **Added fats:** Replaced absolute saturated fat points with the official SFA/Total Fat ratio (%) table (`< 10%` → 0 pts up to `>= 64%` → 10 pts).
  - _Alternatives rejected:_ Mixing general-food tables for drinks/oils (violates spec); adopting 2023/2024 Nutri-Score mid-MVP without benchmark fixtures (logged in `docs/OPEN_QUESTIONS.md` for future migration evaluation).
- **UK FSA per-portion Red override included in traffic lights**
  - _Why:_ Official UK DoH/FSA FoP guidance (retrieved 2026-11-30) mandates a Red light when a single serving exceeds 100 g (solids) or 150 ml (beverages) and provides > 30% of adult Reference Intake (`> 21 g` fat, `> 6 g` sat fat, `> 27 g` sugars, `> 1.8 g` salt).
  - _Alternatives rejected:_ Ignoring large serving sizes (misses oversized single-pack portions common in Indian snacks and bottled drinks).
- **Indian Daily Reference Intakes from FSSAI 2020 / ICMR-NIN**
  - _Why:_ Uses official FSSAI Labelling & Display Regulations 2020 adult 2,000 kcal RDA values (`67 g` total fat, `22 g` sat fat, `50 g` added sugar benchmark, `5 g` salt / `2,000 mg` sodium) rather than UK RIs (`70 g / 20 g / 90 g / 6 g`).
- **Missing `fiberG` handling**
  - _Why:_ Dietary fiber is not mandatory on Indian Nutrition Information Panels unless a fiber claim is made. Treating omitted `fiberG` as `0` positive points avoids marking most real Indian products `incomplete` while never inventing unverified positive credit. Core required fields (`energy`, `fatG`, `saturatedFatG`, `sugarsG`, `sodiumOrSalt`, `proteinG`) still trigger `status: 'incomplete'` when missing.

---

## Ingredient Parser & Knowledge Base Decisions (Phase 2)

- **Pure, `fs`-free `@truelabel/ingredients` with injected KB data**
  - _Why:_ Keeping `packages/ingredients` free of `node:fs` lets the browser PWA run ingredient parsing, KB matching, and hidden sugar/fat detection locally offline alongside the serverless API.
  - _Alternatives rejected:_ Reading `data/*.json` via `node:fs` inside `packages/ingredients` (breaks browser bundling).
- **Global longest-alias-first matching for sugar and fat detectors**
  - _Why:_ Prevents short generic aliases (`"sugar"`, `"vegetable oil"`) from shadowing compound aliases (`"invert sugar syrup"`, `"hydrogenated vegetable oil"`).
  - _Alternatives rejected:_ Rule-array-order matching (causes false classification of invert syrup as sucrose and hydrogenated vegetable fat as generic vegetable oil).
- **CI KB validation gate (`pnpm validate:kb`)**
  - _Why:_ Enforces Zod schema validation, unique INS/ID checks, non-empty `sources`, valid `last_reviewed` dates, and minimum seed counts (`>= 50` additives, `>= 75` ingredients) on every push/PR without adding new dependencies.
  - _Alternatives rejected:_ Ad-hoc manual review only (risks un-cited KB edits).

---

## Misleading-Claim Checker Decisions (Phase 3)

- **Rule-based, data-driven claims engine (`data/claims_rules.json` + `@truelabel/claims`)**
  - _Why:_ Keeps statutory FSSAI thresholds (`Schedule I`, `Regulation 6`, `Regulation 8/10`, `Schedule V`) inspectable and versionable in JSON without changing TypeScript code, and surfaces concrete product-level evidence for every flag.
  - _Alternatives rejected:_ Hardcoded thresholds inside UI components or LLM-judged claim checks (unverifiable and non-deterministic).
- **ICMR-NIN 2020 adult protein RDA (`54 g/day`) used for `10%` / `20%` protein claim checks**
  - _Why:_ Under FSSAI Advertising & Claims Regulations (2018) Schedule I, "Source of protein" requires ≥ 10% RDA per 100 g (5% per 100 ml / 100 kcal) and "High protein" requires ≥ 20% RDA per 100 g (10% per 100 ml / 100 kcal). Using ICMR-NIN 2020's `54 g/day` benchmark yields `10.8 g/100 g` (High) and `5.4 g/100 g` (Source), with the legacy `60 g/day` (`12 g` / `6 g`) table noted in `docs/OPEN_QUESTIONS.md`.
  - _Alternatives rejected:_ Arbitrary un-cited protein cutoffs.
- **Category-aware `tiny-serving-size` check**
  - _Why:_ Skips cooking fats/oils (`added_fat`), cheese slices (`cheese`), and condiments/concentrates so legitimate `15 g` oil/ghee servings do not trigger false alarms while catching `15 g` snack/cereal serving tricks.
  - _Alternatives rejected:_ Uniform `< 20 g` serving warning across all food categories.

---

## Data Layer & Backend Decisions (Phase 4)

- **Web Standard `Request` / `Response` API router (`apps/api`)**
  - _Why:_ Runs identically on Vercel Serverless/Edge Functions, Node.js `http`, and Vitest integration tests without heavy framework boilerplate.
  - _Alternatives rejected:_ Express or Fastify (Node-only request adapters and extra dependencies).
- **Repository abstraction (`DataRepository`) with `SupabaseDataRepository` + `InMemoryDataRepository`**
  - _Why:_ Isolates Postgres + RLS persistence (`supabase/migrations/0001_initial_schema.sql`) from business logic so CI tests and offline local dev run deterministically without a live database.
  - _Alternatives rejected:_ Calling Supabase client directly inside route handlers.
- **Open Food Facts v2 client with sliding-window rate limiter & ODbL attribution**
  - _Why:_ Sends required `User-Agent`, converts OFF `sodium_100g` (grams → mg), caches hits in `products`, and attaches ODbL attribution on every OFF-sourced response.

---

## PWA Shell & Scanner Decisions (Phase 5 & Phase 6)

- **Hybrid `BarcodeDetector` + `@zxing/browser` scanner engine**
  - _Why:_ Uses Chromium's hardware-accelerated `BarcodeDetector` (`ean_13`, `ean_8`, `upc_a`, `upc_e`, `code_128`, `itf`) when available and falls back to `@zxing/library` inside a dedicated Web Worker ([`zxing-worker.ts`](apps/web/src/lib/zxing-worker.ts)) on Safari/iOS/Firefox/headless browsers, keeping UI main-thread blocking near zero.
  - _Alternatives rejected:_ `BarcodeDetector`-only (fails on iOS Safari and Firefox); external paid SDK (cost & bundle bloat).
- **Virtual browser KB module (`virtual:truelabel-kb`) + route-level code splitting**
  - _Why:_ Exposes `data/*.json` to `@truelabel/ingredients` inside a lazy browser chunk so tap-for-detail ingredient sheets and client-side "For you" personalization work 100% offline while preserving strict TypeScript `rootDir: "src"`.
- **Local `/api/v1` Vite dev & preview middleware (`apps/web/vite-api-plugin.ts`)**
  - _Why:_ Serves `@truelabel/api` on the same origin as the Vite PWA so Playwright E2E tests and live mobile HTTPS tunnel testing work seamlessly without separate CORS configuration.
- **Two-layer offline scan cache (`vite-plugin-pwa` Workbox + `OfflineProductCache`)**
  - _Why:_ Workbox `NetworkFirst` runtime caching caches `/api/v1/product/*` responses while `localStorage`-backed `OfflineProductCache` powers `/history` and deterministic offline result banners.

---

## Photo-OCR Fallback Decisions (Phase 7)

- **Shared `@truelabel/ocr` deterministic bilingual label parser + strict Zod extraction schema**
  - _Why:_ Keeps vision model output strictly validated (`OcrExtractionSchema` with 1 automatic repair retry) and lets the browser run free on-device `tesseract.js` fallback offline or when monthly budget caps hit—always passing through an editable user confirmation screen before scoring.
- **Vision OCR cost control (`\$5.00`/month global cap, per-IP daily limit, SHA-256 hash & barcode caching)**
  - _Why:_ Client resize/compression (`1280 px` max, JPEG `0.82`), conservative per-scan vision cost estimates (`~$0.0004/scan` Gemini Flash, `~$0.0015/scan` OpenAI), and SHA-256 + barcode caching keep marginal OCR cost minimal.

---

## Accounts, Personalization & History Decisions (Phase 8)

- **Lazy-loaded Supabase Auth (Magic Link & Google OAuth) paired with Guest Local-Only Mode**
  - _Why:_ Keeps initial PWA JS under budget via dynamic `import('@supabase/supabase-js')` only when Supabase public keys exist, lets anyone scan and use health conditions locally without an account, and gives signed-in users an explicit `localOnly` toggle that strips health conditions/allergies from cloud storage.
- **Deterministic personalization strictly separated from `ScoreResult`, with one-click JSON export & full account deletion**
  - _Why:_ Guarantees `nutriScore`, `stars`, `trafficLights`, and `nova` never vary by health profile, while `/api/v1/account/export` and `DELETE /api/v1/account` delete scan history, profile rows, Supabase Auth user (`auth.admin.deleteUser`), and device storage cleanly.

---

## Internationalization & KB Depth Decisions (Phase 9)

- **`i18next` + `react-i18next` in `@truelabel/i18n` and `apps/web`**
  - _Why:_ Provides type-safe EN/HI locale switching persisted in `localStorage` (`truelabel:locale:v1`), sets `<html lang>` / `dir`, enforces 100% leaf-key + placeholder parity in CI, and supports adding Telugu/Tamil/Bengali/Marathi/Kannada/Gujarati via single JSON catalogs.
- **Expanded Knowledge Base (`115` additives, `154` ingredients) with `translations.hi`**
  - _Why:_ Exceeds the `100` additive and `150` ingredient targets with FSSAI/EFSA/JECFA/ICMR-NIN citations, `last_reviewed` dates, and translatable `name`/`purpose`/`canonical_name`/`summary` fields surfaced directly in `ProductPage` and `IngredientDetailSheet`.

---

## Security, Legal & Launch Hardening Decisions (Phase 10)

- **Zero-dependency privacy-scrubbing Sentry error reporter & Vercel HTTP security headers**
  - _Why:_ Enables optional free-tier `VITE_SENTRY_DSN` client error monitoring via native `fetch` while deterministically redacting `condition`, `allerg*`, `pregnan*`, `email`, and `authorization` fields (`[Filtered]`), paired with strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `ALLOWED_ORIGIN` CORS allowlist, and JPEG/PNG/WebP magic-byte upload checks.
- **Plain-language Privacy Policy, Terms & Brand Dispute Policy, Runbook & Contributor Guide**
  - _Why:_ Documents ODbL attribution, evidence-only correction policy, DPDP Act 2023 `TODO: legal review` items, operational OCR cost kill-switches, and KB contribution workflow in both repository docs (`docs/*.md`) and the live bilingual `/legal` route.
- **Automated Mobile Lighthouse CLI Gate & CI E2E + 100% Devanagari KB Parity**
  - _Why:_ Enforces automated Lighthouse >= 90 checks (`Performance`, `Accessibility`, `Best Practices`) + `/manifest.webmanifest` & `/sw.js` assertions via Playwright Chromium CDP, runs full Playwright E2E in GitHub Actions CI, and verifies Devanagari Hindi (`\u0900-\u097F`) across all `115` additives and `154` ingredients in `kb.test.ts`.

---

## Dependencies Added

| Package                              | Where              | Purpose (one-line explanation)                                                        | Alternatives rejected                                   |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `i18next` / `react-i18next`          | `i18n` / `web`     | Deterministic UI translation runtime & React hooks with fallback + parity             | Custom Context dictionary (misses plural/interpolation) |
| `@supabase/supabase-js`              | `apps/web`         | Lazy-loaded Supabase Auth client for optional magic-link & Google sign-in             | Custom OAuth PKCE/JWT hand-rolling                      |
| `tesseract.js`                       | `apps/web`         | Lazy-loaded offline/free OCR engine when vision API key/budget unavailable            | Cloud-only OCR (fails offline or past budget cap)       |
| `react` / `react-dom`                | `apps/web`         | UI runtime for the mobile-first PWA                                                   | Preact / Svelte (keep React ecosystem alignment)        |
| `react-router-dom`                   | `apps/web`         | Client-side routing across `/`, `/product/:barcode`, `/history`, `/about`             | Custom hash routing                                     |
| `@zxing/browser` / `-lib`            | `apps/web`         | Cross-browser JS barcode fallback when native `BarcodeDetector` is absent             | Quagga2 (heavier bundle for EAN/UPC + image decode)     |
| `lucide-react`                       | `apps/web`         | Accessible vector icons paired with text/color on traffic lights & actions            | Hand-rolled SVGs per button                             |
| `vite` / `@vitejs/plugin-react`      | `apps/web`         | Fast ESBuild/Rolldown bundler and React JSX transform for PWA                         | Webpack / CRA                                           |
| `tailwindcss` / `@tailwindcss/vite`  | `apps/web`         | Utility-first styling with Tailwind v4 Vite plugin                                    | CSS modules                                             |
| `vite-plugin-pwa` / `workbox-window` | `apps/web`         | Generates `manifest.webmanifest`, Workbox SW, and client SW registration              | Hand-written Workbox build script                       |
| `@playwright/test`                   | `apps/web`         | Browser E2E test runner supporting fake media streams & offline contexts              | Cypress                                                 |
| `jsdom`                              | `apps/web`         | DOM environment devDependency for browser helper unit tests                           | happy-dom                                               |
| `lighthouse`                         | `apps/web`         | Automated mobile PWA, performance, and accessibility CLI audit against preview builds | Manual DevTools-only Lighthouse checks                  |
| `@types/react` / `-dom`              | `apps/web`         | Strict TypeScript type declarations for React 19 components                           | Ambient JSX types                                       |
| `@supabase/supabase-js`              | `apps/api`         | Official Supabase Postgres client for server-side product and report CRUD             | Raw `pg` pool (extra connection mgmt in serverless)     |
| ------------------------             | ------------------ | --------------------------------------------------------------------------            | -------------------------------------------------       |
| `typescript`                         | root               | Static type-checking across all apps and shared pure-TS packages                      | Plain JS (unsafe for deterministic scoring logic)       |
| `@types/node`                        | root               | Type declarations for Node built-ins used in tests, Vitest config, and API            | Ambient `declare module` workarounds                    |
| `vitest`                             | root               | Fast TypeScript-native unit test runner matching Vite ecosystem                       | Jest (heavier ESM/TS config)                            |
| `eslint`                             | root               | Static linting to catch bugs and enforce code consistency                             | Biome (keep standard ESLint + Prettier ecosystem)       |
| `@eslint/js`                         | root               | Official ESLint recommended JS base rules for flat config                             | Legacy `.eslintrc`                                      |
| `typescript-eslint`                  | root               | TypeScript parser and recommended lint rules for ESLint v9                            | TSLint (deprecated)                                     |
| `eslint-config-prettier`             | root               | Disables ESLint formatting rules that conflict with Prettier                          | Manual rule overrides                                   |
| `prettier`                           | root               | Consistent code formatting across TS, JSON, YAML, and Markdown                        | Manual formatting                                       |
| `husky`                              | root               | Git hook runner to enforce `lint-staged` before commits                               | Manual discipline                                       |
| `lint-staged`                        | root               | Runs ESLint and Prettier only on staged files for fast commits                        | Full-repo pre-commit lint (slow)                        |
| `zod`                                | `packages/schemas` | Runtime schema validation for API payloads, OCR output, and KB entries                | Manual type guards (error-prone)                        |
