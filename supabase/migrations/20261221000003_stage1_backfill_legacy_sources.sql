-- Stage 1 Backfill — legacy sources into additive Stage 1 structures.
-- Additive/idempotent. NO destructive DDL. No existing-table updates/deletes.
-- Purpose: backfill platform roles, institution memberships, and practice
-- entitlements from existing legacy records with source tracking.
-- Safe to re-run: uses ON CONFLICT / unique source keys.

-- ─── Platform roles from profiles ─────────────────────────────────────────
insert into public.platform_role_assignments (
  user_id, role, status, source, source_id, created_at, updated_at
)
select
  p.id,
  p.role::text,
  case when coalesce(p.is_active, true) then 'ACTIVE' else 'INACTIVE' end,
  'LEGACY_PROFILE',
  p.id::text,
  coalesce(p.created_at, now()),
  coalesce(p.updated_at, now())
from public.profiles p
where p.id is not null
on conflict (user_id, role) do update set
  status = excluded.status,
  source = excluded.source,
  source_id = excluded.source_id,
  updated_at = now();

-- ─── Institution memberships from profiles.school_id ──────────────────────
insert into public.institution_memberships (
  school_id, user_id, institution_role, status, source, source_id, created_at, updated_at
)
select
  p.school_id,
  p.id,
  case
    when p.role::text in ('ADMIN', 'REGISTRAR', 'EXAM_OFFICER', 'FINANCE', 'TEACHER', 'STUDENT', 'PARENT')
      then p.role::text
    when p.role::text in ('APPLICANT') then 'MEMBER'
    when p.role::text in ('SUPER_ADMIN') then 'ADMIN'
    else 'MEMBER'
  end,
  case when coalesce(p.is_active, true) then 'ACTIVE' else 'INACTIVE' end,
  'LEGACY_PROFILE',
  p.id::text,
  coalesce(p.created_at, now()),
  coalesce(p.updated_at, now())
from public.profiles p
where p.school_id is not null
on conflict (school_id, user_id, institution_role) do update set
  status = excluded.status,
  source = excluded.source,
  source_id = excluded.source_id,
  updated_at = now();

-- ─── Practice PIN entitlements ────────────────────────────────────────────
insert into public.entitlements (
  profile_id, school_id, entitlement_type, source_table, source_id,
  status, granted_at, expires_at, consumed_at, metadata, created_at, updated_at
)
select
  pp.assigned_to,
  null,
  'PRACTICE_PIN',
  'practice_pins',
  pp.id::text,
  case
    when pp.revoked_at is not null then 'REVOKED'
    when pp.used_at is not null then 'CONSUMED'
    else 'ACTIVE'
  end,
  coalesce(pp.created_at, now()),
  null,
  pp.used_at,
  jsonb_build_object(
    'reference', pp.reference,
    'code_hint', pp.code_hint,
    'amount', pp.amount,
    'legacy_used_at', pp.used_at,
    'legacy_revoked_at', pp.revoked_at
  ),
  coalesce(pp.created_at, now()),
  now()
from public.practice_pins pp
where pp.assigned_to is not null
on conflict (source_table, source_id) do update set
  profile_id = excluded.profile_id,
  status = excluded.status,
  consumed_at = excluded.consumed_at,
  metadata = excluded.metadata,
  updated_at = now();

-- Unassigned pins are tracked in migration records for review, not granted as entitlements.
insert into public.migration_records (
  migration_id, source_table, source_id, destination_table, destination_id,
  status, error, metadata, created_at, updated_at
)
select
  '20261221000003_stage1_backfill_legacy_sources',
  'practice_pins',
  pp.id::text,
  'entitlements',
  pp.id,
  'SKIPPED',
  'assigned_to is null; cannot create user entitlement without owner',
  jsonb_build_object('reference', pp.reference, 'code_hint', pp.code_hint),
  now(),
  now()
from public.practice_pins pp
where pp.assigned_to is null
on conflict (migration_id, source_table, source_id, destination_table) do update set
  status = excluded.status,
  error = excluded.error,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Practice attempt ownership records (no entitlement duplication) ───────
insert into public.migration_records (
  migration_id, source_table, source_id, destination_table, destination_id,
  status, error, metadata, created_at, updated_at
)
select
  '20261221000003_stage1_backfill_legacy_sources',
  'practice_attempts',
  pa.id::text,
  'entitlements',
  pa.id,
  'SKIPPED',
  'practice_attempt has no stable practice_pin_id; legacy linkage is pin_hash only',
  jsonb_build_object(
    'profile_id', pa.profile_id,
    'exam_id', pa.exam_id,
    'started_at', pa.started_at,
    'submitted_at', pa.submitted_at
  ),
  now(),
  now()
from public.practice_attempts pa
on conflict (migration_id, source_table, source_id, destination_table) do update set
  status = excluded.status,
  error = excluded.error,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Reconciliation summary ───────────────────────────────────────────────
insert into public.migration_reconciliations (
  migration_id, source_table, destination_table,
  expected_count, actual_count, failed_count, status, error_summary, metadata, created_at, updated_at
)
select
  '20261221000003_stage1_backfill_legacy_sources',
  x.source_table,
  x.destination_table,
  x.expected_count,
  x.actual_count,
  x.failed_count,
  case when x.failed_count = 0 then 'COMPLETE' else 'FAILED' end,
  case when x.failed_count = 0 then null else 'Counts do not reconcile' end,
  x.metadata,
  now(),
  now()
from (
  select
    'profiles'::text as source_table,
    'platform_role_assignments'::text as destination_table,
    (select count(*) from public.profiles) as expected_count,
    (select count(*) from public.platform_role_assignments where source='LEGACY_PROFILE') as actual_count,
    greatest((select count(*) from public.profiles) - (select count(*) from public.platform_role_assignments where source='LEGACY_PROFILE'), 0) as failed_count,
    jsonb_build_object('note', '1:1 profile to global role assignment') as metadata

  union all

  select
    'profiles',
    'institution_memberships',
    (select count(*) from public.profiles where school_id is not null),
    (select count(*) from public.institution_memberships where source='LEGACY_PROFILE'),
    greatest((select count(*) from public.profiles where school_id is not null) - (select count(*) from public.institution_memberships where source='LEGACY_PROFILE'), 0),
    jsonb_build_object('note', 'Only profiles with school_id create memberships')

  union all

  select
    'practice_pins',
    'entitlements',
    (select count(*) from public.practice_pins where assigned_to is not null),
    (select count(*) from public.entitlements where source_table='practice_pins'),
    greatest((select count(*) from public.practice_pins where assigned_to is not null) - (select count(*) from public.entitlements where source_table='practice_pins'), 0),
    jsonb_build_object('note', 'Unassigned pins are intentionally skipped and recorded in migration_records')
) x
on conflict (migration_id, source_table, destination_table) do update set
  expected_count = excluded.expected_count,
  actual_count = excluded.actual_count,
  failed_count = excluded.failed_count,
  status = excluded.status,
  error_summary = excluded.error_summary,
  metadata = excluded.metadata,
  updated_at = now();
