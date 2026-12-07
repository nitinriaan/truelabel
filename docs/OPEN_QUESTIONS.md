# Open Questions & Verification Checklist

Items listed here **must be verified against authoritative primary sources** before implementing the corresponding phase. Never guess thresholds, regulatory definitions, or health claims.

## Phase 1 (Scoring Engine) — Verified & Follow-ups

- [x] **Nutri-Score official specification (2017 algorithm):** Verified Santé publique France 2017 tables for general foods, cheeses, beverages (100 ml), and added fats (SFA/total-fat ratio), retrieved 2026-11-30 and documented in `docs/METHODOLOGY.md` and `docs/DECISIONS.md`.
- [x] **UK FSA front-of-pack traffic light thresholds:** Verified UK DoH/FSA thresholds per 100 g, per 100 ml, and per-portion >30% RI Red overrides, retrieved 2026-11-30.
- [x] **ICMR-NIN / FSSAI Daily Reference Intakes (India):** Verified FSSAI Labelling & Display Regulations 2020 2,000 kcal adult reference values (`67 g` fat, `22 g` sat fat, `50 g` added sugar, `2,000 mg` sodium / `5 g` salt).
- [ ] **Post-MVP Nutri-Score 2023/2024 update:** Evaluate migrating from the 2017 algorithm to the updated 2023/2024 Nutri-Score rules (stricter dairy/beverage/sweetener rules, 15-pt salt scale) once Open Food Facts & fixture benchmarks are aligned.
- [ ] **Exact product-pack verification for Indian fixtures:** The 20+ Phase 1 product fixtures in `data/fixtures/indian-products.json` represent realistic nutrition panels from common Indian packaged food categories; verify barcode-exact labels against Open Food Facts / physical packs during Phase 4 ingestion (`TODO: verify exact pack barcode & batch values against physical pack / OFF`).

## Phase 2 (Ingredients & Additives KB)

- [x] **Core additive safety & EU warning-label verification (initial 65 additives):** Verified EFSA, WHO/FAO JECFA, IARC, EU Regulation 1333/2008 (Southampton Six child-activity warning on E102, E104, E110, E122, E124, E129), and FSSAI bans (Potassium Bromate 924, Cyclamates 952) vs. EU-only E171 ban, retrieved 2026-12-01.
- [ ] **Category-specific FSSAI Maximum Permitted Levels (MPLs):** Individual food-category ppm ceilings in FSSAI's Food Products Standards and Food Additives Regulations (Appendix A) are marked `TODO: verify exact category MPL` in `data/additives.json` and should be cross-checked before displaying numeric ppm limits.
- [ ] **Phase 9 KB expansion:** Expand from 65 additives and 100 ingredients to >= 100 additives and >= 150 ingredients with Hindi translations.

## Phase 3 (Misleading-Claim Checker)

- [x] **FSSAI Advertising and Claims Regulations (2018) core thresholds:** Verified Schedule I limits (`Low Fat <= 3 g/100 g` solid / `1.5 g/100 ml` liquid, `Fat-Free <= 0.5 g`, `Sugar-Free <= 0.5 g`, `Low Calorie <= 40 kcal/100 g` solid / `20 kcal/100 ml` liquid, `Source of Protein >= 10% RDA/100 g`, `High Protein >= 20% RDA/100 g`), Regulation 6 (`No Added Sugar`), Regulation 8/10 (`Healthy`, `Immunity`), and Schedule V (`Natural`, `Pure`), retrieved 2026-12-08.
- [ ] **Protein RDA baseline reconciliation (`54 g` vs `60 g`) & fruit-content category floors:** Verify whether FSSAI enforcement currently evaluates `High Protein` against ICMR-NIN 2020 `54 g` (`10.8 g/100 g`) or legacy `60 g` (`12 g/100 g`), and verify category-specific minimum fruit pulp % rules (e.g., thermally processed fruit drink `>= 10%` vs fruit nectar `>= 20%`) marked `TODO` in `data/claims_rules.json`.
- [x] **FSSAI Labelling and Display Regulations (2020) baseline:** Verified per-100 g/100 ml + per-serve % RDA rules and allergen/realistic-serving requirements; `TODO` on exact ongoing FOPL (front-of-pack warning symbol) notification updates.

## Phase 4–10 (Backend, OCR, Privacy & Legal)

- [ ] **Open Food Facts ODbL share-alike boundary:** Clarify exact ODbL share-alike obligations if community-contributed products and OFF-derived records are stored together in `products` (keep clear provenance per row).
- [ ] **Vision OCR provider selection:** Choose specific vision model (e.g., Gemini Flash vs. alternatives) within the \$5/month budget ceiling and log per-image token cost.
- [ ] **India Digital Personal Data Protection (DPDP) Act compliance:** `TODO: legal review` — verify consent, purpose limitation, export, and deletion requirements for optional user health profiles.
