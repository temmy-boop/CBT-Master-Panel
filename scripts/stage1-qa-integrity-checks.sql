-- Stage 1 staging QA / data-integrity assertions (read-only).
-- Run on a restored staging target after the approved migration set is applied.
-- All results are aggregate counts or object metadata. No secrets, PIN codes,
-- keys, emails, exam numbers or dates of birth are printed. The string
-- 'correctOption' appears only as a JSON key in the structural shape assertion
-- in section 9; no question content or correctness value is returned.

-- 1) Required functions must exist (expected: zero missing rows).
with expected(name) as (
  values
    ('start_exam'), ('submit_exam'), ('practice_tests'),
    ('start_practice_test'), ('submit_practice_test'),
    ('check_practice_pin'), ('my_practice_pin_status'), ('public_result'),
    ('admin_admit_application'), ('admin_save_scores'), ('admin_import_scores'),
    ('admin_save_cutoff'), ('admin_compute_outcomes'), ('admin_save_sitting'),
    ('admin_delete_sitting'), ('admin_set_attendance'), ('issue_letter'),
    ('verify_letter'), ('require_staff'), ('stage1_readiness'),
    ('stage1_feature_enabled'), ('stage1_admin_migration_status'),
    ('stage1_admin_feature_flags'), ('stage1_admin_entitlement_summary'),
    ('stage1_admin_security_status')
)
select e.name as missing_function
from expected e
where not exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = e.name
);

-- 2) Required tables must exist (expected: zero missing rows).
with expected(name) as (
  values
    ('exams'), ('exam_attempts'), ('practice_pins'), ('practice_pin_orders'),
    ('practice_attempts'), ('payments'), ('receipts'), ('school_subscriptions'),
    ('applications'), ('exam_scores'), ('exam_sittings'), ('letters'),
    ('message_log'), ('entitlements'), ('exam_delivery_configs'),
    ('exam_attempt_snapshots'), ('migration_records'), ('migration_reconciliations')
)
select e.name as missing_table
from expected e
where not exists (
  select 1
  from information_schema.tables t
  where t.table_schema = 'public' and t.table_name = e.name
);

-- 3) Migration 15 drift artifacts (expected: both true).
select
  exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='applications'
      and column_name='admission_notice_sent_at'
  ) as admission_notice_column_present,
  exists (
    select 1 from pg_indexes
    where schemaname='public' and indexname='message_log_created_idx'
  ) as message_log_index_present;

-- 4) Preserved RPC signatures (must match pre-apply snapshot).
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'start_exam', 'submit_exam', 'practice_tests',
    'start_practice_test', 'submit_practice_test',
    'check_practice_pin', 'my_practice_pin_status', 'public_result'
  )
order by p.proname, args;

-- 5) Sensitive tables must have no direct anon/authenticated grants (expected: zero rows).
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and table_name in (
    'platform_settings', 'practice_pins', 'practice_pin_orders',
    'practice_attempts', 'entitlements', 'exam_attempt_snapshots',
    'question_banks', 'questions', 'question_options',
    'migration_records', 'migration_reconciliations'
  )
order by table_name, grantee, privilege_type;

-- 6) Functions that must NOT be anon-executable (expected: anon_exec = false for all).
select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  has_function_privilege(p.oid, 'anon', 'EXECUTE') as anon_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'admin_save_paystack_keys', 'admin_paystack_status', 'require_staff',
    'stage1_admin_migration_status', 'stage1_admin_feature_flags',
    'stage1_admin_entitlement_summary', 'stage1_admin_security_status',
    'stage1_safe_exam_questions', 'stage1_my_attempt_receipt'
  )
order by p.proname, args;

-- 7) Payment / PIN / subscription history integrity (expected: all zero except totals).
select
  (select count(*) from public.payments) as payments_total,
  (select count(*) from public.payments
    where status = 'PAID' and amount_received is null) as paid_payments_without_amount,
  (select count(*) from public.receipts r
    where not exists (select 1 from public.payments p where p.id = r.payment_id)) as orphan_receipts,
  (select count(*) from public.practice_pins) as practice_pins_total,
  (select count(*) from (
      select code_hash from public.practice_pins
      group by code_hash having count(*) > 1
    ) d) as duplicate_pin_hashes,
  (select count(*) from public.practice_pin_orders po
    where po.pin_id is not null
      and not exists (select 1 from public.practice_pins p where p.id = po.pin_id)) as orphan_pin_orders,
  (select count(*) from public.school_subscriptions) as subscriptions_total,
  (select count(*) from (
      select reference from public.school_subscriptions
      group by reference having count(*) > 1
    ) d) as duplicate_subscription_references;

-- 8) CBT attempt integrity (expected: all anomaly counts zero).
select
  (select count(*) from public.exam_attempts a
    where (a.application_id is null and a.job_application_id is null)
       or (a.application_id is not null and a.job_application_id is not null)) as invalid_attempt_links,
  (select count(*) from (
      select 1 from public.exam_attempts
      where application_id is not null
      group by exam_id, application_id having count(*) > 1
    ) d) as duplicate_application_attempts,
  (select count(*) from (
      select 1 from public.exam_attempts
      where job_application_id is not null
      group by exam_id, job_application_id having count(*) > 1
    ) d) as duplicate_job_attempts,
  (select count(*) from public.exam_attempts
    where status = 'SUBMITTED' and submitted_at is null) as submitted_without_timestamp,
  (select count(*) from public.exam_attempts
    where status = 'SUBMITTED' and (score is null or total is null)) as submitted_without_score,
  (select count(*) from public.practice_attempts
    where submitted_at is not null and (score is null or total is null)) as practice_submitted_without_score;

-- 9) Legacy exam question shape (expected: zero malformed papers).
select count(*) as malformed_exam_questions
from public.exams e
where jsonb_typeof(coalesce(e.questions, '[]'::jsonb)) <> 'array'
   or exists (
     select 1
     from jsonb_array_elements(coalesce(e.questions, '[]'::jsonb)) q
     where q ->> 'id' is null
        or q ->> 'text' is null
        or jsonb_typeof(q -> 'options') <> 'array'
        or jsonb_typeof(q -> 'correctOption') <> 'number'
   );

-- 10) Stage 1 reconciliation status (expected: COMPLETE / failed_count = 0).
select migration_id, source_table, destination_table, expected_count, actual_count,
       failed_count, status, error_summary
from public.migration_reconciliations
order by migration_id, source_table;

-- 11) Feature flags (expected: all applicable flags false).
select name, enabled
from public.stage1_feature_flags
where name in (
  'stage1_reference_tenancy', 'stage1_entitlements',
  'stage1_immutable_snapshots', 'stage1_compat_reads',
  'stage1_hardening_reads', 'stage1_hardening_writes'
)
order by name;

-- 12) Admin readiness RPC privilege posture (expected: anon=false, authenticated=true).
select
  p.proname,
  has_function_privilege(p.oid, 'anon', 'EXECUTE') as anon_exec,
  has_function_privilege(p.oid, 'authenticated', 'EXECUTE') as authenticated_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'stage1_admin_feature_flags',
    'stage1_admin_entitlement_summary',
    'stage1_admin_security_status'
  )
order by p.proname;

-- 13) Result publication distribution (informational; no personal data).
select result_published, outcome, count(*) as applications
from public.applications
group by result_published, outcome
order by result_published, outcome;
