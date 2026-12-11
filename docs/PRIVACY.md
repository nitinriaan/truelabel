# TrueLabel Privacy Policy (Plain Language)

_Last reviewed: 2026-12-12_

TrueLabel is built to let anyone inspect packaged food labels with minimal data collection and full user control.

## 1. What Data We Store

- **Guest / Local-Only Mode (Default):**
  - Your health profile (selected conditions, child age group, food allergies) and cached scan history are stored **only in your browser's `localStorage`** and service worker cache (`truelabel:user-profile:v1`, `truelabel:scanned-products:v1`, `truelabel:locale:v1`). Nothing is uploaded to our backend servers unless you sign in and opt in.
- **Optional Cloud Account Mode (Supabase Auth):**
  - If you sign in with an email magic link or Google OAuth, we store your Supabase user ID, email address, optional profile preferences (unless **Local-only health privacy** is enabled), and synced barcode scan history.
  - Row Level Security (`auth.uid() = user_id`) enforces that only you can read, update, or delete your `profiles` and `scan_history` rows.
  - Enabling **Keep health conditions strictly local-only** clears remote `conditions`, `allergies`, `is_pregnant`, and `child_age_band` from `public.profiles`.
- **Label Photo OCR Fallback (`/api/v1/ocr`):**
  - Images are resized/compressed on your device and hashed (SHA-256) to deduplicate repeat lookups. Only extracted structured nutrition/ingredient fields and cost metadata are cached (`public.ocr_cache`); raw photos are not permanently archived by TrueLabel.

## 2. What We Never Do

- We **never sell, rent, or share** your health profile or scan history with food brands, advertisers, or data brokers.
- We **never place ads or third-party ad-tracking pixels** inside the app.
- We **never include health conditions, allergies, or pregnancy flags in server logs or error telemetry** (`sanitizeTelemetryPayload` scrubs sensitive keys before any client report is sent when `VITE_SENTRY_DSN` is enabled).

## 3. Your Rights: Export & Deletion

- **One-click JSON export:** On `/profile`, click **Export my data (JSON)** (or call `GET /api/v1/account/export` when signed in) to download a portable JSON archive of your profile and scan history.
- **Full deletion:** Click **Delete account & data** (or **Delete all local data** in Guest mode) to wipe your `scan_history` rows, `profiles` row, Supabase Auth account (`auth.admin.deleteUser`), and local browser storage immediately.

## 4. Indian Data Protection Compliance Notice

- **TODO: legal review:** Verify formal consent notice copy, Data Fiduciary contact details, grievance officer designation, and age-gating / parental-consent workflows under India's **Digital Personal Data Protection (DPDP) Act, 2023** and notified Rules before public commercial launch.
