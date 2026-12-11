# TrueLabel

**TrueLabel** is a mobile-first Progressive Web App (PWA) for scanning packaged food barcodes (focused on India) and delivering deterministic, evidence-based nutrition scores, ingredient breakdowns, misleading-claim flags, and personalized health warnings in English and Hindi.

## Core Principles

- **Deterministic scoring:** Health Stars (1.0–5.0), Nutri-Score grades (A–E), UK FSA-style traffic lights, Indian FSSAI % RDA badges, and NOVA groups are computed strictly by a pure, testable TypeScript engine—never by an AI model.
- **Scoped OCR extraction:** Vision AI (`Gemini` / `OpenAI`) is used only as a rate-limited, budget-capped fallback when a barcode is missing, always falls back to free offline `tesseract.js` when needed, and requires user confirmation before scoring.
- **No brand money, ever:** Zero sponsored scores, paid placements, or ad trackers; data corrections are reviewed strictly on physical label evidence.
- **Not medical advice:** Informational and educational guidance only, with clear clinical disclaimers.
- **Offline-first & privacy-first:** Scoring runs deterministically, scanned products work offline, and health profiles support guest local-only mode, JSON data export, and full account deletion.

## Implemented Capabilities

- **Barcode & Photo Scanner:** Camera scanning (`BarcodeDetector` + `@zxing/browser` worker fallback), torch/camera switch, image upload, and manual entry.
- **Scoring Engine (`@truelabel/scoring`):** Nutri-Score 2017 (general food, beverages, added fats, cheeses), Health Stars with transparent NOVA-4 / high-concern deductions, traffic lights, and deterministic property tests.
- **Ingredient & Additive KB (`@truelabel/ingredients`):** Nested ingredient parser, sugar & fat alias detectors, and cited monographs across **115 additives** and **154 ingredients** (`data/`).
- **Misleading-Claim Checker (`@truelabel/claims`):** **12 deterministic claim rules** aligned with FSSAI Advertising and Claims (2018) & Labelling (2020) regulations.
- **Bilingual MVP (`@truelabel/i18n`):** Complete English (`en`) and Hindi (`hi`) UI catalogs with a persistent `EN | हिं` switcher and regional locale architecture.
- **Accounts & Sync (`apps/api`, Supabase):** Optional email magic-link & Google OAuth sign-in, guest local-only storage, cloud history/profile sync with RLS, `/api/v1/account/export`, and `DELETE /api/v1/account`.

## Repository Layout

```text
.
├── api/
│   └── vercel.ts         # Vercel serverless entry wrapping apps/api
├── apps/
│   ├── web/              # React + Vite + Tailwind PWA & Workbox offline SW
│   └── api/              # Versioned /api/v1/* handlers (Supabase, OFF, OCR, auth)
├── packages/
│   ├── scoring/          # Pure TS scoring engine
│   ├── ingredients/      # Ingredient parser, normalizer & KB matcher
│   ├── claims/           # Rule-based misleading-claim checker
│   ├── ocr/              # Bilingual nutrition/ingredient OCR parser & cost ledger
│   ├── schemas/          # Shared Zod schemas & TypeScript contracts
│   └── i18n/             # English & Hindi translations (extensible locales)
├── data/                 # Cited additive, ingredient, alias & claim JSON KBs + fixtures
├── supabase/migrations/  # Postgres schema, RLS policies & OCR cache migrations
├── scripts/              # KB validator & API load-test benchmark
├── docs/                 # Methodology, privacy, terms, runbook & contributor guides
└── vercel.json           # Deployment routing & CSP/security headers
```

## Quickstart (Local Development)

Requires **Node.js >= 20** and **pnpm >= 9**.

```bash
pnpm install
cp .env.example .env.local   # Optional: local seeded fixtures work without external keys
pnpm --filter @truelabel/web dev
```

Open `http://localhost:5173` (comes pre-wired with local fixture API middleware so sample Indian barcodes and `/scan-label` work offline without Supabase keys).

## Verification & Build Commands

```bash
pnpm lint                              # ESLint across workspace
pnpm format:check                      # Prettier check
pnpm typecheck                         # Build libs & TypeScript check across all 8 projects
pnpm validate:kb                       # Verify KB schemas, citations, dates & counts
pnpm test                              # Vitest unit, property, security & API integration tests
pnpm build                             # Build all packages & production PWA
node scripts/load-test.mjs             # Concurrent API throughput & latency benchmark
pnpm --filter @truelabel/web test:e2e  # Playwright mobile/PWA E2E suite
```

## Documentation

- [docs/METHODOLOGY.md](docs/METHODOLOGY.md) — Deterministic Nutri-Score, Health Star, Traffic Light & NOVA algorithms
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) — Data sources & licensing (ODbL, FSSAI, EFSA, JECFA, ICMR-NIN)
- [docs/PRIVACY.md](docs/PRIVACY.md) — Plain-language privacy commitments, local-only mode & data rights
- [docs/TERMS.md](docs/TERMS.md) — Terms of use, medical disclaimer & brand-dispute policy
- [docs/LOCALIZATION.md](docs/LOCALIZATION.md) — Adding languages & native-speaker Hindi checklist
- [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) — How to add new cited additives, ingredients & claim rules
- [docs/RUNBOOK.md](docs/RUNBOOK.md) — Vercel & Supabase deployment runbook and OCR budget controls
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architectural & dependency log
- [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md) — Regulatory/data items pending verification
