-- Practice CBT: a PIN/token acquiring process that is fully separate from the
-- admission (school registration) PIN route.
--
--   * admission PINs  -> public.sessions.pin_price  + public.pins
--   * practice PINs   -> public.settings.practice_pin_price + public.practice_pins
--
-- Safe to re-run.

-- ─── 1. Practice PIN price (separate from the admission PIN price) ────────────
alter table public.settings
  add column if not exists practice_pin_price numeric(12, 2) not null default 1000;

-- ─── 2. Rebrand the portal away from the old school seed ──────────────────────
update public.settings
   set school_name = 'CBT Master Panel',
       short_name  = 'CBT Master',
       address     = null,
       phone       = '09055705575, 08035233432, 08119991614',
       email       = 'info@cbtmasterpanel.com',
       website     = 'https://cbt-master-panel.vercel.app',
       updated_at  = now()
 where id = 1
   and (
     school_name ilike '%lariken%'
     or short_name ilike '%lariken%'
     or coalesce(email, '') ilike '%lariken%'
     or coalesce(website, '') ilike '%lariken%'
   );

-- ─── 3. Practice PINs (instant issue after payment) ───────────────────────────
create table if not exists public.practice_pins (
  id          uuid primary key default gen_random_uuid(),
  reference   text not null unique,
  code_hash   text not null unique,
  code_hint   text,
  assigned_to uuid references auth.users (id) on delete set null,
  amount      numeric(12, 2) not null default 0,
  created_at  timestamptz not null default now(),
  used_at     timestamptz,
  revoked_at  timestamptz
);
create index if not exists practice_pins_code_hash_idx on public.practice_pins (code_hash);
create index if not exists practice_pins_assigned_idx on public.practice_pins (assigned_to);

-- ─── 4. Practice PIN orders (payment trail) ───────────────────────────────────
create table if not exists public.practice_pin_orders (
  id         uuid primary key default gen_random_uuid(),
  reference  text not null unique,
  email      text,
  amount     numeric(12, 2) not null default 0,
  status     text not null default 'PAID',
  pin_id     uuid references public.practice_pins (id) on delete set null,
  paid_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists practice_pin_orders_pin_idx on public.practice_pin_orders (pin_id);

-- ─── 5. Lock both tables down: service role + RPCs only ───────────────────────
alter table public.practice_pins       enable row level security;
alter table public.practice_pin_orders enable row level security;
revoke all on public.practice_pins       from anon, authenticated;
revoke all on public.practice_pin_orders from anon, authenticated;

-- ─── 6. Verify a practice PIN/token (does not consume it) ─────────────────────
create or replace function public.check_practice_pin(p_code text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v public.practice_pins;
begin
  if auth.uid() is null then
    return false;
  end if;
  if coalesce(btrim(p_code), '') = '' then
    return false;
  end if;

  select * into v
    from public.practice_pins
   where code_hash = encode(
           extensions.digest(upper(btrim(p_code)) || 'CBTPRACTICE_PIN_V1', 'sha256'),
           'hex'
         )
     and revoked_at is null
     and used_at is null
   limit 1;

  if v.id is null then
    return false;
  end if;
  if v.assigned_to is not null and v.assigned_to <> auth.uid() then
    return false;
  end if;
  return true;
end;
$$;

-- ─── 7. Status of the signed-in user's practice PIN ───────────────────────────
create or replace function public.my_practice_pin_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hint text;
begin
  if auth.uid() is null then
    return jsonb_build_object('has_unused_pin', false);
  end if;

  select code_hint into v_hint
    from public.practice_pins
   where assigned_to = auth.uid()
     and used_at is null
     and revoked_at is null
   order by created_at desc
   limit 1;

  return jsonb_build_object(
    'has_unused_pin', v_hint is not null,
    'code_hint', v_hint
  );
end;
$$;

-- ─── 8. Admin: set the practice PIN/token price ───────────────────────────────
create or replace function public.admin_set_practice_pin_price(p_price numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN');

  if p_price is null or p_price < 0 then
    raise exception 'invalid price' using errcode = '22023';
  end if;

  update public.settings
     set practice_pin_price = p_price,
         updated_at = now()
   where id = 1;

  return p_price;
end;
$$;

grant execute on function public.check_practice_pin(text) to authenticated;
grant execute on function public.my_practice_pin_status() to authenticated;
grant execute on function public.admin_set_practice_pin_price(numeric) to authenticated;
