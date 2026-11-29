# Data Sources & Attribution

TrueLabel never invents nutrition facts, thresholds, or health claims. Every number, rule, and ingredient annotation must trace to an authoritative source.

---

## 1. Product Catalog & Nutrition Data

- **Open Food Facts (OFF)**
  - **URL:** https://world.openfoodfacts.org/
  - **License:** Open Database License (ODbL)
  - **Obligations:**
    - Display visible attribution in-app (About / Data Sources screen and footer where applicable).
    - Send a descriptive `User-Agent` header on all API requests and respect rate limits.
    - Track `source` (`openfoodfacts` | `user_photo` | `verified`) and `data_quality` (`verified` | `complete` | `partial` | `unverified`) per record.
    - Document ODbL share-alike implications for any derived database prior to public release.

---

## 2. Scoring & Nutrition Thresholds (to be verified & cited in `docs/METHODOLOGY.md` in Phase 1)

- **Nutri-Score:** Santé publique France official calculation rules (general foods, beverages, added fats/oils, cheese exception).
- **Traffic Lights:** UK Food Standards Agency / UK Department of Health _Guide to creating a front of pack (FoP) nutrition label for pre-packed products_.
- **NOVA Classification:** Monteiro et al. / FAO NOVA food classification system (markers of ultra-processing).
- **Indian Daily Reference Intakes:** ICMR–National Institute of Nutrition (ICMR-NIN) dietary guidelines / RDA reports.

---

## 3. Additives, Ingredients & Claims Knowledge Base (Phases 2–3)

- **FSSAI (Food Safety and Standards Authority of India):** Food Products Standards and Food Additives Regulations; Labelling and Display Regulations; Advertising and Claims Regulations.
- **EFSA (European Food Safety Authority):** Scientific opinions and re-evaluations of food additives.
- **WHO / FAO JECFA:** Joint FAO/WHO Expert Committee on Food Additives evaluations and Acceptable Daily Intakes (ADIs).
- **IARC (International Agency for Research on Cancer):** Monograph classifications where relevant.
