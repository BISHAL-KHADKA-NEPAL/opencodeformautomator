-- ============================================================================
-- Pricing, daily quotas and access codes
-- Run AFTER supabase-schema.sql in the Supabase SQL Editor:
--   https://supabase.com/dashboard/project/tbffsfwodxcqhsjinztv/sql
-- Safe to re-run (idempotent).
-- ============================================================================

create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------------
-- 1. Profile columns: plan, daily quota counters, admin flag
-- ---------------------------------------------------------------------------
alter table public.user_profiles
  add column if not exists plan text default 'free',
  add column if not exists daily_limit integer default 10,          -- null = unlimited
  add column if not exists submissions_today integer default 0,
  add column if not exists submissions_date date default current_date,
  add column if not exists plan_expires_at timestamptz,
  add column if not exists is_admin boolean default false;

-- keep NOT NULL guarantees for existing rows
update public.user_profiles set plan = 'free' where plan is null;
update public.user_profiles set submissions_today = 0 where submissions_today is null;
update public.user_profiles set submissions_date = current_date where submissions_date is null;
update public.user_profiles set is_admin = false where is_admin is null;
update public.user_profiles
   set daily_limit = case when plan = 'pro' then null when plan = 'standard' then 100 else 10 end
 where plan in ('free', 'standard', 'pro');

alter table public.user_profiles alter column plan set default 'free';
alter table public.user_profiles alter column plan set not null;
alter table public.user_profiles alter column submissions_today set default 0;
alter table public.user_profiles alter column submissions_today set not null;
alter table public.user_profiles alter column submissions_date set default current_date;
alter table public.user_profiles alter column submissions_date set not null;
alter table public.user_profiles alter column is_admin set default false;
alter table public.user_profiles alter column is_admin set not null;

-- plan check constraint
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_profiles_plan_check') then
    alter table public.user_profiles
      add constraint user_profiles_plan_check check (plan in ('free', 'standard', 'pro'));
  end if;
end $$;

-- widen the legacy subscription_tier constraint so 'standard' is allowed
alter table public.user_profiles drop constraint if exists user_profiles_subscription_tier_check;
alter table public.user_profiles
  add constraint user_profiles_subscription_tier_check
  check (subscription_tier in ('free', 'standard', 'pro', 'enterprise'));

-- ---------------------------------------------------------------------------
-- 2. Admin helper (security definer avoids RLS recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_admin from public.user_profiles p where p.id = uid), false);
$$;

grant execute on function public.is_admin(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Access codes
-- ---------------------------------------------------------------------------
create table if not exists public.access_codes (
  id uuid primary key default uuid_generate_v4(),
  code text not null unique,
  plan text not null check (plan in ('standard', 'pro')),
  duration_days integer not null default 30 check (duration_days > 0),
  max_redemptions integer not null default 1 check (max_redemptions > 0),
  times_redeemed integer not null default 0,
  note text,
  status text not null default 'active' check (status in ('active', 'disabled')),
  expires_at timestamptz,                       -- deadline to redeem the code
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_by_email text,
  redeemed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_access_codes_code on public.access_codes (upper(code));
create index if not exists idx_access_codes_created_at on public.access_codes (created_at desc);

alter table public.access_codes enable row level security;

drop policy if exists "Admins can manage access codes" on public.access_codes;
create policy "Admins can manage access codes" on public.access_codes
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.access_codes to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin visibility over profiles
-- ---------------------------------------------------------------------------
drop policy if exists "Admins can view all profiles" on public.user_profiles;
create policy "Admins can view all profiles" on public.user_profiles
  for select using (public.is_admin());

drop policy if exists "Admins can update all profiles" on public.user_profiles;
create policy "Admins can update all profiles" on public.user_profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- Stop normal users from granting themselves a paid plan / admin rights.
-- Security definer RPCs (redeem/consume) run as the table owner and bypass this.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  if new.is_admin is distinct from old.is_admin
     or new.plan is distinct from old.plan
     or new.daily_limit is distinct from old.daily_limit
     or new.plan_expires_at is distinct from old.plan_expires_at then
    raise exception 'Plan and admin fields can only be changed by an administrator';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.user_profiles;
create trigger protect_profile_fields
  before update on public.user_profiles
  for each row execute function public.protect_profile_fields();

-- ---------------------------------------------------------------------------
-- 5. Redeem an access code
-- ---------------------------------------------------------------------------
create or replace function public.redeem_access_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code public.access_codes%rowtype;
  v_limit integer;
  v_expiry timestamptz;
  v_email text;
begin
  if v_uid is null then
    raise exception 'You must be signed in to redeem an access code';
  end if;

  select * into v_code
    from public.access_codes
   where upper(code) = upper(trim(p_code))
   for update;

  if not found then
    raise exception 'That access code does not exist';
  end if;
  if v_code.status <> 'active' then
    raise exception 'That access code has been disabled';
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    raise exception 'That access code has expired';
  end if;
  if v_code.times_redeemed >= v_code.max_redemptions then
    raise exception 'That access code has already been used';
  end if;

  v_limit := case v_code.plan when 'standard' then 100 when 'pro' then null else 10 end;
  v_expiry := greatest(
    coalesce((select plan_expires_at from public.user_profiles where id = v_uid), now()),
    now()
  ) + make_interval(days => v_code.duration_days);

  select email into v_email from public.user_profiles where id = v_uid;

  update public.user_profiles
     set plan = v_code.plan,
         daily_limit = v_limit,
         plan_expires_at = v_expiry,
         subscription_tier = v_code.plan,
         updated_at = now()
   where id = v_uid;

  update public.access_codes
     set times_redeemed = times_redeemed + 1,
         redeemed_by = coalesce(redeemed_by, v_uid),
         redeemed_by_email = coalesce(redeemed_by_email, v_email),
         redeemed_at = coalesce(redeemed_at, now())
   where id = v_code.id;

  return jsonb_build_object(
    'plan', v_code.plan,
    'daily_limit', v_limit,
    'plan_expires_at', v_expiry
  );
end;
$$;

grant execute on function public.redeem_access_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Server-side daily quota
-- ---------------------------------------------------------------------------
create or replace function public.get_my_quota()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.user_profiles%rowtype;
  v_plan text;
  v_limit integer;
  v_used integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from public.user_profiles where id = v_uid;
  if not found then
    return jsonb_build_object('plan', 'free', 'used', 0, 'limit', 10);
  end if;

  v_plan := v_profile.plan;
  if v_plan <> 'free'
     and v_profile.plan_expires_at is not null
     and v_profile.plan_expires_at < now() then
    v_plan := 'free';
    update public.user_profiles
       set plan = 'free', daily_limit = 10, subscription_tier = 'free', updated_at = now()
     where id = v_uid;
  end if;

  v_limit := case v_plan when 'pro' then null when 'standard' then 100 else 10 end;
  if v_plan = v_profile.plan and v_profile.daily_limit is not null then
    v_limit := v_profile.daily_limit;
  end if;

  v_used := case when v_profile.submissions_date = current_date
                 then coalesce(v_profile.submissions_today, 0) else 0 end;

  return jsonb_build_object(
    'plan', v_plan,
    'used', v_used,
    'limit', v_limit,
    'plan_expires_at', v_profile.plan_expires_at
  );
end;
$$;

create or replace function public.consume_submission()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.user_profiles%rowtype;
  v_limit integer;
  v_used integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from public.user_profiles where id = v_uid for update;
  if not found then
    raise exception 'Profile not found';
  end if;

  if v_profile.plan <> 'free'
     and v_profile.plan_expires_at is not null
     and v_profile.plan_expires_at < now() then
    update public.user_profiles
       set plan = 'free', daily_limit = 10, subscription_tier = 'free', updated_at = now()
     where id = v_uid;
    v_profile.plan := 'free';
    v_profile.daily_limit := 10;
  end if;

  if v_profile.submissions_date <> current_date then
    v_used := 0;
    update public.user_profiles
       set submissions_today = 0, submissions_date = current_date, updated_at = now()
     where id = v_uid;
  else
    v_used := coalesce(v_profile.submissions_today, 0);
  end if;

  v_limit := v_profile.daily_limit;
  if v_profile.plan = 'pro' then
    v_limit := null;
  end if;

  if v_limit is not null and v_used >= v_limit then
    return jsonb_build_object(
      'allowed', false, 'used', v_used, 'limit', v_limit, 'plan', v_profile.plan
    );
  end if;

  update public.user_profiles
     set submissions_today = v_used + 1,
         submissions_date = current_date,
         forms_submitted_this_month = coalesce(forms_submitted_this_month, 0) + 1,
         updated_at = now()
   where id = v_uid;

  return jsonb_build_object(
    'allowed', true, 'used', v_used + 1, 'limit', v_limit, 'plan', v_profile.plan
  );
end;
$$;

grant execute on function public.get_my_quota() to authenticated;
grant execute on function public.consume_submission() to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Bootstrap the first admin
--    Change the email if the admin account is different.
-- ---------------------------------------------------------------------------
update public.user_profiles
   set is_admin = true
 where lower(email) = lower('bishalbounce@gmail.com');

-- ---------------------------------------------------------------------------
-- 8. Verification (optional)
-- ---------------------------------------------------------------------------
-- select email, plan, daily_limit, submissions_today, submissions_date,
--        plan_expires_at, is_admin from public.user_profiles order by created_at desc;
-- select code, plan, status, times_redeemed, max_redemptions, expires_at,
--        redeemed_by_email from public.access_codes order by created_at desc;
