create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  company_name text not null,
  gstin varchar(15) not null unique,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  vendor_name text not null,
  vendor_gstin varchar(15),
  invoice_number text not null,
  amount numeric(12, 2) not null default 0,
  extracted_payload jsonb,
  reconciliation_status text not null default 'uploaded',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.gst_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vendor_name text not null,
  vendor_gstin varchar(15),
  invoice_number text not null,
  invoice_date date,
  amount numeric(12, 2) not null,
  taxable_value numeric(12, 2),
  igst numeric(12, 2),
  cgst numeric(12, 2),
  sgst numeric(12, 2),
  cess numeric(12, 2),
  filing_period text,
  document_type text default 'Invoice',
  reverse_charge text default 'N',
  itc_availability text,
  reason text,
  source_sheet text,
  import_file_name text,
  imported_at timestamptz default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

alter table public.gst_records add column if not exists invoice_date date;
alter table public.gst_records add column if not exists taxable_value numeric(12, 2);
alter table public.gst_records add column if not exists igst numeric(12, 2);
alter table public.gst_records add column if not exists cgst numeric(12, 2);
alter table public.gst_records add column if not exists sgst numeric(12, 2);
alter table public.gst_records add column if not exists cess numeric(12, 2);
alter table public.gst_records add column if not exists document_type text default 'Invoice';
alter table public.gst_records add column if not exists reverse_charge text default 'N';
alter table public.gst_records add column if not exists itc_availability text;
alter table public.gst_records add column if not exists reason text;
alter table public.gst_records add column if not exists source_sheet text;
alter table public.gst_records add column if not exists import_file_name text;
alter table public.gst_records add column if not exists imported_at timestamptz default timezone('utc', now());

create table if not exists public.reconciliations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  gst_record_id uuid references public.gst_records(id) on delete set null,
  status text not null,
  matched_fields text[] not null default '{}',
  mismatched_fields text[] not null default '{}',
  summary text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  razorpay_subscription_id text unique,
  plan text not null default 'starter',
  amount integer not null default 0,
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists invoices_user_id_idx on public.invoices(user_id);
create index if not exists gst_records_user_id_idx on public.gst_records(user_id);
create index if not exists gst_records_user_period_idx on public.gst_records(user_id, filing_period);
create index if not exists reconciliations_user_id_idx on public.reconciliations(user_id);
create index if not exists reconciliations_invoice_id_idx on public.reconciliations(invoice_id);
create index if not exists subscriptions_user_id_idx on public.subscriptions(user_id);

alter table public.profiles enable row level security;
alter table public.invoices enable row level security;
alter table public.gst_records enable row level security;
alter table public.reconciliations enable row level security;
alter table public.subscriptions enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "invoices_select_own" on public.invoices;
create policy "invoices_select_own" on public.invoices
  for select using (auth.uid() = user_id);

drop policy if exists "invoices_insert_own" on public.invoices;
create policy "invoices_insert_own" on public.invoices
  for insert with check (auth.uid() = user_id);

drop policy if exists "invoices_update_own" on public.invoices;
create policy "invoices_update_own" on public.invoices
  for update using (auth.uid() = user_id);

drop policy if exists "invoices_delete_own" on public.invoices;
create policy "invoices_delete_own" on public.invoices
  for delete using (auth.uid() = user_id);

drop policy if exists "gst_records_select_own" on public.gst_records;
create policy "gst_records_select_own" on public.gst_records
  for select using (auth.uid() = user_id);

drop policy if exists "gst_records_insert_own" on public.gst_records;
create policy "gst_records_insert_own" on public.gst_records
  for insert with check (auth.uid() = user_id);

drop policy if exists "gst_records_update_own" on public.gst_records;
create policy "gst_records_update_own" on public.gst_records
  for update using (auth.uid() = user_id);

drop policy if exists "gst_records_delete_own" on public.gst_records;
create policy "gst_records_delete_own" on public.gst_records
  for delete using (auth.uid() = user_id);

drop policy if exists "reconciliations_select_own" on public.reconciliations;
create policy "reconciliations_select_own" on public.reconciliations
  for select using (auth.uid() = user_id);

drop policy if exists "reconciliations_insert_own" on public.reconciliations;
create policy "reconciliations_insert_own" on public.reconciliations
  for insert with check (auth.uid() = user_id);

drop policy if exists "reconciliations_update_own" on public.reconciliations;
create policy "reconciliations_update_own" on public.reconciliations
  for update using (auth.uid() = user_id);

drop policy if exists "reconciliations_delete_own" on public.reconciliations;
create policy "reconciliations_delete_own" on public.reconciliations
  for delete using (auth.uid() = user_id);

drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions
  for select using (auth.uid() = user_id);

drop policy if exists "subscriptions_insert_own" on public.subscriptions;
create policy "subscriptions_insert_own" on public.subscriptions
  for insert with check (auth.uid() = user_id);

drop policy if exists "subscriptions_update_own" on public.subscriptions;
create policy "subscriptions_update_own" on public.subscriptions
  for update using (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

drop policy if exists "invoice_bucket_select_own" on storage.objects;
create policy "invoice_bucket_select_own" on storage.objects
  for select using (
    bucket_id = 'invoices' and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "invoice_bucket_insert_own" on storage.objects;
create policy "invoice_bucket_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'invoices' and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "invoice_bucket_delete_own" on storage.objects;
create policy "invoice_bucket_delete_own" on storage.objects
  for delete using (
    bucket_id = 'invoices' and auth.uid()::text = (storage.foldername(name))[1]
  );
