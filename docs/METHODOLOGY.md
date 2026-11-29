# TrueLabel Scoring Methodology (`2017-v1.0.0`)

TrueLabel computes all scores deterministically on-device in [`packages/scoring`](../packages/scoring/src/index.ts). **No AI or machine-learning model ever decides a score.** Given identical inputs, the engine always produces identical outputs.

> **Disclaimer:** TrueLabel scores and nutritional summaries are for informational purposes only and do not constitute medical or dietary advice.

---

## 1. Sources & Retrieval Log

| Standard / Reference                                                                | Authority                                                  | Source URL                                                                            | Retrieved  |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------- |
| Nutri-Score (2017 Calculation Rules: General Foods, Beverages, Cheeses, Added Fats) | Santé publique France                                      | https://www.santepubliquefrance.fr/en/nutri-score                                     | 2026-11-30 |
| Nutri-Score Technical Implementation Reference                                      | Open Food Facts Wiki                                       | https://wiki.openfoodfacts.org/Nutri-Score                                            | 2026-11-30 |
| Guide to Creating a Front of Pack (FoP) Nutrition Label                             | UK Department of Health / UK Food Standards Agency (FSA)   | https://www.gov.uk/government/publications/front-of-pack-nutrition-labelling-guidance | 2026-11-30 |
| Recommended Dietary Allowances (2,000 kcal Adult Reference)                         | FSSAI (Labelling and Display) Regulations, 2020 / ICMR-NIN | https://www.fssai.gov.in/                                                             | 2026-11-30 |
| NOVA Food Classification System                                                     | Monteiro et al. / FAO                                      | https://www.fao.org/3/ca5644en/ca5644en.pdf                                           | 2026-11-30 |

---

## 2. Nutrient Normalization (Per 100 g / 100 ml)

1. All scoring runs on values normalized to **100 g** (solids and added fats) or **100 ml** (beverages).
2. If only per-serving values are available (with a positive `servingSizeG`), values are scaled by `100 / servingSizeG` and `derivedFromServing: true` is recorded.
3. Unit conversions:
   - `energyKj = energyKcal × 4.184` (and inverse `energyKcal = energyKj / 4.184`)
   - `sodiumMg = saltG × 400` (and inverse `saltG = sodiumMg / 400`, per EU/Nutri-Score `salt = sodium × 2.5`)
4. **Missing data:** Required core fields are `energy` (`energyKj` or `energyKcal`), `fatG`, `saturatedFatG`, `sugarsG`, `sodiumMg`/`saltG`, and `proteinG`. If any required field is absent, TrueLabel does **not** guess values: it sets `status: 'incomplete'`, lists every missing key in `missingFields`, and marks `dataQuality: 'partial'` (unless explicitly overridden). Because dietary fiber is optional on standard Indian nutrition panels unless a fiber claim is made, an omitted `fiberG` contributes `0` conservative positive points without failing `status`.

---

## 3. Nutri-Score (2017 Algorithm)

### 3.1 General Foods, Cheeses, and Added Fats (per 100 g)

**Negative Points ($N$, 0–10 per nutrient):**

| Points | Energy (kJ) | Sugars (g) | Sat. Fat (g) — General/Cheese | SFA / Total Fat (%) — Added Fats | Sodium (mg) |
| ------ | ----------- | ---------- | ----------------------------- | -------------------------------- | ----------- |
| 0      | ≤ 335       | ≤ 4.5      | ≤ 1                           | < 10%                            | ≤ 90        |
| 1      | > 335       | > 4.5      | > 1                           | ≥ 10% to < 16%                   | > 90        |
| 2      | > 670       | > 9        | > 2                           | ≥ 16% to < 22%                   | > 180       |
| 3      | > 1005      | > 13.5     | > 3                           | ≥ 22% to < 28%                   | > 270       |
| 4      | > 1340      | > 18       | > 4                           | ≥ 28% to < 34%                   | > 360       |
| 5      | > 1675      | > 22.5     | > 5                           | ≥ 34% to < 40%                   | > 450       |
| 6      | > 2010      | > 27       | > 6                           | ≥ 40% to < 46%                   | > 540       |
| 7      | > 2345      | > 31       | > 7                           | ≥ 46% to < 52%                   | > 630       |
| 8      | > 2680      | > 36       | > 8                           | ≥ 52% to < 58%                   | > 720       |
| 9      | > 3015      | > 40       | > 9                           | ≥ 58% to < 64%                   | > 810       |
| 10     | > 3350      | > 45       | > 10                          | ≥ 64%                            | > 900       |

**Positive Points ($P$, 0–5 per component):**

| Points | Fruit / Veg / Legumes / Nuts / Healthy Oils (%) | Fiber (g) | Protein (g) |
| ------ | ----------------------------------------------- | --------- | ----------- |
| 0      | ≤ 40                                            | ≤ 0.9     | ≤ 1.6       |
| 1      | > 40                                            | > 0.9     | > 1.6       |
| 2      | > 60                                            | > 1.9     | > 3.2       |
| 3      | —                                               | > 2.8     | > 4.8       |
| 4      | —                                               | > 3.7     | > 6.4       |
| 5      | > 80                                            | > 4.7     | > 8.0       |

**Final Score & Protein Exception:**

- If `N < 11` **or** `FVL points == 5` **or** `category === 'cheese'`: `Score = N − (FVL + Fiber + Protein)`.
- If `N >= 11` and `FVL points < 5` (for `general` and `added_fat`): Protein is **excluded**, so `Score = N − (FVL + Fiber)`.

**Grade Cutoffs (General Foods, Cheeses, Added Fats):**

- **A:** ≤ −1 · **B:** 0 to 2 · **C:** 3 to 10 · **D:** 11 to 18 · **E:** ≥ 19

---

### 3.2 Beverages (per 100 ml)

Beverages use the dedicated 2017 beverage grid for Energy, Sugars, and Fruit/Veg/Legumes/Nuts:

| Points | Energy (kJ / 100 ml) | Sugars (g / 100 ml) | FVL (%) Points |
| ------ | -------------------- | ------------------- | -------------- |
| 0      | ≤ 0                  | ≤ 0                 | ≤ 40% → 0      |
| 1      | > 0 to ≤ 30          | > 0 to ≤ 1.5        | > 40% → 2      |
| 2      | > 30 to ≤ 60         | > 1.5 to ≤ 3        | > 60% → 4      |
| 3      | > 60 to ≤ 90         | > 3 to ≤ 4.5        | > 80% → 10     |
| 4      | > 90 to ≤ 120        | > 4.5 to ≤ 6        |                |
| 5      | > 120 to ≤ 150       | > 6 to ≤ 7.5        |                |
| 6      | > 150 to ≤ 180       | > 7.5 to ≤ 9        |                |
| 7      | > 180 to ≤ 210       | > 9 to ≤ 10.5       |                |
| 8      | > 210 to ≤ 240       | > 10.5 to ≤ 12      |                |
| 9      | > 240 to ≤ 270       | > 12 to ≤ 13.5      |                |
| 10     | > 270                | > 13.5              |                |

Saturated fat, sodium, fiber, and protein use the standard tables. When `N >= 11` and `FVL < 10` (≤ 80%), protein points are excluded.

**Beverage Grade Cutoffs (2017 Spec):**

- **A:** Plain water only (`isPlainWater: true`)
- **B:** ≤ 1 · **C:** 2 to 5 · **D:** 6 to 9 · **E:** ≥ 10

_(Note: Under the 2017 Nutri-Score rules, dairy milk and milk-based drinks use the `general` solid-food rules.)_

---

## 4. Health Star Rating (1.0 to 5.0 Stars)

### Base Stars from Nutri-Score Points

| Grade | General / Cheese / Added Fat Points | Base Stars | Beverage Points | Beverage Base Stars |
| ----- | ----------------------------------- | ---------- | --------------- | ------------------- |
| A     | ≤ −6                                | 5.0        | Plain water     | 5.0                 |
| A     | −5 to −1                            | 4.5        | —               | —                   |
| B     | 0                                   | 4.0        | ≤ 0             | 4.0                 |
| B     | 1 to 2                              | 3.5        | 1               | 3.5                 |
| C     | 3 to 6                              | 3.0        | 2 to 3          | 3.0                 |
| C     | 7 to 10                             | 2.5        | 4 to 5          | 2.5                 |
| D     | 11 to 14                            | 2.0        | 6 to 7          | 2.0                 |
| D     | 15 to 18                            | 1.5        | 8 to 9          | 1.5                 |
| E     | ≥ 19                                | 1.0        | ≥ 10            | 1.0                 |

### Transparent Adjustments (`packages/scoring/src/config.ts`)

Every adjustment is shown as an explicit line item alongside `base` and `adjusted` stars (clamped to `[1.0, 5.0]`):

- **Ultra-processed (NOVA 4):** `−0.5` stars
- **High-concern additive(s) (`high_concern` in KB):** `−0.5` stars
- **Artificial sweetener(s) in a product with health/diet marketing claims:** `0.0` stars (informational note only)

---

## 5. Traffic-Light Indicators & Indian Daily Reference Intakes

Thresholds follow the UK DoH/FSA Front-of-Pack Guidance:

| Nutrient      | Solid Green (≤) | Solid Yellow      | Solid Red (>) | Beverage Green (≤) | Beverage Yellow    | Beverage Red (>) | Per-Portion Red (>100 g / >150 ml) |
| ------------- | --------------- | ----------------- | ------------- | ------------------ | ------------------ | ---------------- | ---------------------------------- |
| Fat           | 3.0 g           | > 3.0 to ≤ 17.5 g | 17.5 g        | 1.5 g              | > 1.5 to ≤ 8.75 g  | 8.75 g           | > 21.0 g                           |
| Saturated fat | 1.5 g           | > 1.5 to ≤ 5.0 g  | 5.0 g         | 0.75 g             | > 0.75 to ≤ 2.5 g  | 2.5 g            | > 6.0 g                            |
| Sugars        | 5.0 g           | > 5.0 to ≤ 22.5 g | 22.5 g        | 2.5 g              | > 2.5 to ≤ 11.25 g | 11.25 g          | > 27.0 g                           |
| Salt          | 0.3 g           | > 0.3 to ≤ 1.5 g  | 1.5 g         | 0.3 g              | > 0.3 to ≤ 0.75 g  | 0.75 g           | > 1.8 g                            |

**Indian Daily Reference Intakes (`pctDaily`):** Computed from `perServing` when `servingSizeG` is provided (otherwise per `100 g / 100 ml`) using **FSSAI (Labelling and Display) Regulations, 2020** 2,000 kcal adult reference values:

- Total Fat: **67 g**
- Saturated Fat: **22 g**
- Sugars: **50 g** _(FSSAI specifies 50 g for Added Sugar; applied as a conservative benchmark when displaying `% daily` for sugars)_
- Salt: **5 g** _(equivalent to 2,000 mg sodium)_

---

## 6. NOVA Classification (1 to 4)

- If `novaGroup` from Open Food Facts is present, TrueLabel preserves it (`source: 'openfoodfacts'`) while still scanning `ingredientsText` to surface specific ultra-processing triggers.
- Otherwise, TrueLabel estimates NOVA (`source: 'estimated'`) transparently:
  - **NOVA 4:** Presence of industrial/cosmetic markers (flavours/vanillin, emulsifiers like INS 322/471/433, synthetic/caramel colours, artificial sweeteners, maltodextrin, modified starches `14xx`, hydrolysed proteins, invert sugar/HFCS/glucose syrup/dextrose, hydrogenated/interesterified fats/vanaspati, flavour enhancers like MSG/621/627/631, gums/thickeners like carrageenan/xanthan/guar, or industrial preservatives/antioxidants like TBHQ/BHA/BHT/benzoates/sorbates/nitrites).
  - **NOVA 3:** Multi-ingredient or culinary-preserved foods (salt, sugar, jaggery, oil, butter, ghee, vinegar, citric acid) without NOVA 4 markers.
  - **NOVA 2:** Single extracted culinary ingredients (e.g., pure cooking oil, ghee, butter, sugar, jaggery, honey, salt).
  - **NOVA 1:** Unprocessed or minimally processed foods (e.g., 100% rolled oats, plain milk, plain curd, unsalted roasted peanuts).

---

## 7. Known Limitations

1. **2017 vs. 2023/2024 Nutri-Score Update:** TrueLabel v1 implements the widely benchmarked 2017 Santé publique France specification. Migration to the updated 2023/2024 Nutri-Score rules is tracked in [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md).
2. **Missing Fiber / FVL%:** Because Indian labels do not mandate fiber or fruit/veg % declarations, missing `fiberG` or `fruitVegNutPct` defaults to `0` positive points (conservative; never inflates scores).
3. **Traditional Indian Foods:** Scoring models calibrated on Western packaged foods may not fully capture traditional minimally processed Indian preparations; category refinements are planned post-MVP.
