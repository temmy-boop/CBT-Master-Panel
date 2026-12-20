-- 20261220 — platform-level test/live Paystack keys, editable from the admin portal.

alter table public.platform_settings
  add column if not exists paystack_test_public_key text,
  add column if not exists paystack_test_secret_key text,
  add column if not exists paystack_mode text not null default 'test'
    check (paystack_mode in ('test', 'live'));

-- Save both test and live keys. Empty secrets keep the stored secret.
create or replace function public.admin_save_paystack_keys(
  p_mode text,
  p_live_public text,
  p_live_secret text,
  p_test_public text,
  p_test_secret text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mode text := coalesce(nullif(btrim(p_mode), ''), 'test');
begin
  if not public.has_role('SUPER_ADMIN', 'ADMIN') then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  if v_mode not in ('test', 'live') then
    raise exception 'Paystack mode must be test or live' using errcode = '22023';
  end if;

  insert into public.platform_settings (
    id, paystack_mode,
    paystack_public_key, paystack_secret_key,
    paystack_test_public_key, paystack_test_secret_key,
    updated_by
  )
  values (
    1, v_mode,
    nullif(btrim(p_live_public), ''), nullif(btrim(p_live_secret), ''),
    nullif(btrim(p_test_public), ''), nullif(btrim(p_test_secret), ''),
    auth.uid()
  )
  on conflict (id) do update
    set paystack_mode = v_mode,
        paystack_public_key = coalesce(nullif(btrim(p_live_public), ''), public.platform_settings.paystack_public_key),
        paystack_secret_key = coalesce(nullif(btrim(p_live_secret), ''), public.platform_settings.paystack_secret_key),
        paystack_test_public_key = coalesce(nullif(btrim(p_test_public), ''), public.platform_settings.paystack_test_public_key),
        paystack_test_secret_key = coalesce(nullif(btrim(p_test_secret), ''), public.platform_settings.paystack_test_secret_key),
        updated_at = now(),
        updated_by = auth.uid();
end;
$$;

create or replace function public.admin_paystack_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.platform_settings;
begin
  if not public.has_role('SUPER_ADMIN', 'ADMIN') then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  select * into v from public.platform_settings where id = 1;

  return jsonb_build_object(
    'mode', coalesce(v.paystack_mode, 'test'),
    'live_public_key', coalesce(v.paystack_public_key, ''),
    'live_has_secret', coalesce(v.paystack_secret_key, '') <> '',
    'test_public_key', coalesce(v.paystack_test_public_key, ''),
    'test_has_secret', coalesce(v.paystack_test_secret_key, '') <> '',
    'updated_at', v.updated_at
  );
end;
$$;

-- Public key follows the selected mode, so payment popups match verification.
create or replace function public.owner_paystack_public_key()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.platform_settings;
begin
  select * into v from public.platform_settings where id = 1;

  if coalesce(v.paystack_mode, 'test') = 'test' then
    return coalesce(nullif(btrim(v.paystack_test_public_key), ''),
                    nullif(btrim(v.paystack_public_key), ''), '');
  end if;

  return coalesce(nullif(btrim(v.paystack_public_key), ''), '');
end;
$$;

create or replace function public.super_paystack_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.platform_settings;
begin
  if not public.has_role('SUPER_ADMIN') then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  select * into v from public.platform_settings where id = 1;

  return jsonb_build_object(
    'public_key', coalesce(v.paystack_public_key, ''),
    'has_secret', coalesce(v.paystack_secret_key, '') <> '',
    'mode', coalesce(v.paystack_mode, 'test'),
    'test_public_key', coalesce(v.paystack_test_public_key, ''),
    'test_has_secret', coalesce(v.paystack_test_secret_key, '') <> '',
    'updated_at', v.updated_at
  );
end;
$$;

revoke all on function public.admin_save_paystack_keys(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_paystack_status() from public, anon, authenticated;
grant execute on function public.admin_save_paystack_keys(text, text, text, text, text) to authenticated;
grant execute on function public.admin_paystack_status() to authenticated;
grant execute on function public.owner_paystack_public_key() to anon, authenticated;
