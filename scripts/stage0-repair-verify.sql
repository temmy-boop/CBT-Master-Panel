-- Stage 0 repair verification (read-only). Run before and after applying
-- 20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql

-- Missing function presence (should all be true after repair)
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.proname is not null as present
from (values
  ('admin_admit_application'),
  ('admin_save_scores'),
  ('admin_import_scores'),
  ('admin_save_cutoff'),
  ('admin_compute_outcomes'),
  ('admin_save_sitting'),
  ('admin_delete_sitting'),
  ('admin_set_attendance'),
  ('issue_letter'),
  ('verify_letter')
) as expected(proname)
left join pg_proc p
  join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
  on p.proname = expected.proname
order by expected.proname, args;

-- Missing column/index presence
select
  exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='applications'
      and column_name='admission_notice_sent_at'
  ) as applications_admission_notice_sent_at_present,
  exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='message_log'
      and indexname='message_log_created_idx'
  ) as message_log_created_idx_present;

-- Preserved RPC signatures (must remain unchanged)
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname='public'
  and p.proname in (
    'start_exam','submit_exam','practice_tests',
    'start_practice_test','submit_practice_test',
    'check_practice_pin','my_practice_pin_status',
    'admin_publish_results','public_result'
  )
order by p.proname, args;
