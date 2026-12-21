-- Stage 1 backfill verification (read-only).
-- Run after applying:
--   20261221000001_stage1_reference_tenancy.sql
--   20261221000003_stage1_backfill_legacy_sources.sql

-- 1) Reference data
select 'exam_categories' as table_name, count(*) as rows from public.exam_categories
union all select 'exam_years', count(*) from public.exam_years
union all select 'subjects', count(*) from public.subjects
order by table_name;

-- 2) Role/membership backfill reconciliation
select
  (select count(*) from public.profiles) as profiles_total,
  (select count(*) from public.platform_role_assignments where source = 'LEGACY_PROFILE') as platform_roles_backfilled,
  (select count(*) from public.profiles where school_id is not null) as profiles_with_school,
  (select count(*) from public.institution_memberships where source = 'LEGACY_PROFILE') as memberships_backfilled;

-- 3) Practice entitlement reconciliation
select
  (select count(*) from public.practice_pins) as practice_pins_total,
  (select count(*) from public.practice_pins where assigned_to is not null) as practice_pins_assigned,
  (select count(*) from public.practice_pins where assigned_to is null) as practice_pins_unassigned,
  (select count(*) from public.entitlements where source_table = 'practice_pins') as entitlements_from_practice_pins,
  (select count(*) from public.migration_records where source_table = 'practice_pins' and status = 'SKIPPED') as skipped_unassigned_pin_records,
  (select count(*) from public.practice_attempts) as practice_attempts_total,
  (select count(*) from public.migration_records where source_table = 'practice_attempts') as practice_attempt_records;

-- 4) Reconciliation ledger
select migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary
from public.migration_reconciliations
where migration_id = '20261221000003_stage1_backfill_legacy_sources'
order by source_table, destination_table;

-- 5) Duplicate/safety checks (should return zero rows)
select source_table, source_id, count(*)
from public.entitlements
group by source_table, source_id
having count(*) > 1;

select user_id, role, count(*)
from public.platform_role_assignments
group by user_id, role
having count(*) > 1;

select school_id, user_id, institution_role, count(*)
from public.institution_memberships
group by school_id, user_id, institution_role
having count(*) > 1;
