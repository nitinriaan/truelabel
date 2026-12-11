# Contributor Guide: Adding Additives, Ingredients & Claim Rules

TrueLabel is an evidence-first codebase. **Never invent health claims, nutrition thresholds, or safety verdicts.** Every Knowledge Base (KB) addition must pass strict Zod validation, citation checks, and unit tests.

## 1. Adding an Additive (`data/additives.json`)

1. Research the additive across authoritative primary sources:
   - **FSSAI** Food Products Standards and Food Additives Regulations (Indian limits/bans)
   - **EFSA** scientific re-evaluation opinions
   - **WHO / FAO JECFA** monographs (ADI, specifications)
   - **IARC** (only if applicable)
2. Add a unique entry keyed by Codex/Indian `ins` string (e.g. `"414"`):
   - Required fields: `ins`, `e_number`, `name`, `aliases`, `category`, `purpose`, `concern_level` (`low|moderate|high`), `evidence_strength`, `merits`, `demerits`, `who_should_be_careful`, `regulatory_notes`, `sources` (`>= 1` `{ title, url, retrieved }` URL), and `last_reviewed` (`YYYY-MM-DD`).
   - Add `translations.hi`: `{ "name": "...", "purpose": "..." }`.
   - If FSSAI category MPLs are not yet verified against the latest gazette text, explicitly note `TODO: verify exact FSSAI category MPL` and record it in `docs/OPEN_QUESTIONS.md`.

## 2. Adding an Ingredient (`data/ingredients.json`)

1. Assign a unique kebab-case `id` and canonical name.
2. Include common English aliases, Hinglish/Hindi label spellings, and regional terms in `aliases`.
3. Set `category`, `processing_level` (`whole`, `minimally_processed`, `culinary_ingredient`, `processed`, or `ultra_processed_marker`), `allergen_tags`, `dietary_flags`, cited `sources`, `last_reviewed`, and `translations.hi`.

## 3. Adding or Updating a Claim Rule (`data/claims_rules.json` + `packages/claims`)

1. Cite the exact **FSSAI Advertising and Claims Regulations (2018)** or **Labelling and Display Regulations (2020)** clause in `data/claims_rules.json`.
2. Add the deterministic evaluation rule in `packages/claims/src/checker.ts` returning observable `evidence` strings from the product's own nutrition or ingredient data.
3. Add **both a positive (passes) and negative (flagged)** unit test in `packages/claims/src/__tests__/claims.test.ts`.

## 4. Validate Before Opening a PR

```bash
pnpm validate:kb
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
```
