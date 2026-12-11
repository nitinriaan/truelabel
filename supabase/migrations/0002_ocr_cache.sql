-- Phase 7: OCR image-hash cache and monthly budget cost tracking tables (server-only access via service role).

create table if not exists public.ocr_cache (
  image_hash text primary key,
  barcode text,
  provider text not null check (provider in ('gemini', 'openai', 'tesseract_fallback', 'cache')),
  extraction jsonb not null,
  estimated_cost_usd numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_ocr_cache_barcode
  on public.ocr_cache (barcode)
  where barcode is not null;

create table if not exists public.ocr_usage_logs (
  id uuid primary key default gen_random_uuid(),
  month_key text not null,
  ip_hash text,
  provider text not null,
  estimated_cost_usd numeric not null default 0,
  cached boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_ocr_usage_month
  on public.ocr_usage_logs (month_key, created_at desc);

alter table public.ocr_cache enable row level security;
alter table public.ocr_usage_logs enable row level security;
