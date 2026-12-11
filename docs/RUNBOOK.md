# TrueLabel Operations Runbook

## 1. Architecture & Hosting Summary

- **Frontend PWA:** Vite + React (`apps/web`) deployed to Vercel (`apps/web/dist`) with `vercel.json` CSP/security headers and Workbox offline Service Worker.
- **Backend API:** TypeScript serverless handler (`api/vercel.ts` -> `apps/api/dist/vercel.js`) deployed under `/api/v1/*`.
- **Database & Auth:** Supabase Postgres + Row Level Security + Supabase Auth (Magic Link & Google OAuth).

## 2. Environment Variables (Vercel / Staging / Production)

Configure in Vercel project settings (never commit `.env` files; see `.env.example`):

- **Public Client (`apps/web`):**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_SENTRY_DSN` _(optional free-tier error monitoring)_
- **Server-Side (`apps/api`):**
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `ALLOWED_ORIGIN` _(e.g. `https://truelabel.app,https://preview.truelabel.app`)_
  - `OFF_USER_AGENT` _(required by Open Food Facts API etiquette)_
  - `OCR_LLM_API_KEY` _(server-side Gemini/OpenAI key — optional; app falls back to client Tesseract when absent)_
  - `OCR_MONTHLY_BUDGET_USD` _(default `5.00`)_
  - `OCR_DAILY_IP_LIMIT` _(default `10`)_

## 3. Database Setup & Migrations

Run migrations in strict numeric order against your Supabase project (`supabase/migrations/`):

1. `0001_initial_schema.sql` (`products`, `profiles`, `scan_history`, `corrections`, RLS policies)
2. `0002_ocr_cache.sql` (`ocr_cache`, `ocr_usage_logs`)
3. `0003_scan_history_snapshot.sql` (`product_name`, `brand` snapshot columns)

Seed starter Indian fixtures cleanly:

```bash
pnpm --filter @truelabel/api build
pnpm --filter @truelabel/api seed
```

## 4. Incident & Cost-Control Playbooks

- **Vision OCR Budget Spike (`OCR_MONTHLY_BUDGET_USD`):**
  - Inspect live spend anytime via `GET /api/v1/ocr/stats` or `/about`.
  - When `spentUsd >= 5.00`, `POST /api/v1/ocr` automatically cuts over to free on-device `tesseract.js` fallback (`status: "fallback_required"`).
  - **Emergency manual kill-switch:** Set `OCR_MONTHLY_BUDGET_USD=0` or remove `OCR_LLM_API_KEY` in Vercel and redeploy; photo scanning keeps working offline via Tesseract without cloud cost.
- **Open Food Facts Upstream Rate-Limiting (`429`):**
  - `OpenFoodFactsClient` includes a sliding-window limiter (`60 req/min` default). Check `OFF_USER_AGENT` is valid; cached `public.products` rows bypass OFF lookups.
- **Privacy / Account Deletion Escalation:**
  - Users delete their own account via Profile -> **Delete account & data** (`DELETE /api/v1/account`). If manual verification is needed, confirm zero rows remain in `auth.users`, `public.profiles`, and `public.scan_history` for that UUID.

## 5. Pre-Deploy Verification Gate

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm validate:kb
pnpm test
pnpm build
pnpm --filter @truelabel/web test:e2e
```
