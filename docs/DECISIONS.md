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

## Dependencies Added (Phase 0)

| Package                  | Where              | Purpose (one-line explanation)                                         | Alternatives rejected                             |
| ------------------------ | ------------------ | ---------------------------------------------------------------------- | ------------------------------------------------- |
| `typescript`             | root               | Static type-checking across all apps and shared pure-TS packages       | Plain JS (unsafe for deterministic scoring logic) |
| `vitest`                 | root               | Fast TypeScript-native unit test runner matching Vite ecosystem        | Jest (heavier ESM/TS config)                      |
| `eslint`                 | root               | Static linting to catch bugs and enforce code consistency              | Biome (keep standard ESLint + Prettier ecosystem) |
| `@eslint/js`             | root               | Official ESLint recommended JS base rules for flat config              | Legacy `.eslintrc`                                |
| `typescript-eslint`      | root               | TypeScript parser and recommended lint rules for ESLint v9             | TSLint (deprecated)                               |
| `eslint-config-prettier` | root               | Disables ESLint formatting rules that conflict with Prettier           | Manual rule overrides                             |
| `prettier`               | root               | Consistent code formatting across TS, JSON, YAML, and Markdown         | Manual formatting                                 |
| `husky`                  | root               | Git hook runner to enforce `lint-staged` before commits                | Manual discipline                                 |
| `lint-staged`            | root               | Runs ESLint and Prettier only on staged files for fast commits         | Full-repo pre-commit lint (slow)                  |
| `zod`                    | `packages/schemas` | Runtime schema validation for API payloads, OCR output, and KB entries | Manual type guards (error-prone)                  |
