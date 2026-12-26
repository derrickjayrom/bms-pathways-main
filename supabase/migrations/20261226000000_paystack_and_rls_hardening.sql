-- ==============================================================================
-- Beyond Medical School (BMS) - Automated Paystack Checkout & RLS Hardening
-- Safe to run on an existing project (idempotent).
-- Run in Supabase SQL Editor or via: supabase db push
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Ensure core tables & Paystack payment columns exist
-- ------------------------------------------------------------------------------
create table if not exists public.pathway_subscriptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()) not null,
  reference_code text unique not null,
  full_name text not null,
  email text not null,
  phone_whatsapp text not null default '',
  pathway_id text default 'us-residency' not null,
  status text default 'pending' not null,
  amount_paid text default '',
  approved_at timestamptz,
  notes text,
  bound_device_id text,
  last_device_name text,
  last_accessed_at timestamptz,
  device_reset_count integer default 0
);

alter table public.pathway_subscriptions
  add column if not exists bound_device_id text,
  add column if not exists last_device_name text,
  add column if not exists last_accessed_at timestamptz,
  add column if not exists device_reset_count integer default 0,
  add column if not exists paystack_reference text,
  add column if not exists payment_provider text not null default 'manual',
  add column if not exists currency text not null default 'GHS',
  add column if not exists amount_minor integer,
  add column if not exists payment_channel text,
  add column if not exists paid_at timestamptz;

create unique index if not exists idx_pathway_subs_paystack_ref
  on public.pathway_subscriptions (paystack_reference)
  where paystack_reference is not null;

create index if not exists idx_pathway_subs_email
  on public.pathway_subscriptions (lower(email));

create index if not exists idx_pathway_subs_status
  on public.pathway_subscriptions (status);

create index if not exists idx_pathway_subs_ref
  on public.pathway_subscriptions (reference_code);

create index if not exists idx_pathway_subs_device
  on public.pathway_subscriptions (bound_device_id)
  where bound_device_id is not null;

-- Add status constraint safely
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'pathway_subscriptions_status_check'
      and conrelid = 'public.pathway_subscriptions'::regclass
  ) then
    alter table public.pathway_subscriptions
      add constraint pathway_subscriptions_status_check
      check (status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

create table if not exists public.bms_settings (
  key text primary key,
  value text not null,
  description text,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

-- Seed numeric GHS prices for Paystack without overwriting existing custom values
insert into public.bms_settings (key, value, description)
values
  ('whatsapp_number', '+233240241399', 'Admin WhatsApp support number with country code'),
  ('whatsapp_default_message', 'Hello BMS! I need help with my pathway subscription. My reference code is: {code} and email: {email}.', 'Support message template for WhatsApp help links'),
  ('subscription_price', 'GHS 350', 'Display price for single pathway access'),
  ('all_access_price', 'GHS 550', 'Display price for All-Access Pass (all pathways)'),
  ('single_price_ghs', '350', 'Authoritative Paystack charge amount in GHS for single pathway access'),
  ('all_access_price_ghs', '550', 'Authoritative Paystack charge amount in GHS for All-Access Pass'),
  ('enable_device_binding', 'false', 'When true, lock each subscription to a single device'),
  ('admin_passcode', 'bms-admin-2025', 'Passcode to access the /admin/subscriptions dashboard')
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------
-- 2. Private schema helper for admin passcode verification
-- ------------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_valid_admin_passcode(p_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actual text;
begin
  if p_passcode is null or btrim(p_passcode) = '' then
    return false;
  end if;

  select value into v_actual
  from public.bms_settings
  where key = 'admin_passcode';

  if v_actual is null or btrim(v_actual) = '' then
    return false;
  end if;

  return btrim(p_passcode) = btrim(v_actual);
end;
$$;

revoke all on function private.is_valid_admin_passcode(text) from public, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. Lock down Row-Level Security (RLS) on pathway_subscriptions & bms_settings
-- ------------------------------------------------------------------------------
alter table public.pathway_subscriptions enable row level security;
alter table public.bms_settings enable row level security;

-- Drop legacy wide-open policies on pathway_subscriptions
drop policy if exists "Allow public insert on pathway_subscriptions" on public.pathway_subscriptions;
drop policy if exists "Allow public read on pathway_subscriptions" on public.pathway_subscriptions;
drop policy if exists "Allow update on pathway_subscriptions" on public.pathway_subscriptions;
drop policy if exists "Allow delete on pathway_subscriptions" on public.pathway_subscriptions;

-- No direct anon/authenticated access to pathway_subscriptions.
-- All reads/writes happen through Edge Functions (service_role) or scoped RPCs below.
revoke all on table public.pathway_subscriptions from anon, authenticated;

-- Drop legacy wide-open policies on bms_settings
drop policy if exists "Allow public read on bms_settings" on public.bms_settings;
drop policy if exists "Allow update on bms_settings" on public.bms_settings;
drop policy if exists "Allow insert on bms_settings" on public.bms_settings;
drop policy if exists "Allow delete on bms_settings" on public.bms_settings;
drop policy if exists "Allow public read on non-secret bms_settings" on public.bms_settings;

-- Public can ONLY read non-secret site settings (never admin_passcode)
revoke insert, update, delete on table public.bms_settings from anon, authenticated;
grant select on table public.bms_settings to anon, authenticated;

create policy "Allow public read on non-secret bms_settings"
  on public.bms_settings for select
  to anon, authenticated
  using (key <> 'admin_passcode');

-- If bms_resources table exists, allow public read only (writes go via admin RPC)
do $$
begin
  if to_regclass('public.bms_resources') is not null then
    execute 'alter table public.bms_resources enable row level security';
    execute 'drop policy if exists "Allow public read on bms_resources" on public.bms_resources';
    execute 'drop policy if exists "Allow public insert on bms_resources" on public.bms_resources';
    execute 'drop policy if exists "Allow public update on bms_resources" on public.bms_resources';
    execute 'drop policy if exists "Allow public delete on bms_resources" on public.bms_resources';
    execute 'revoke insert, update, delete on table public.bms_resources from anon, authenticated';
    execute 'grant select on table public.bms_resources to anon, authenticated';
    execute 'create policy "Allow public read on bms_resources" on public.bms_resources for select to anon, authenticated using (true)';
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 4. Public read/bind verification RPC (cannot mutate payment status)
-- ------------------------------------------------------------------------------
create or replace function public.bms_verify_subscription(
  p_query text,
  p_device_id text default null,
  p_device_name text default null,
  p_target_pathway_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_clean text;
  v_target text;
  v_is_email boolean;
  v_sub public.pathway_subscriptions%rowtype;
  v_binding_enabled boolean := false;
  v_binding_setting text;
begin
  v_clean := lower(btrim(coalesce(p_query, '')));
  v_target := lower(btrim(coalesce(p_target_pathway_id, '')));

  if v_clean = '' then
    return jsonb_build_object(
      'found', false,
      'status', 'not_found',
      'error_message', 'Please enter your email or reference code.'
    );
  end if;

  v_is_email := position('@' in v_clean) > 0;

  -- Prefer an approved subscription matching the requested pathway, then any approved, then latest
  select s.*
  into v_sub
  from public.pathway_subscriptions s
  where (
    (v_is_email and lower(s.email) = v_clean)
    or (not v_is_email and (
      upper(s.reference_code) = upper(v_clean)
      or s.paystack_reference = btrim(p_query)
    ))
  )
  order by
    case when s.status = 'approved' then 0 else 1 end,
    case
      when v_target = '' then 0
      when lower(s.pathway_id) in ('all-pathways', 'all', 'all_access', 'all-access') then 0
      when lower(s.pathway_id) = v_target then 0
      when lower(s.pathway_id) in ('uk-plab', 'uk-residency') and v_target in ('uk-plab', 'uk-residency') then 0
      when lower(s.pathway_id) in ('us-residency', 'usmle') and v_target in ('us-residency', 'usmle') then 0
      when lower(s.pathway_id) in ('australia-residency', 'amc', 'australia', 'amc-pathway', 'australia-pathway', 'australian-medical')
        and v_target in ('australia-residency', 'amc', 'australia', 'amc-pathway', 'australia-pathway', 'australian-medical') then 0
      when lower(s.pathway_id) in ('canada-residency', 'carms', 'canada', 'mccqe', 'canada-pathway', 'canadian-medical')
        and v_target in ('canada-residency', 'carms', 'canada', 'mccqe', 'canada-pathway', 'canadian-medical') then 0
      when lower(s.pathway_id) in ('uk-postgraduate', 'postgraduate', 'international-postgraduate', 'uk-pg', 'other-international')
        and v_target in ('uk-postgraduate', 'postgraduate', 'international-postgraduate', 'uk-pg', 'other-international') then 0
      else 1
    end,
    s.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object(
      'found', false,
      'status', 'not_found',
      'error_message', 'No subscription record found for this email or reference code.'
    );
  end if;

  if v_sub.status <> 'approved' then
    return jsonb_build_object(
      'found', true,
      'status', v_sub.status,
      'subscription', jsonb_build_object(
        'id', v_sub.id,
        'created_at', v_sub.created_at,
        'reference_code', v_sub.reference_code,
        'full_name', v_sub.full_name,
        'email', v_sub.email,
        'phone_whatsapp', v_sub.phone_whatsapp,
        'pathway_id', v_sub.pathway_id,
        'status', v_sub.status,
        'amount_paid', v_sub.amount_paid,
        'currency', v_sub.currency,
        'payment_provider', v_sub.payment_provider,
        'paystack_reference', v_sub.paystack_reference,
        'payment_channel', v_sub.payment_channel,
        'paid_at', v_sub.paid_at,
        'approved_at', v_sub.approved_at
      )
    );
  end if;

  -- Pathway match check
  if v_target <> '' and not (
    lower(v_sub.pathway_id) in ('all-pathways', 'all', 'all_access', 'all-access')
    or lower(v_sub.pathway_id) = v_target
    or (lower(v_sub.pathway_id) in ('uk-plab', 'uk-residency') and v_target in ('uk-plab', 'uk-residency'))
    or (lower(v_sub.pathway_id) in ('us-residency', 'usmle') and v_target in ('us-residency', 'usmle'))
    or (lower(v_sub.pathway_id) in ('australia-residency', 'amc', 'australia', 'amc-pathway', 'australia-pathway', 'australian-medical')
      and v_target in ('australia-residency', 'amc', 'australia', 'amc-pathway', 'australia-pathway', 'australian-medical'))
    or (lower(v_sub.pathway_id) in ('canada-residency', 'carms', 'canada', 'mccqe', 'canada-pathway', 'canadian-medical')
      and v_target in ('canada-residency', 'carms', 'canada', 'mccqe', 'canada-pathway', 'canadian-medical'))
    or (lower(v_sub.pathway_id) in ('uk-postgraduate', 'postgraduate', 'international-postgraduate', 'uk-pg', 'other-international')
      and v_target in ('uk-postgraduate', 'postgraduate', 'international-postgraduate', 'uk-pg', 'other-international'))
  ) then
    return jsonb_build_object(
      'found', true,
      'status', 'pathway_mismatch',
      'subscription', jsonb_build_object(
        'id', v_sub.id,
        'created_at', v_sub.created_at,
        'reference_code', v_sub.reference_code,
        'full_name', v_sub.full_name,
        'email', v_sub.email,
        'pathway_id', v_sub.pathway_id,
        'status', v_sub.status,
        'amount_paid', v_sub.amount_paid,
        'currency', v_sub.currency,
        'payment_provider', v_sub.payment_provider,
        'paid_at', v_sub.paid_at,
        'approved_at', v_sub.approved_at
      )
    );
  end if;

  -- Optional single-device binding check (never changes payment status)
  select value into v_binding_setting
  from public.bms_settings
  where key = 'enable_device_binding';

  v_binding_enabled := lower(coalesce(v_binding_setting, 'false')) = 'true';

  if v_binding_enabled then
    if v_sub.bound_device_id is not null and p_device_id is not null and v_sub.bound_device_id <> p_device_id then
      return jsonb_build_object(
        'found', true,
        'status', 'device_mismatch',
        'bound_device_name', coalesce(v_sub.last_device_name, 'another device'),
        'error_message', 'This subscription is already registered to ' || coalesce(v_sub.last_device_name, 'another device') || '. If you switched devices, please contact BMS support on WhatsApp.'
      );
    end if;

    if v_sub.bound_device_id is null and p_device_id is not null and btrim(p_device_id) <> '' then
      update public.pathway_subscriptions
      set
        bound_device_id = p_device_id,
        last_device_name = coalesce(nullif(btrim(p_device_name), ''), last_device_name),
        last_accessed_at = now()
      where id = v_sub.id
      returning * into v_sub;
    else
      update public.pathway_subscriptions
      set
        last_device_name = coalesce(nullif(btrim(p_device_name), ''), last_device_name),
        last_accessed_at = now()
      where id = v_sub.id
      returning * into v_sub;
    end if;
  else
    update public.pathway_subscriptions
    set
      last_device_name = coalesce(nullif(btrim(p_device_name), ''), last_device_name),
      last_accessed_at = now()
    where id = v_sub.id
    returning * into v_sub;
  end if;

  return jsonb_build_object(
    'found', true,
    'status', 'approved',
    'subscription', jsonb_build_object(
      'id', v_sub.id,
      'created_at', v_sub.created_at,
      'reference_code', v_sub.reference_code,
      'full_name', v_sub.full_name,
      'email', v_sub.email,
      'phone_whatsapp', v_sub.phone_whatsapp,
      'pathway_id', v_sub.pathway_id,
      'status', v_sub.status,
      'amount_paid', v_sub.amount_paid,
      'amount_minor', v_sub.amount_minor,
      'currency', v_sub.currency,
      'payment_provider', v_sub.payment_provider,
      'paystack_reference', v_sub.paystack_reference,
      'payment_channel', v_sub.payment_channel,
      'paid_at', v_sub.paid_at,
      'approved_at', v_sub.approved_at,
      'bound_device_id', v_sub.bound_device_id,
      'last_device_name', v_sub.last_device_name,
      'last_accessed_at', v_sub.last_accessed_at
    )
  );
end;
$$;

revoke execute on function public.bms_verify_subscription(text, text, text, text) from public;
grant execute on function public.bms_verify_subscription(text, text, text, text) to anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Admin RPC Functions (all strictly verify admin_passcode in private helper)
-- ------------------------------------------------------------------------------
create or replace function public.bms_admin_verify_passcode(p_admin_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return private.is_valid_admin_passcode(p_admin_passcode);
end;
$$;

revoke execute on function public.bms_admin_verify_passcode(text) from public;
grant execute on function public.bms_admin_verify_passcode(text) to anon, authenticated, service_role;

create or replace function public.bms_admin_list_subscriptions(p_admin_passcode text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc), '[]'::jsonb)
  into v_rows
  from public.pathway_subscriptions s;

  return jsonb_build_object('success', true, 'data', v_rows);
end;
$$;

revoke execute on function public.bms_admin_list_subscriptions(text) from public;
grant execute on function public.bms_admin_list_subscriptions(text) to anon, authenticated, service_role;

create or replace function public.bms_admin_update_subscription(
  p_admin_passcode text,
  p_subscription_id uuid,
  p_status text default null,
  p_notes text default null,
  p_reset_device boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  if p_status is not null and p_status not in ('pending', 'approved', 'rejected') then
    return jsonb_build_object('success', false, 'error', 'Invalid status value');
  end if;

  update public.pathway_subscriptions
  set
    status = coalesce(p_status, status),
    notes = coalesce(p_notes, notes),
    approved_at = case
      when p_status = 'approved' then now()
      when p_status is not null and p_status <> 'approved' then null
      else approved_at
    end,
    bound_device_id = case when p_reset_device then null else bound_device_id end,
    last_device_name = case when p_reset_device then null else last_device_name end,
    device_reset_count = case when p_reset_device then coalesce(device_reset_count, 0) + 1 else device_reset_count end
  where id = p_subscription_id;

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_update_subscription(text, uuid, text, text, boolean) from public;
grant execute on function public.bms_admin_update_subscription(text, uuid, text, text, boolean) to anon, authenticated, service_role;

create or replace function public.bms_admin_delete_subscription(
  p_admin_passcode text,
  p_subscription_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  delete from public.pathway_subscriptions where id = p_subscription_id;
  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_delete_subscription(text, uuid) from public;
grant execute on function public.bms_admin_delete_subscription(text, uuid) to anon, authenticated, service_role;

create or replace function public.bms_admin_unbind_all_devices(p_admin_passcode text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  with updated as (
    update public.pathway_subscriptions
    set
      bound_device_id = null,
      last_device_name = null
    where bound_device_id is not null
    returning id
  )
  select count(*) into v_count from updated;

  return jsonb_build_object('success', true, 'count', v_count);
end;
$$;

revoke execute on function public.bms_admin_unbind_all_devices(text) from public;
grant execute on function public.bms_admin_unbind_all_devices(text) to anon, authenticated, service_role;

create or replace function public.bms_admin_upsert_setting(
  p_admin_passcode text,
  p_key text,
  p_value text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  if p_key is null or btrim(p_key) = '' then
    return jsonb_build_object('success', false, 'error', 'Setting key is required');
  end if;

  if p_key = 'admin_passcode' and (p_value is null or btrim(p_value) = '') then
    return jsonb_build_object('success', false, 'error', 'Admin passcode cannot be empty');
  end if;

  insert into public.bms_settings (key, value, updated_at)
  values (btrim(p_key), coalesce(p_value, ''), now())
  on conflict (key) do update
  set
    value = excluded.value,
    updated_at = now();

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_upsert_setting(text, text, text) from public;
grant execute on function public.bms_admin_upsert_setting(text, text, text) to anon, authenticated, service_role;
