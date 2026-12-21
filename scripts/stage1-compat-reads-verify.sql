-- Stage 1 compatibility reads verification (read-only).

-- New functions: existence + privilege posture.
select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  pg_get_function_result(p.oid) as result,
  has_function_privilege(p.oid, 'anon', 'EXECUTE') as anon_exec,
  has_function_privilege(p.oid, 'authenticated', 'EXECUTE') as authenticated_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'stage1_redact_answers',
    'stage1_exam_snapshot_meta',
    'stage1_safe_exam_questions',
    'stage1_my_attempt_receipt',
    'stage1_admin_snapshot_audit'
  )
order by p.proname;

-- Expect both flags present and FALSE until rollout is explicitly approved.
select name, enabled, description
from public.stage1_feature_flags
where name in ('stage1_compat_reads', 'stage1_immutable_snapshots')
order by name;

-- Expect zero rows: safe functions must not reference is_correct in returned payloads.
select proname, prosrc
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in ('stage1_safe_exam_questions', 'stage1_exam_snapshot_meta', 'stage1_my_attempt_receipt')
  and prosrc ~* 'is_correct';

-- Preserved RPC contract snapshot (must be unchanged).
select
  p.proname,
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
