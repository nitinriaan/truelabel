# TrueLabel — Agent Instructions

## Overview

`TrueLabel` is a mobile-first packaged food health scanner PWA (India-focused). It computes deterministic Health Star Ratings (1–5), Nutri-Score grades (A–E), traffic-light nutrition indicators, NOVA classifications, ingredient/additive breakdowns, misleading-claim flags, and profile-based warnings.

**Core rule:** An AI model never decides a score. Scoring is 100% deterministic in `packages/scoring` and tested against published specifications and real Indian product fixtures.

## Tech Stack & Structure

- **Language / Runtime:** TypeScript (strict), Node.js >= 20, `pnpm` workspaces monorepo
- **Apps:**
  - `apps/web` — React + Vite + Tailwind CSS PWA (mobile-first, offline cache, `BarcodeDetector` + `@zxing/browser`)
  - `apps/api` — TypeScript serverless API (`/api/v1/*`, Vercel target, Supabase Postgres + Auth + RLS)
- **Packages:**
  - `packages/scoring` — Pure TS scoring engine (no DOM or network dependencies)
  - `packages/ingredients` — Ingredient parser, normalizer, sugar/fat alias detectors, KB matcher
  - `packages/claims` — Rule-based misleading-claim checker
  - `packages/schemas` — Shared Zod schemas and TypeScript types
  - `packages/i18n` — `react-i18next` translation resources (`en`, `hi`, ready for regional languages)
- **Data & Docs:**
  - `data/` — Curated JSON knowledge bases and `data/fixtures/` test products
  - `docs/` — `DECISIONS.md`, `OPEN_QUESTIONS.md`, `DATA_SOURCES.md`, `METHODOLOGY.md`, `PRIVACY.md`
- **Antigravity Customizations:**
  - `.agents/rules/` — Project-specific coding and workflow rules
  - `.agents/skills/` — Reusable multi-step skills (`<skill-name>/SKILL.md`)
  - `.agents/agents/` — Project-scoped custom subagent definitions (`<agent-name>/agent.md`)

## Development Commands

- **Install dependencies:** `pnpm install`
- **Lint:** `pnpm lint`
- **Format check / fix:** `pnpm format:check` / `pnpm format`
- **Typecheck:** `pnpm typecheck`
- **Run tests:** `pnpm test`
- **Build:** `pnpm build`

## Working Guidelines

- Work phase-by-phase per the master build plan and stop at each GATE for review.
- Never invent nutrition facts, thresholds, regulatory limits, or citations; mark unknowns as `TODO: verify against <source>` and log them in `docs/OPEN_QUESTIONS.md`.
- Log any new dependency in `docs/DECISIONS.md` with a one-line explanation.
- Write unit tests alongside pure logic (`packages/scoring`, `packages/ingredients`, `packages/claims`, `packages/schemas`).
- Never commit secrets, API keys, or `.env` files; document every required variable in `.env.example`.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, and `pnpm test` after changes and report only verified results.
