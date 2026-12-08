-- TrueLabel initial Supabase Postgres schema and Row Level Security (RLS) policies.
-- Matches Section 6 of the master build specification with indexes for fast category alternatives lookup.

create extension if not exists pgcrypto;

-- 1. Products (world-readable, server-write-only)
create table if not exists public.products (
  barcode text primary key,
  name text,
  brand text,
  category text,
  scoring_category text not null default 'general'
    check (scoring_category in ('general', 'beverage', 'added_fat', 'cheese')),
  is_beverage boolean not null default false,
  quantity_text text,
  serving_size_g numeric,
  ingredients_text text,
  ingredients_parsed jsonb,
  nutrition_per_100g jsonb,
  fruit_veg_nut_pct numeric,
  nova_group int check (nova_group between 1 and 4),
  claims_on_pack text[] not null default '{}',
  allergens text[] not null default '{}',
  image_url text,
  stars numeric,
  grade text check (grade in ('A', 'B', 'C', 'D', 'E')),
  source text not null check (source in ('openfoodfacts', 'user_photo', 'verified')),
  data_quality text not null check (data_quality in ('verified', 'complete', 'partial', 'unverified')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_stars
  on public.products (category, stars desc nulls last)
  where category is not null;

-- 2. Profiles (user-owned; strict RLS)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  conditions text[] not null default '{}',
  allergies text[] not null default '{}',
  is_pregnant boolean not null default false,
  child_age_band text check (child_age_band in ('toddler', 'child', 'teen')),
  language text not null default 'en',
  local_only boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 3. Scan History (user-owned; strict RLS)
create table if not exists public.scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  barcode text references public.products(barcode) on delete set null,
  stars numeric,
  grade text check (grade in ('A', 'B', 'C', 'D', 'E')),
  scanned_at timestamptz not null default now()
);

create index if not exists idx_scan_history_user_time
  on public.scan_history (user_id, scanned_at desc);

-- 4. User-reported data corrections (server-managed via /api/v1/report)
create table if not exists public.corrections (
  id uuid primary key default gen_random_uuid(),
  barcode text not null,
  field text not null,
  suggested_value text not null,
  note text,
  status text not null default 'pending'
    check (status in ('pending', 'reviewed', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists idx_corrections_barcode_status
  on public.corrections (barcode, status, created_at desc);

-- Updated-at trigger for products and profiles
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Enable Row Level Security on every table
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.scan_history enable row level security;
alter table public.corrections enable row level security;

-- products: world-readable, server-write-only (service role bypasses RLS)
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products
  for select
  using (true);

-- profiles: owner-only read/write/delete
drop policy if exists "profiles_owner_select" on public.profiles;
create policy "profiles_owner_select"
  on public.profiles
  for select
  using (auth.uid() = user_id);

drop policy if exists "profiles_owner_insert" on public.profiles;
create policy "profiles_owner_insert"
  on public.profiles
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "profiles_owner_update" on public.profiles;
create policy "profiles_owner_update"
  on public.profiles
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "profiles_owner_delete" on public.profiles;
create policy "profiles_owner_delete"
  on public.profiles
  for delete
  using (auth.uid() = user_id);

-- scan_history: owner-only read/write/delete
drop policy if exists "scan_history_owner_select" on public.scan_history;
create policy "scan_history_owner_select"
  on public.scan_history
  for select
  using (auth.uid() = user_id);

drop policy if exists "scan_history_owner_insert" on public.scan_history;
create policy "scan_history_owner_insert"
  on public.scan_history
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "scan_history_owner_delete" on public.scan_history;
create policy "scan_history_owner_delete"
  on public.scan_history
  for delete
  using (auth.uid() = user_id);

-- corrections: no public/anon policies (only service_role API reads/writes corrections)
