# TrueLabel Terms of Use & Brand Dispute Policy

_Last reviewed: 2026-12-12_

## 1. Informational & Educational Use Only

TrueLabel provides deterministic nutritional summaries, ingredient annotations, claim-rule checks, and profile-based highlights for general consumer education. **TrueLabel is not a medical device and does not provide medical advice, diagnosis, treatment, or clinical nutrition therapy.** Always verify ingredients, nutrition panels, and allergen statements printed on the physical food package before eating.

## 2. Deterministic Scoring & Independence

- Product scores (Nutri-Score, Health Stars, UK-style traffic lights, NOVA groups) are computed solely by deterministic TypeScript rules documented in [`docs/METHODOLOGY.md`](./METHODOLOGY.md).
- No AI model assigns scores.
- Brands **cannot pay** to alter ratings, suppress claim flags, or influence alternative recommendations.

## 3. Crowdsourced Data & Brand Corrections Policy

- Crowdsourced product data from Open Food Facts and community OCR submissions may contain errors or batch variations; TrueLabel surfaces data-quality badges (`verified`, `complete`, `partial`, `unverified`) on every product screen.
- **Disputes & corrections:** Consumers and food manufacturers can submit correction reports (`POST /api/v1/report`). All correction requests are evaluated **strictly on verifiable physical package photography / label evidence**—never on payment or commercial requests.

## 4. Third-Party Licenses & Attribution

- Barcode catalog metadata relies in part on **Open Food Facts** under the **Open Database License (ODbL)**. See [`docs/DATA_SOURCES.md`](./DATA_SOURCES.md) for license boundaries and primary regulatory citations (FSSAI, Santé publique France, UK FSA, EFSA, WHO/JECFA, ICMR-NIN).

## 5. Acceptable Use

Automated scraping or abuse of rate-limited endpoints (`/api/v1/ocr`, `/api/v1/report`) is prohibited. Per-IP daily caps and monthly cost ceilings are enforced automatically.
