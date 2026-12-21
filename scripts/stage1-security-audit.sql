-- Stage 1 security audit (read-only). No secrets, keys, PIN codes or personal data.

-- 1) High-risk SELECT policy expressions.
select schemaname, tablename, policyname, roles, cmd, qual
from pg_policies
where schemaname = 'public'
  and ((tablename = 'exams' and policyname = 'exams_read')
    or (tablename = 'profiles' and policyname = 'profiles_read')
    or (tablename = 'letters' and policyname = 'letters_read'))
order by tablename, policyname;

-- 2) Anon/authenticated execute on sensitive functions.
select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  has_function_privilege(p.oid, 'anon', 'EXECUTE') as anon_exec,
  has_function_privilege(p.oid, 'authenticated', 'EXECUTE') as authenticated_exec,
  case when p.prosecdef then 'SECURITY DEFINER' else 'INVOKER' end as security_mode
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'admin_save_paystack_keys', 'admin_paystack_status',
    'owner_paystack_public_key', 'super_paystack_status',
    'public_result', 'check_practice_pin', 'start_practice_test',
    'submit_practice_test', 'resolve_login_email'
  )
order by p.proname, args;

-- 3) Practice PIN reuse indicators (counts only; no codes, hashes or emails).
select
  (select count(*) from public.practice_pins) as pins_total,
  (select count(*) from public.practice_pins where used_at is null and revoked_at is null) as pins_unused_active,
  (select count(*) from public.practice_pins where used_at is not null) as pins_marked_used,
  (select count(*) from public.practice_pin_orders) as pin_orders_total,
  (select count(*) from public.practice_pins where assigned_to is null) as pins_unassigned;

-- 4) Result lookup exposure.
select
  has_function_privilege(
    (select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='public_result' limit 1),
    'anon', 'EXECUTE'
  ) as public_result_anon_executable;

-- 5) Historical auth/profile drift (ids are not printed).
select
  (select count(*) from auth.users) as auth_users_total,
  (select count(*) from public.profiles) as profiles_total,
  (select count(*) from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)) as auth_users_without_profile;

-- 6) Preserved RPC signatures (must remain unchanged).
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'start_exam', 'submit_exam', 'practice_tests',
    'start_practice_test', 'submit_practice_test',
    'check_practice_pin', 'my_practice_pin_status'
  )
order by p.proname, args;
