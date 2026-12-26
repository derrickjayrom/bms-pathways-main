-- ==============================================================================
-- Beyond Medical School (BMS) - Supabase Database Schema
-- Run this script in the Supabase SQL Editor (supabase.com/dashboard/project/_/sql)
-- ==============================================================================

-- 1. Student / Mentor / Partner Applications
create table if not exists public.join_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  role_type text not null, -- 'Student', 'Mentor / Speaker', 'Partner'
  full_name text not null,
  email text not null,
  organization text not null,
  level_or_expertise text not null,
  location text not null,
  primary_interest text not null,
  achieve_goals text not null,
  agreed_to_contact boolean default true
);

-- Ensure backwards compatibility if referenced as goals or achieve_goals
alter table public.join_submissions add column if not exists achieve_goals text;

-- 2. Contact Inquiries
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  full_name text not null,
  email text not null,
  inquiry_type text not null,
  message text not null
);

-- 3. Event Interest Registrations
create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  event_title text not null,
  event_type text not null,
  event_date text,
  full_name text not null,
  email text not null
);

-- 4. Newsletter Subscribers
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  email text unique not null
);

-- 5. User Feedback
create table if not exists public.site_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  rating smallint not null,
  feedback text not null,
  full_name text not null,
  email text not null
);

-- ==============================================================================
-- Row-Level Security (RLS)
-- ==============================================================================
alter table public.join_submissions enable row level security;
alter table public.contact_messages enable row level security;
alter table public.event_registrations enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.site_feedback enable row level security;

-- Allow public anonymous/authenticated visitors to submit entries
create policy "Allow public inserts on join_submissions"
  on public.join_submissions for insert
  to anon, authenticated
  with check (true);

create policy "Allow public inserts on contact_messages"
  on public.contact_messages for insert
  to anon, authenticated
  with check (true);

create policy "Allow public inserts on event_registrations"
  on public.event_registrations for insert
  to anon, authenticated
  with check (true);

create policy "Allow public inserts on newsletter_subscribers"
  on public.newsletter_subscribers for insert
  to anon, authenticated
  with check (true);

create policy "Allow public inserts on site_feedback"
  on public.site_feedback for insert
  to anon, authenticated
  with check (true);

-- 6. Pathway Subscriptions, Settings & Hardened RLS
-- See supabase/migrations/20261226000000_paystack_and_rls_hardening.sql for the
-- authoritative automated Paystack schema, private admin passcode helper,
-- locked-down RLS policies, and SECURITY DEFINER RPC functions.
-- Run that migration file in Supabase SQL Editor after this base schema.

create table if not exists public.pathway_subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  reference_code text unique not null,           -- e.g. "BMS-7K4M9P"
  paystack_reference text unique,
  payment_provider text not null default 'manual', -- 'paystack' | 'manual'
  currency text not null default 'GHS',
  amount_minor integer,                          -- amount in pesewas (e.g. 35000 = GHS 350)
  payment_channel text,                          -- 'mobile_money', 'card', 'bank_transfer'
  paid_at timestamptz,
  full_name text not null,
  email text not null,
  phone_whatsapp text not null default '',
  pathway_id text default 'us-residency' not null,
  status text default 'pending' not null check (status in ('pending', 'approved', 'rejected')),
  amount_paid text default '',
  approved_at timestamptz,
  notes text,
  bound_device_id text,
  last_device_name text,
  last_accessed_at timestamptz,
  device_reset_count integer default 0
);

create table if not exists public.bms_settings (
  key text primary key,
  value text not null,
  description text,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

alter table public.pathway_subscriptions enable row level security;
alter table public.bms_settings enable row level security;

-- NOTE: Do NOT add anon/authenticated SELECT/INSERT/UPDATE/DELETE policies on
-- pathway_subscriptions or admin_passcode. Apply
-- supabase/migrations/20261226000000_paystack_and_rls_hardening.sql instead.

-- 8. Storage bucket & RLS policies for PDF Guide uploads and downloads
insert into storage.buckets (id, name, public)
values ('pathway-guides', 'pathway-guides', true)
on conflict (id) do update set public = true;

drop policy if exists "Allow public downloads on pathway-guides" on storage.objects;
drop policy if exists "Allow uploads to pathway-guides" on storage.objects;
drop policy if exists "Allow updates on pathway-guides" on storage.objects;
drop policy if exists "Allow deletes on pathway-guides" on storage.objects;

create policy "Allow public downloads on pathway-guides"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'pathway-guides');

create policy "Allow uploads to pathway-guides"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'pathway-guides');

create policy "Allow updates on pathway-guides"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'pathway-guides')
  with check (bucket_id = 'pathway-guides');

create policy "Allow deletes on pathway-guides"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'pathway-guides');

