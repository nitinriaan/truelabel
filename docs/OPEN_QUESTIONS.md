# Open Questions & Verification Checklist

Items listed here **must be verified against authoritative primary sources** before implementing the corresponding phase. Never guess thresholds, regulatory definitions, or health claims.

## Phase 1 (Scoring Engine)

- [ ] **Nutri-Score official specification (2017 vs. updated 2023/2024 algorithm):** Fetch the official Santé publique France documentation to verify exact thresholds for general foods, beverages, cheeses, and added fats/oils. Confirm whether MVP uses 2017 or updated algorithm and record discrepancies here and in `docs/DECISIONS.md`.
- [ ] **UK FSA front-of-pack traffic light thresholds:** Verify official UK Department of Health / FSA guide thresholds per 100 g and per 100 ml (especially beverage and per-portion criteria).
- [ ] **ICMR-NIN Daily Reference Intakes (India):** Verify ICMR-NIN Recommended Dietary Allowances / reference intake values for adults (energy, total fat, saturated fat, sugars, sodium/salt) for `% of daily reference intake` display.

## Phase 2 (Ingredients & Additives KB)

- [ ] **Additive regulatory status & ADI notes:** Verify each seeded additive (starting with the 50-additive Phase 2 batch) against EFSA, WHO/FAO JECFA, IARC, and FSSAI Food Safety and Standards (Food Products Standards and Food Additives) Regulations.
- [ ] **EU warning-label requirements:** Verify which food colours (e.g., Tartrazine E102, Sunset Yellow E110, Allura Red E129, Carmoisine E122, Ponceau 4R E124, Quinoline Yellow E104) carry mandatory EU warning text and check FSSAI equivalents.

## Phase 3 (Misleading-Claim Checker)

- [ ] **FSSAI Advertising and Claims Regulations (2018 & amendments):** Verify exact Indian statutory thresholds for claims such as "High protein", "Protein rich", "Low fat", "No added sugar", "Sugar free", "Natural", "Whole grain / Multigrain", and "Made with real fruit".
- [ ] **FSSAI Labelling and Display Regulations (2020 & amendments):** Verify serving-size disclosure rules, front-of-pack nutrition rules, and allergen declaration requirements.

## Phase 4–10 (Backend, OCR, Privacy & Legal)

- [ ] **Open Food Facts ODbL share-alike boundary:** Clarify exact ODbL share-alike obligations if community-contributed products and OFF-derived records are stored together in `products` (keep clear provenance per row).
- [ ] **Vision OCR provider selection:** Choose specific vision model (e.g., Gemini Flash vs. alternatives) within the \$5/month budget ceiling and log per-image token cost.
- [ ] **India Digital Personal Data Protection (DPDP) Act compliance:** `TODO: legal review` — verify consent, purpose limitation, export, and deletion requirements for optional user health profiles.
