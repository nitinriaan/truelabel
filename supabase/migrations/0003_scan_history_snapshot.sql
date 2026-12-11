-- TrueLabel migration 0003: enrich scan_history for synced barcode & OCR scans
-- Drops rigid barcode FK so local/non-community barcode scans can sync cleanly alongside product snapshots.

alter table public.scan_history
  drop constraint if exists scan_history_barcode_fkey;

alter table public.scan_history
  add column if not exists product_name text,
  add column if not exists brand text;
