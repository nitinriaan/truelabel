# TrueLabel

**TrueLabel** is a mobile-first Progressive Web App (PWA) for scanning packaged food barcodes (focused on India) and delivering transparent, deterministic, evidence-based health insights.

## Core Principles

- **Deterministic scoring:** Grades (1–5 stars, A–E Nutri-Score, UK-style traffic lights, NOVA group) are computed strictly by a published, testable TypeScript algorithm—never by an AI model.
- **LLMs strictly scoped:** Used only for structured OCR extraction from label photos (always confirmed by the user) and plain-language summaries grounded in computed facts.
- **No brand money, ever:** Zero sponsored scores or paid placements.
- **Not medical advice:** Informational guidance only, with clear disclaimers.
- **Offline-tolerant & privacy-first:** Scoring runs on-device, cached scans work offline, and health profiles support local-only mode and full deletion.

## Repository Layout

```text
.
├── apps/
│   ├── web/              # React + Vite + Tailwind PWA (Phase 5+)
│   └── api/              # Serverless API functions (Phase 4+)
├── packages/
│   ├── scoring/          # Pure TS scoring engine (Phase 1)
│   ├── ingredients/      # Ingredient parser, normalizer & KB matcher (Phase 2)
│   ├── claims/           # Misleading-claim checker rules (Phase 3)
│   ├── schemas/          # Shared Zod schemas & types
│   └── i18n/             # English & Hindi translations (Phase 9+)
├── data/                 # Curated JSON KBs & real product fixtures
├── docs/                 # Methodology, decisions, open questions, data sources
└── .github/workflows/    # CI (lint, format, typecheck, test)
```

## Development Commands

Requires **Node.js >= 20** and **pnpm >= 9**.

```bash
pnpm install        # Install dependencies
pnpm lint           # Run ESLint across workspace
pnpm format:check   # Check Prettier formatting
pnpm typecheck      # Run TypeScript typechecking in all packages/apps
pnpm validate:kb   # Validate additive, ingredient, alias & claim rules JSON KBs
pnpm test          # Run Vitest unit & API integration tests
pnpm build         # Build all workspace packages & production PWA
pnpm --filter @truelabel/web test:e2e  # Run Playwright mobile/PWA E2E suite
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
