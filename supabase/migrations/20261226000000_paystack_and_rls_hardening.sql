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

create or replace function private.normalize_phone_digits(p_raw text)
returns text
language plpgsql
immutable strict
set search_path = pg_temp
as $$
declare
  v_digits text;
begin
  v_digits := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');

  if v_digits = '' then
    return '';
  end if;

  -- +2330XXXXXXXXX or 2330XXXXXXXXX -> 233XXXXXXXXX
  if length(v_digits) = 13 and left(v_digits, 4) = '2330' then
    return '233' || substr(v_digits, 5);
  end if;

  -- 0XXXXXXXXX (10-digit Ghana local format) -> 233XXXXXXXXX
  if length(v_digits) = 10 and left(v_digits, 1) = '0' then
    return '233' || substr(v_digits, 2);
  end if;

  -- 233XXXXXXXXX (12-digit Ghana international format)
  if length(v_digits) = 12 and left(v_digits, 3) = '233' then
    return v_digits;
  end if;

  -- 9-digit Ghana number without leading 0
  if length(v_digits) = 9 and left(v_digits, 1) in ('2', '5') then
    return '233' || v_digits;
  end if;

  -- Other valid international phone digit lengths
  if length(v_digits) >= 9 and length(v_digits) <= 15 then
    return v_digits;
  end if;

  return '';
end;
$$;

revoke all on function private.normalize_phone_digits(text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.normalize_phone_digits(text) to service_role;

create index if not exists idx_pathway_subs_phone_norm
  on public.pathway_subscriptions (private.normalize_phone_digits(phone_whatsapp))
  where phone_whatsapp is not null and btrim(phone_whatsapp) <> '';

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
  v_norm_phone text;
  v_sub public.pathway_subscriptions%rowtype;
  v_binding_enabled boolean := false;
  v_binding_setting text;
  v_sub_email text;
  v_sub_phone text;
  v_approved_list jsonb := '[]'::jsonb;
begin
  v_clean := lower(btrim(coalesce(p_query, '')));
  v_target := lower(btrim(coalesce(p_target_pathway_id, '')));

  if v_clean = '' then
    return jsonb_build_object(
      'found', false,
      'status', 'not_found',
      'error_message', 'Please enter your email, phone number, or reference code.'
    );
  end if;

  v_is_email := position('@' in v_clean) > 0;
  v_norm_phone := case
    when v_is_email or upper(v_clean) like 'BMS-%' then ''
    else private.normalize_phone_digits(v_clean)
  end;

  -- Prefer an approved subscription matching the requested pathway, then any approved, then latest
  select s.*
  into v_sub
  from public.pathway_subscriptions s
  where (
    (v_is_email and lower(s.email) = v_clean)
    or (not v_is_email and (
      upper(s.reference_code) = upper(v_clean)
      or s.paystack_reference = btrim(p_query)
      or (
        v_norm_phone <> ''
        and s.phone_whatsapp is not null
        and btrim(s.phone_whatsapp) <> ''
        and private.normalize_phone_digits(s.phone_whatsapp) = v_norm_phone
      )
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
      'error_message', 'No subscription record found for this email, phone number, or reference code.'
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

  v_sub_email := lower(btrim(coalesce(v_sub.email, '')));
  v_sub_phone := case
    when v_sub.phone_whatsapp is not null and btrim(v_sub.phone_whatsapp) <> ''
      then private.normalize_phone_digits(v_sub.phone_whatsapp)
    else ''
  end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'created_at', s.created_at,
        'reference_code', s.reference_code,
        'full_name', s.full_name,
        'email', s.email,
        'phone_whatsapp', s.phone_whatsapp,
        'pathway_id', s.pathway_id,
        'status', s.status,
        'amount_paid', s.amount_paid,
        'amount_minor', s.amount_minor,
        'currency', s.currency,
        'payment_provider', s.payment_provider,
        'paystack_reference', s.paystack_reference,
        'payment_channel', s.payment_channel,
        'paid_at', s.paid_at,
        'approved_at', s.approved_at,
        'bound_device_id', s.bound_device_id,
        'last_device_name', s.last_device_name,
        'last_accessed_at', s.last_accessed_at
      )
      order by s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_approved_list
  from public.pathway_subscriptions s
  where s.status = 'approved'
    and (
      s.id = v_sub.id
      or (v_sub_email <> '' and lower(btrim(coalesce(s.email, ''))) = v_sub_email)
      or (
        v_sub_phone <> ''
        and s.phone_whatsapp is not null
        and btrim(s.phone_whatsapp) <> ''
        and private.normalize_phone_digits(s.phone_whatsapp) = v_sub_phone
      )
    )
    and (
      not v_binding_enabled
      or s.bound_device_id is null
      or p_device_id is null
      or s.bound_device_id = p_device_id
    );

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
    ),
    'approved_subscriptions', v_approved_list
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

create or replace function public.bms_admin_upsert_resource(
  p_admin_passcode text,
  p_resource jsonb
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

  if p_resource is null or coalesce(btrim(p_resource->>'id'), '') = '' then
    return jsonb_build_object('success', false, 'error', 'Resource payload with id is required');
  end if;

  if to_regclass('public.bms_resources') is not null then
    insert into public.bms_resources (
      id,
      title,
      category,
      resource_type,
      description,
      file_url,
      filename,
      file_size,
      is_gated,
      is_primary_guide,
      pathway_id,
      created_at
    )
    values (
      p_resource->>'id',
      coalesce(p_resource->>'title', ''),
      coalesce(p_resource->>'category', ''),
      coalesce(p_resource->>'resource_type', 'Complete Guide'),
      coalesce(p_resource->>'description', ''),
      coalesce(p_resource->>'file_url', ''),
      coalesce(p_resource->>'filename', ''),
      coalesce(p_resource->>'file_size', ''),
      coalesce((p_resource->>'is_gated')::boolean, true),
      coalesce((p_resource->>'is_primary_guide')::boolean, false),
      coalesce(nullif(btrim(p_resource->>'pathway_id'), ''), 'us-residency'),
      coalesce((p_resource->>'created_at')::timestamptz, now())
    )
    on conflict (id) do update
    set
      title = excluded.title,
      category = excluded.category,
      resource_type = excluded.resource_type,
      description = excluded.description,
      file_url = excluded.file_url,
      filename = excluded.filename,
      file_size = excluded.file_size,
      is_gated = excluded.is_gated,
      is_primary_guide = excluded.is_primary_guide,
      pathway_id = excluded.pathway_id;
  end if;

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_upsert_resource(text, jsonb) from public;
grant execute on function public.bms_admin_upsert_resource(text, jsonb) to anon, authenticated, service_role;

create or replace function public.bms_admin_delete_resource(
  p_admin_passcode text,
  p_resource_id text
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

  if p_resource_id is null or btrim(p_resource_id) = '' then
    return jsonb_build_object('success', false, 'error', 'Resource id is required');
  end if;

  if to_regclass('public.bms_resources') is not null then
    delete from public.bms_resources where id = btrim(p_resource_id);
  end if;

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_delete_resource(text, text) from public;
grant execute on function public.bms_admin_delete_resource(text, text) to anon, authenticated, service_role;

create or replace function public.bms_admin_grant_subscription(
  p_admin_passcode text,
  p_phone text,
  p_pathway_id text default 'all-pathways',
  p_full_name text default null,
  p_email text default null,
  p_amount_paid text default 'Manual / Comped',
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_norm_phone text;
  v_phone_store text;
  v_email text;
  v_name text;
  v_pathway text;
  v_ref text;
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_attempt integer := 0;
  v_i integer;
  v_row public.pathway_subscriptions%rowtype;
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  v_norm_phone := private.normalize_phone_digits(coalesce(p_phone, ''));
  v_email := lower(btrim(coalesce(p_email, '')));

  if v_norm_phone = '' and (v_email = '' or position('@' in v_email) = 0) then
    return jsonb_build_object('success', false, 'error', 'Please enter a valid mobile number or email address.');
  end if;

  if length(v_norm_phone) = 12 and left(v_norm_phone, 3) = '233' then
    v_phone_store := '+' || v_norm_phone;
  else
    v_phone_store := btrim(coalesce(p_phone, ''));
  end if;

  if v_email = '' or position('@' in v_email) = 0 then
    v_email := v_norm_phone || '@pay.beyondmedicalschool.com';
  end if;

  v_name := nullif(btrim(coalesce(p_full_name, '')), '');
  if v_name is null then
    if length(v_norm_phone) = 12 and left(v_norm_phone, 3) = '233' then
      v_name := '0' || substr(v_norm_phone, 4, 2) || ' ' || substr(v_norm_phone, 6, 3) || ' ' || substr(v_norm_phone, 9);
    else
      v_name := coalesce(nullif(v_phone_store, ''), v_email);
    end if;
  end if;

  v_pathway := coalesce(nullif(btrim(coalesce(p_pathway_id, '')), ''), 'all-pathways');

  loop
    v_attempt := v_attempt + 1;
    v_ref := 'BMS-';
    for v_i in 1..6 loop
      v_ref := v_ref || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;

    begin
      insert into public.pathway_subscriptions (
        reference_code,
        full_name,
        email,
        phone_whatsapp,
        pathway_id,
        status,
        payment_provider,
        currency,
        amount_paid,
        approved_at,
        notes
      )
      values (
        v_ref,
        v_name,
        v_email,
        v_phone_store,
        v_pathway,
        'approved',
        'manual',
        'GHS',
        coalesce(nullif(btrim(coalesce(p_amount_paid, '')), ''), 'Manual / Comped'),
        now(),
        nullif(btrim(coalesce(p_notes, '')), '')
      )
      returning * into v_row;
      exit;
    exception
      when unique_violation then
        if v_attempt >= 5 then
          return jsonb_build_object('success', false, 'error', 'Could not generate unique reference code.');
        end if;
    end;
  end loop;

  return jsonb_build_object('success', true, 'subscription', to_jsonb(v_row));
end;
$$;

revoke execute on function public.bms_admin_grant_subscription(text, text, text, text, text, text, text) from public;
grant execute on function public.bms_admin_grant_subscription(text, text, text, text, text, text, text) to anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Unified resources table (single source of truth)
-- ------------------------------------------------------------------------------
create table if not exists public.bms_resources (
  id text primary key,
  title text not null,
  category text not null,
  resource_type text not null default 'Complete Guide',
  description text not null default '',
  file_url text not null default '',
  filename text not null default '',
  file_size text not null default '',
  is_gated boolean not null default true,
  is_primary_guide boolean not null default false,
  pathway_id text not null default 'all-pathways',
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_bms_resources_category on public.bms_resources (category);
create index if not exists idx_bms_resources_pathway on public.bms_resources (pathway_id);
create index if not exists idx_bms_resources_created_at on public.bms_resources (created_at desc);

alter table public.bms_resources enable row level security;
drop policy if exists "Allow public read on bms_resources" on public.bms_resources;
drop policy if exists "Allow public insert on bms_resources" on public.bms_resources;
drop policy if exists "Allow public update on bms_resources" on public.bms_resources;
drop policy if exists "Allow public delete on bms_resources" on public.bms_resources;
revoke insert, update, delete on table public.bms_resources from anon, authenticated;
grant select on table public.bms_resources to anon, authenticated;
create policy "Allow public read on bms_resources"
  on public.bms_resources for select
  to anon, authenticated
  using (true);

create or replace function public.bms_admin_set_primary_resource(
  p_admin_passcode text,
  p_resource_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target public.bms_resources%rowtype;
  v_url_key text;
  v_name_key text;
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  if p_resource_id is null or btrim(p_resource_id) = '' then
    return jsonb_build_object('success', false, 'error', 'Resource id is required');
  end if;

  select * into v_target
  from public.bms_resources
  where id = btrim(p_resource_id);

  if not found then
    return jsonb_build_object('success', false, 'error', 'Resource not found');
  end if;

  if v_target.pathway_id in ('uk-residency', 'uk-plab', 'uk-postgraduate') then
    update public.bms_resources
    set is_primary_guide = false
    where pathway_id in ('uk-residency', 'uk-plab', 'uk-postgraduate') and id <> v_target.id;
    v_url_key := 'uk_guide_pdf_url';
    v_name_key := 'uk_guide_pdf_filename';
  elsif v_target.pathway_id in ('australia-residency', 'amc', 'australia') then
    update public.bms_resources
    set is_primary_guide = false
    where pathway_id in ('australia-residency', 'amc', 'australia') and id <> v_target.id;
    v_url_key := 'australia_guide_pdf_url';
    v_name_key := 'australia_guide_pdf_filename';
  elsif v_target.pathway_id in ('canada-residency', 'carms', 'canada') then
    update public.bms_resources
    set is_primary_guide = false
    where pathway_id in ('canada-residency', 'carms', 'canada') and id <> v_target.id;
    v_url_key := 'canada_guide_pdf_url';
    v_name_key := 'canada_guide_pdf_filename';
  else
    update public.bms_resources
    set is_primary_guide = false
    where pathway_id in ('us-residency', 'usmle') and id <> v_target.id;
    v_url_key := 'guide_pdf_url';
    v_name_key := 'guide_pdf_filename';
  end if;

  update public.bms_resources
  set is_primary_guide = true
  where id = v_target.id;

  insert into public.bms_settings (key, value, updated_at)
  values (v_url_key, v_target.file_url, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  insert into public.bms_settings (key, value, updated_at)
  values (v_name_key, v_target.filename, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_set_primary_resource(text, text) from public;
grant execute on function public.bms_admin_set_primary_resource(text, text) to anon, authenticated, service_role;

insert into public.bms_resources (
  id, title, category, resource_type, description, file_url, filename, file_size, is_gated, is_primary_guide, pathway_id, created_at
)
values
  (
    'primary-residency-guide',
    'Complete U.S. Residency Pathway Guide',
    'U.S. Residency',
    'Complete Guide',
    'Comprehensive 14-stage roadmap for IMGs: USMLE Step 1 & 2 CK, ECFMG Certification, Intealth, ERAS, and NRMP Match.',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/1790354719791_BMS_USMLE_Residency_Pathway_PRESENTABLE__1_.pdf',
    'BMS_USMLE_Residency_Pathway_PRESENTABLE (1).pdf',
    '109 KB',
    true,
    true,
    'us-residency',
    '2026-09-25T16:45:34.409Z'
  ),
  (
    'primary-uk-guide',
    'Complete UK Postgraduate Studies Pathway Guide',
    'Postgraduate Training',
    'Complete Guide',
    'A practical step-by-step guide from preparing your documents to university admission in the UK.',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-UK-Postgraduate-Pathway-Guide.pdf',
    'BMS-UK-Postgraduate-Pathway-Guide.pdf',
    '1.4 MB',
    true,
    true,
    'uk-postgraduate',
    '2026-09-29T15:20:29.644Z'
  ),
  (
    'primary-australia-amc-guide',
    'Complete Australian Medical Pathway Guide',
    'Australia AMC',
    'Complete Guide',
    'Official step-by-step roadmap for IMGs: AMC CAT MCQ, AMC Clinical / WBA, Primary Source Verification, AHPRA Registration, Supervised Practice, and Specialist Training.',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Australia-AMC-Pathway-Guide.pdf',
    'BMS-Australia-AMC-Pathway-Guide.pdf',
    '426 KB',
    true,
    true,
    'australia-residency',
    '2026-10-09T08:47:07.297Z'
  ),
  (
    'primary-canada-carms-guide',
    'Complete Canada Residency Pathway Guide (CaRMS)',
    'Canada CaRMS',
    'Complete Guide',
    'Official step-by-step roadmap for IMGs: PMQ check, physiciansapply.ca, credential verification, MCCQE Part I, NAC OSCE, provincial eligibility, and CaRMS match.',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Canada-Residency-Pathway-Guide.pdf',
    'BMS-Canada-Residency-Pathway-Guide.pdf',
    '1.8 MB',
    true,
    true,
    'canada-residency',
    '2026-10-13T21:52:05.193Z'
  ),
  (
    'res_1794955461958_e0fd0',
    'BMS Ophthalmology Residency Guide Ghana',
    'Ghana Residency',
    'Complete Guide',
    'Comprehensive guide to Postgraduate medical training in Ophthalmology in Ghana',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/resources/1794955460089_BMS_Ophthalmology_Residency_Guide_Ghana.pdf',
    'BMS_Ophthalmology_Residency_Guide_Ghana.pdf',
    '629 KB',
    true,
    false,
    'all-pathways',
    '2026-11-17T22:44:21.958Z'
  ),
  (
    'ghana-obgyn-residency-guide',
    'Obstetrics & Gynaecology Residency in Ghana',
    'Ghana Residency',
    'Complete Guide',
    'A step-by-step guide for medical students and early-career doctors covering GCPS & WACS eligibility, Primary Examination, RIS & WACS registration, GCPS interview, accredited training centres, Membership (3 yrs), and Fellowship (2 yrs).',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/guides/BMS-Ghana-OBGYN-Residency-Pathway-Guide.pdf',
    'BMS-Ghana-OBGYN-Residency-Pathway-Guide.pdf',
    '361 KB',
    true,
    false,
    'all-pathways',
    '2026-12-29T08:40:00.000Z'
  ),
  (
    'res_1794954051470_wi9o0',
    'BMS Medical CV Guide',
    'CV & Interview',
    'Complete Guide',
    '',
    'https://owurtseimitnofbdepoq.supabase.co/storage/v1/object/public/pathway-guides/resources/1794954050104_BMS_Medical_CV_Guide.pdf',
    'BMS_Medical_CV_Guide.pdf',
    '116 KB',
    true,
    false,
    'all-pathways',
    '2026-11-17T22:20:51.471Z'
  )
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- Admin Leads & Newsletter RPCs (strictly passcode-gated)
-- ------------------------------------------------------------------------------
create or replace function public.bms_admin_list_leads(p_admin_passcode text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_newsletter jsonb := '[]'::jsonb;
  v_contacts jsonb := '[]'::jsonb;
  v_joins jsonb := '[]'::jsonb;
  v_feedback jsonb := '[]'::jsonb;
begin
  if not private.is_valid_admin_passcode(p_admin_passcode) then
    return jsonb_build_object('success', false, 'error', 'Invalid admin passcode');
  end if;

  if to_regclass('public.newsletter_subscribers') is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
    into v_newsletter
    from public.newsletter_subscribers t;
  end if;

  if to_regclass('public.contact_messages') is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
    into v_contacts
    from public.contact_messages t;
  end if;

  if to_regclass('public.join_submissions') is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
    into v_joins
    from public.join_submissions t;
  end if;

  if to_regclass('public.site_feedback') is not null then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
    into v_feedback
    from public.site_feedback t;
  end if;

  return jsonb_build_object(
    'success', true,
    'newsletter', v_newsletter,
    'contacts', v_contacts,
    'joins', v_joins,
    'feedback', v_feedback
  );
end;
$$;

revoke execute on function public.bms_admin_list_leads(text) from public;
grant execute on function public.bms_admin_list_leads(text) to anon, authenticated, service_role;

create or replace function public.bms_admin_delete_lead(
  p_admin_passcode text,
  p_table text,
  p_id uuid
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

  if p_id is null then
    return jsonb_build_object('success', false, 'error', 'Record id is required');
  end if;

  if p_table = 'newsletter_subscribers' then
    delete from public.newsletter_subscribers where id = p_id;
  elsif p_table = 'contact_messages' then
    delete from public.contact_messages where id = p_id;
  elsif p_table = 'join_submissions' then
    delete from public.join_submissions where id = p_id;
  elsif p_table = 'site_feedback' then
    delete from public.site_feedback where id = p_id;
  else
    return jsonb_build_object('success', false, 'error', 'Invalid table');
  end if;

  return jsonb_build_object('success', true);
end;
$$;

revoke execute on function public.bms_admin_delete_lead(text, text, uuid) from public;
grant execute on function public.bms_admin_delete_lead(text, text, uuid) to anon, authenticated, service_role;
