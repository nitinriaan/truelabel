# TrueLabel Localization & Native-Speaker Review Guide

TrueLabel ships **English (`en`)** and **Hindi (`hi`)** at MVP, with `@truelabel/i18n` structured to add Telugu (`te`), Tamil (`ta`), Bengali (`bn`), Marathi (`mr`), Kannada (`kn`), Gujarati (`gu`), or RTL languages cleanly.

---

## Adding a New Language

1. **Create the locale file:**
   Copy `packages/i18n/src/locales/en/common.json` to `packages/i18n/src/locales/<lang>/common.json`.
2. **Register metadata & locale exports:**
   In [`packages/i18n/src/index.ts`](../packages/i18n/src/index.ts):
   - Add `<lang>` to `SUPPORTED_LOCALES` (and remove from `PLANNED_LOCALES` if listed).
   - Add its `{ code, label, nativeLabel, dir }` entry to `LOCALE_METADATA` (`dir: 'ltr'` or `'rtl'`).
   - Import the JSON file and register it under `resources`.
   - Update `normalizeSupportedLocale` so regional browser tags (e.g. `te-IN`) map to `<lang>`.
3. **Add KB translations (`data/additives.json` & `data/ingredients.json`):**
   - For additives: populate `translations.<lang>.{ name, purpose }`.
   - For ingredients: populate `translations.<lang>.{ canonical_name, summary }`.
4. **Verify key parity & UI layout:**
   - Extend [`packages/i18n/src/__tests__/i18n.test.ts`](../packages/i18n/src/__tests__/i18n.test.ts) to compare the new locale against `en`.
   - Test every route at `375px` mobile width to verify translated strings wrap without horizontal overflow (`scrollWidth <= innerWidth`).

---

## Hindi (`hi`) Native-Speaker Review Checklist

- [x] **100% UI key parity & interpolation placeholders:** Verified automatically by `@truelabel/i18n` tests (all leaf keys and `{{...}}` variables match `en/common.json`).
- [x] **Natural Indian grocery vocabulary:** Uses everyday Indian label terms (`मैदा`, `साबुत गेहूं`, `नमक`, `शक्कर`, `संतृप्त वसा`, `पाम ऑयल`, `खाद्य योजक`) rather than awkward literal translations.
- [x] **Medical disclaimer & regulatory tone:** Informational disclaimers (`"यह जानकारी केवल जागरूकता के लिए है — चिकित्सीय सलाह नहीं"`) and Pregnancy/Kidney clinician advice are preserved cleanly in Hindi.
- [x] **Numbers & units readability:** Numeric scores (`4.5 / 5`, `26.0 g`, `2000 mg`), grade letters (`A`–`E`), and `dir="ltr"` metric readouts remain scannable inside Devanagari prose.
- [x] **375px responsive layout check:** Verified via Playwright E2E test switching `EN -> हिं` at `375×844` mobile viewport without horizontal overflow.
- [x] **100% KB Devanagari Hindi coverage:** All **115/115 additives** (`name` & `purpose`) and **154/154 ingredients** (`canonical_name` & `summary`) carry Hindi Devanagari translations, verified automatically by `packages/ingredients/src/__tests__/kb.test.ts`.
- [ ] **Post-MVP human editorial proofread (`TODO: native-speaker editorial review`):** Have a native Hindi-speaking nutritionist review all automated + curated translations for regional nuance prior to wide consumer marketing.
