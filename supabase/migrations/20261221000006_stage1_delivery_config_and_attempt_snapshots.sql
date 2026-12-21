-- Stage 1 delivery-config mapping + immutable exam-attempt snapshot foundation.
-- Additive/idempotent. NO destructive DDL. No source-table mutations.
-- Depends on: 20261221000001_stage1_reference_tenancy.sql
--             20261221000005_stage1_backfill_question_bank_from_exams.sql (for bank mapping)

-- ─── Delivery config mapping (legacy exam -> normalized bank) ─────────────
insert into public.exam_delivery_configs (
  exam_id, bank_id, version, delivery_mode, config, immutable_hash, status, created_at
)
select
  e.id as exam_id,
  qb.id as bank_id,
  1 as version,
  'LEGACY_JSON' as delivery_mode,
  jsonb_build_object(
    'source', 'legacy_exams_questions_json',
    'question_count', jsonb_array_length(coalesce(e.questions, '[]'::jsonb)),
    'duration', e.duration,
    'total_marks', e.total_marks,
    'pass_mark', e.pass_mark,
    'purpose', e.purpose,
    'year', e.year
  ) as config,
  md5(
    coalesce(e.questions::text, '[]')
    || '|' || coalesce(e.duration::text, '')
    || '|' || coalesce(e.total_marks::text, '')
    || '|' || coalesce(e.pass_mark::text, '')
  ) as immutable_hash,
  case when upper(coalesce(e.status, '')) = 'PUBLISHED' then 'PUBLISHED' else 'DRAFT' end as status,
  coalesce(e.created_at, now()) as created_at
from public.exams e
left join public.question_banks qb
  on qb.source_table = 'exams'
 and qb.source_id = e.id::text
 and qb.source_version = 'legacy-json-v1'
on conflict (exam_id, version) do update set
  bank_id = coalesce(public.exam_delivery_configs.bank_id, excluded.bank_id),
  config = excluded.config,
  immutable_hash = excluded.immutable_hash,
  status = excluded.status;

insert into public.migration_records (
  migration_id, source_table, source_id, destination_table, destination_id, status, metadata
)
select
  '20261221000006_stage1_delivery_config_and_attempt_snapshots',
  'exams',
  e.id::text,
  'exam_delivery_configs',
  dc.id,
  'APPLIED',
  jsonb_build_object('exam_id', e.id, 'bank_id', dc.bank_id, 'delivery_mode', dc.delivery_mode)
from public.exams e
join public.exam_delivery_configs dc
  on dc.exam_id = e.id and dc.version = 1
on conflict (migration_id, source_table, source_id, destination_table) do update set
  destination_id = excluded.destination_id,
  status = excluded.status,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Immutable attempt snapshot foundation (exam_attempts) ────────────────
-- Captures attempt metadata + ordered question/option snapshot + answer snapshot.
-- Answer keys are stored only inside immutable snapshot table (RLS revoked; no direct grants).
insert into public.exam_attempt_snapshots (
  attempt_id, source_table, source_id, question_bank_id, delivery_config_id, snapshot, created_at
)
select
  a.id as attempt_id,
  'exam_attempts' as source_table,
  a.id::text as source_id,
  dc.bank_id as question_bank_id,
  dc.id as delivery_config_id,
  jsonb_build_object(
    'snapshot_version', 1,
    'captured_at', now(),
    'attempt', jsonb_build_object(
      'id', a.id,
      'exam_id', a.exam_id,
      'application_id', a.application_id,
      'job_application_id', a.job_application_id,
      'profile_id', a.profile_id,
      'started_at', a.started_at,
      'submitted_at', a.submitted_at,
      'status', a.status,
      'score', a.score,
      'total', a.total,
      'answers', coalesce(a.answers, '{}'::jsonb),
      'question_order', coalesce(a.question_order, '[]'::jsonb),
      'option_order', coalesce(a.option_order, '{}'::jsonb)
    ),
    'exam', jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'subject', e.subject,
      'purpose', e.purpose,
      'year', e.year,
      'duration', e.duration,
      'total_marks', e.total_marks,
      'pass_mark', e.pass_mark,
      'status', e.status
    ),
    'delivery_config', jsonb_build_object(
      'id', dc.id,
      'version', dc.version,
      'delivery_mode', dc.delivery_mode,
      'immutable_hash', dc.immutable_hash
    ),
    'questions', coalesce((
      select jsonb_agg(qsnap order by qsnap.ordinal)
      from (
        select jsonb_build_object(
          'question_id', q.id,
          'source_key', q.source_key,
          'ordinal', q.ordinal,
          'prompt', q.prompt,
          'marks', q.marks,
          'options', coalesce((
            select jsonb_agg(jsonb_build_object(
              'option_id', qo.id,
              'ordinal', qo.ordinal,
              'content', qo.content,
              'is_correct', qo.is_correct
            ) order by qo.ordinal)
            from public.question_options qo
            where qo.question_id = q.id
          ), '[]'::jsonb)
        ) as qsnap,
        q.ordinal
        from public.questions q
        where q.bank_id = dc.bank_id
      ) s
    ), coalesce(e.questions, '[]'::jsonb))
  ) as snapshot,
  coalesce(a.started_at, now()) as created_at
from public.exam_attempts a
join public.exams e on e.id = a.exam_id
left join public.exam_delivery_configs dc
  on dc.exam_id = a.exam_id and dc.version = 1
on conflict (source_table, source_id) do nothing;

insert into public.migration_records (
  migration_id, source_table, source_id, destination_table, destination_id, status, metadata
)
select
  '20261221000006_stage1_delivery_config_and_attempt_snapshots',
  'exam_attempts',
  a.id::text,
  'exam_attempt_snapshots',
  s.id,
  'APPLIED',
  jsonb_build_object('attempt_id', a.id, 'exam_id', a.exam_id, 'delivery_config_id', s.delivery_config_id)
from public.exam_attempts a
join public.exam_attempt_snapshots s
  on s.source_table = 'exam_attempts' and s.source_id = a.id::text
on conflict (migration_id, source_table, source_id, destination_table) do update set
  destination_id = excluded.destination_id,
  status = excluded.status,
  metadata = excluded.metadata,
  updated_at = now();

-- ─── Reconciliation ───────────────────────────────────────────────────────
insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary, metadata
)
select
  '20261221000006_stage1_delivery_config_and_attempt_snapshots',
  'exams',
  'exam_delivery_configs',
  (select count(*) from public.exams),
  (select count(*) from public.exam_delivery_configs where version = 1),
  greatest((select count(*) from public.exams) - (select count(*) from public.exam_delivery_configs where version = 1), 0),
  case when (select count(*) from public.exams) = (select count(*) from public.exam_delivery_configs where version = 1) then 'COMPLETE' else 'FAILED' end,
  case when (select count(*) from public.exams) = (select count(*) from public.exam_delivery_configs where version = 1) then null else 'delivery config count mismatch' end,
  jsonb_build_object('version', 1)
on conflict (migration_id, source_table, destination_table) do update set
  expected_count=excluded.expected_count, actual_count=excluded.actual_count, failed_count=excluded.failed_count,
  status=excluded.status, error_summary=excluded.error_summary, metadata=excluded.metadata, updated_at=now();

insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary, metadata
)
select
  '20261221000006_stage1_delivery_config_and_attempt_snapshots',
  'exam_attempts',
  'exam_attempt_snapshots',
  (select count(*) from public.exam_attempts),
  (select count(*) from public.exam_attempt_snapshots where source_table='exam_attempts'),
  greatest((select count(*) from public.exam_attempts) - (select count(*) from public.exam_attempt_snapshots where source_table='exam_attempts'), 0),
  case when (select count(*) from public.exam_attempts) = (select count(*) from public.exam_attempt_snapshots where source_table='exam_attempts') then 'COMPLETE' else 'FAILED' end,
  case when (select count(*) from public.exam_attempts) = (select count(*) from public.exam_attempt_snapshots where source_table='exam_attempts') then null else 'attempt snapshot count mismatch' end,
  jsonb_build_object('source_table', 'exam_attempts')
on conflict (migration_id, source_table, destination_table) do update set
  expected_count=excluded.expected_count, actual_count=excluded.actual_count, failed_count=excluded.failed_count,
  status=excluded.status, error_summary=excluded.error_summary, metadata=excluded.metadata, updated_at=now();
