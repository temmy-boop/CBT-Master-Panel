-- Stage 1 admin read pack verification (read-only).
-- Run privilege checks as any role; call the functions as an authorized ADMIN.

select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  pg_get_function_result(p.oid) as result,
  has_function_privilege(p.oid, 'anon', 'EXECUTE') as anon_exec,
  has_function_privilege(p.oid, 'authenticated', 'EXECUTE') as authenticated_exec,
  case when p.prosecdef then 'SECURITY DEFINER' else 'INVOKER' end as security_mode
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'stage1_admin_feature_flags',
    'stage1_admin_entitlement_summary',
    'stage1_admin_security_status'
  )
order by p.proname;

-- Expected: all anon_exec = false, all authenticated_exec = true,
-- all security_mode = SECURITY DEFINER.

-- Function bodies must not reference secret/PIN/personal/answer-key fields.
select proname, prosrc
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in (
    'stage1_admin_feature_flags',
    'stage1_admin_entitlement_summary',
    'stage1_admin_security_status'
  )
  and prosrc ~* 'paystack_secret_key|paystack_test_secret_key|code_hash|code_hint|gateway_payload|correctOption|is_correct|date_of_birth|exam_no|\bemail\b';

-- Expected: zero rows.

-- Authorized ADMIN calls (run in an authenticated admin session):
-- select public.stage1_admin_feature_flags();
-- select public.stage1_admin_entitlement_summary();
-- select public.stage1_admin_security_status();
