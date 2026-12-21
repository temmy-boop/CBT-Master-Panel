-- Stage 1 entitlement reconciliation from existing payment/PIN/subscription history.
-- Additive/idempotent. NO destructive DDL. NO source-table mutations.
-- Depends on: 20261221000001_stage1_reference_tenancy.sql
--             20261221000003_stage1_backfill_legacy_sources.sql (practice_pins)
--
-- Preserves all payment, subscription, PIN, receipt and donation history.
-- Only inserts/updates rows in Stage 1 entitlement + migration ledger tables.

-- ─── Practice PIN orders -> PRACTICE_PIN entitlements ───────────────────────
insert into public.entitlements (
  profile_id, school_id, entitlement_type, source_table, source_id,
  status, granted_at, expires_at, consumed_at, metadata
)
select
  coalesce(pin.assigned_to, usr.id) as profile_id,
  null::uuid as school_id,
  'PRACTICE_PIN' as entitlement_type,
  'practice_pin_orders' as source_table,
  ord.id::text as source_id,
  case
    when pin.revoked_at is not null then 'REVOKED'
    when pin.used_at is not null then 'CONSUMED'
    else 'ACTIVE'
  end as status,
  coalesce(ord.paid_at, ord.created_at, now()) as granted_at,
  null::timestamptz as expires_at,
  pin.used_at as consumed_at,
  jsonb_build_object(
    'reference', ord.reference,
    'amount', ord.amount,
    'order_status', ord.status,
    'pin_id', ord.pin_id,
    'email', ord.email,
    'reconciled_from', 'practice_pin_orders'
  ) as metadata
from public.practice_pin_orders ord
left join public.practice_pins pin on pin.id = ord.pin_id
left join auth.users usr
  on lower(btrim(coalesce(usr.email, ''))) = lower(btrim(coalesce(ord.email, '')))
where upper(coalesce(ord.status, '')) = 'PAID'
  and coalesce(pin.assigned_to, usr.id) is not null
on conflict (source_table, source_id) do update set
  profile_id = excluded.profile_id,
  status = excluded.status,
  granted_at = excluded.granted_at,
  consumed_at = excluded.consumed_at,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Paid admission/application payments -> EXAM_ACCESS / MANUAL ───────────
insert into public.entitlements (
  profile_id, school_id, entitlement_type, source_table, source_id,
  status, granted_at, expires_at, consumed_at, metadata
)
select
  pmt.payer_profile_id as profile_id,
  pmt.school_id as school_id,
  case pmt.purpose::text
    when 'PIN' then 'EXAM_ACCESS'
    when 'APPLICATION' then 'EXAM_ACCESS'
    when 'ACCEPTANCE' then 'EXAM_ACCESS'
    when 'TUITION' then 'MANUAL'
    when 'LEVY' then 'MANUAL'
    else 'MANUAL'
  end as entitlement_type,
  'payments' as source_table,
  pmt.id::text as source_id,
  'ACTIVE' as status,
  coalesce(pmt.paid_at, pmt.created_at, now()) as granted_at,
  null::timestamptz as expires_at,
  null::timestamptz as consumed_at,
  jsonb_build_object(
    'reference', pmt.reference,
    'purpose', pmt.purpose::text,
    'amount_expected', pmt.amount_expected,
    'amount_received', pmt.amount_received,
    'application_id', pmt.application_id,
    'student_id', pmt.student_id,
    'channel', pmt.channel,
    'reconciled_from', 'payments'
  ) as metadata
from public.payments pmt
where pmt.status = 'PAID'
  and pmt.payer_profile_id is not null
on conflict (source_table, source_id) do update set
  profile_id = excluded.profile_id,
  school_id = excluded.school_id,
  entitlement_type = excluded.entitlement_type,
  status = excluded.status,
  granted_at = excluded.granted_at,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Paid school subscriptions -> SUBSCRIPTION entitlements ────────────────
-- Owner is the earliest-created school ADMIN/SUPER_ADMIN profile. If a school
-- has no such profile, the row is intentionally not backfilled and is reported
-- as a mismatch in the reconciliation row below.
insert into public.entitlements (
  profile_id, school_id, entitlement_type, source_table, source_id,
  status, granted_at, expires_at, consumed_at, metadata
)
select
  owner.id as profile_id,
  sub.school_id as school_id,
  'SUBSCRIPTION' as entitlement_type,
  'school_subscriptions' as source_table,
  sub.id::text as source_id,
  case
    when sub.expires_at is not null and sub.expires_at <= now() then 'EXPIRED'
    when upper(coalesce(sub.status, '')) = 'PAID' then 'ACTIVE'
    else 'REVOKED'
  end as status,
  coalesce(sub.starts_at, sub.created_at, now()) as granted_at,
  sub.expires_at as expires_at,
  null::timestamptz as consumed_at,
  jsonb_build_object(
    'reference', sub.reference,
    'amount', sub.amount,
    'subscription_status', sub.status,
    'plan_id', sub.plan_id,
    'reconciled_from', 'school_subscriptions'
  ) as metadata
from public.school_subscriptions sub
cross join lateral (
  select pr.id
  from public.profiles pr
  where pr.school_id = sub.school_id
    and pr.role in ('ADMIN', 'SUPER_ADMIN')
  order by pr.created_at, pr.id
  limit 1
) owner
where upper(coalesce(sub.status, '')) = 'PAID'
on conflict (source_table, source_id) do update set
  profile_id = excluded.profile_id,
  school_id = excluded.school_id,
  status = excluded.status,
  granted_at = excluded.granted_at,
  expires_at = excluded.expires_at,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Migration ledger: per-source rows ─────────────────────────────────────
insert into public.migration_records (
  migration_id, source_table, source_id, destination_table, destination_id,
  status, metadata
)
select
  '20261221000008_stage1_entitlement_payment_reconciliation',
  ent.source_table,
  ent.source_id,
  'entitlements',
  ent.id,
  'APPLIED',
  ent.metadata
from public.entitlements ent
where ent.source_table in ('practice_pin_orders', 'payments', 'school_subscriptions')
on conflict (migration_id, source_table, source_id, destination_table) do update set
  destination_id = excluded.destination_id,
  status = excluded.status,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Migration ledger: reconciliation rows ─────────────────────────────────
insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count,
  failed_count, status, error_summary, metadata
)
select
  '20261221000008_stage1_entitlement_payment_reconciliation',
  'practice_pin_orders',
  'entitlements',
  (select count(*) from public.practice_pin_orders
    where upper(coalesce(status, '')) = 'PAID'),
  (select count(*) from public.entitlements
    where source_table = 'practice_pin_orders'),
  greatest(
    (select count(*) from public.practice_pin_orders
       where upper(coalesce(status, '')) = 'PAID')
    - (select count(*) from public.entitlements
        where source_table = 'practice_pin_orders'),
    0
  ),
  case
    when (select count(*) from public.practice_pin_orders
            where upper(coalesce(status, '')) = 'PAID')
       = (select count(*) from public.entitlements
            where source_table = 'practice_pin_orders')
      then 'COMPLETE' else 'FAILED'
  end,
  case
    when (select count(*) from public.practice_pin_orders
            where upper(coalesce(status, '')) = 'PAID')
       = (select count(*) from public.entitlements
            where source_table = 'practice_pin_orders')
      then null else 'paid PIN order without matching auth user/profile'
  end,
  jsonb_build_object('entitlement_type', 'PRACTICE_PIN')
on conflict (migration_id, source_table, destination_table) do update set
  expected_count = excluded.expected_count,
  actual_count = excluded.actual_count,
  failed_count = excluded.failed_count,
  status = excluded.status,
  error_summary = excluded.error_summary,
  metadata = excluded.metadata,
  updated_at = now();

insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count,
  failed_count, status, error_summary, metadata
)
select
  '20261221000008_stage1_entitlement_payment_reconciliation',
  'payments',
  'entitlements',
  (select count(*) from public.payments
    where status = 'PAID' and payer_profile_id is not null),
  (select count(*) from public.entitlements where source_table = 'payments'),
  greatest(
    (select count(*) from public.payments
       where status = 'PAID' and payer_profile_id is not null)
    - (select count(*) from public.entitlements where source_table = 'payments'),
    0
  ),
  case
    when (select count(*) from public.payments
            where status = 'PAID' and payer_profile_id is not null)
       = (select count(*) from public.entitlements where source_table = 'payments')
      then 'COMPLETE' else 'FAILED'
  end,
  case
    when (select count(*) from public.payments
            where status = 'PAID' and payer_profile_id is not null)
       = (select count(*) from public.entitlements where source_table = 'payments')
      then null else 'paid payment without payer_profile_id or count mismatch'
  end,
  jsonb_build_object('entitlement_types', jsonb_build_array('EXAM_ACCESS', 'MANUAL'))
on conflict (migration_id, source_table, destination_table) do update set
  expected_count = excluded.expected_count,
  actual_count = excluded.actual_count,
  failed_count = excluded.failed_count,
  status = excluded.status,
  error_summary = excluded.error_summary,
  metadata = excluded.metadata,
  updated_at = now();

insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count,
  failed_count, status, error_summary, metadata
)
select
  '20261221000008_stage1_entitlement_payment_reconciliation',
  'school_subscriptions',
  'entitlements',
  (select count(*) from public.school_subscriptions sub
    where upper(coalesce(sub.status, '')) = 'PAID'
      and exists (
        select 1 from public.profiles pr
        where pr.school_id = sub.school_id
          and pr.role in ('ADMIN', 'SUPER_ADMIN')
      )),
  (select count(*) from public.entitlements
    where source_table = 'school_subscriptions'),
  greatest(
    (select count(*) from public.school_subscriptions sub
       where upper(coalesce(sub.status, '')) = 'PAID'
         and exists (
           select 1 from public.profiles pr
           where pr.school_id = sub.school_id
             and pr.role in ('ADMIN', 'SUPER_ADMIN')
         ))
    - (select count(*) from public.entitlements
        where source_table = 'school_subscriptions'),
    0
  ),
  case
    when (select count(*) from public.school_subscriptions sub
            where upper(coalesce(sub.status, '')) = 'PAID'
              and exists (
                select 1 from public.profiles pr
                where pr.school_id = sub.school_id
                  and pr.role in ('ADMIN', 'SUPER_ADMIN')
              ))
       = (select count(*) from public.entitlements
            where source_table = 'school_subscriptions')
      then 'COMPLETE' else 'FAILED'
  end,
  case
    when (select count(*) from public.school_subscriptions sub
            where upper(coalesce(sub.status, '')) = 'PAID'
              and exists (
                select 1 from public.profiles pr
                where pr.school_id = sub.school_id
                  and pr.role in ('ADMIN', 'SUPER_ADMIN')
              ))
       = (select count(*) from public.entitlements
            where source_table = 'school_subscriptions')
      then null else 'paid subscription without school ADMIN/SUPER_ADMIN profile'
  end,
  jsonb_build_object('entitlement_type', 'SUBSCRIPTION')
on conflict (migration_id, source_table, destination_table) do update set
  expected_count = excluded.expected_count,
  actual_count = excluded.actual_count,
  failed_count = excluded.failed_count,
  status = excluded.status,
  error_summary = excluded.error_summary,
  metadata = excluded.metadata,
  updated_at = now();
