-- Stage 1 Question-bank backfill from legacy exams.questions JSONB.
-- Additive/idempotent. NO destructive DDL. No updates/deletes on source tables.
-- Preserves legacy exam records; creates normalized bank/question/option rows.

-- Ensure subjects exist for distinct exam subjects (idempotent).
insert into public.subjects (code, name, category_code, active)
select distinct
  left(
    'SUBJ_' || upper(regexp_replace(coalesce(nullif(trim(e.subject), ''), 'GENERAL'), '[^A-Za-z0-9]+', '_', 'g')),
    60
  ) as code,
  coalesce(nullif(trim(e.subject), ''), 'General') as name,
  case when c.code is not null then e.purpose else null end as category_code,
  true
from public.exams e
left join public.exam_categories c on c.code = e.purpose
where coalesce(nullif(trim(e.subject), ''), '') <> ''
on conflict (code) do update set
  name = excluded.name,
  category_code = coalesce(public.subjects.category_code, excluded.category_code),
  active = true,
  updated_at = now();

do $$
declare
  v_exam record;
  v_bank_id uuid;
  v_question_id uuid;
  v_subject_id uuid;
  v_school_id uuid;
  v_q record;
  v_opt record;
  v_expected_questions int;
  v_expected_options int;
  v_actual_questions int;
  v_actual_options int;
  v_has_correct boolean;
begin
  for v_exam in
    select e.*, s.school_id as session_school_id, j.school_id as job_school_id
    from public.exams e
    left join public.sessions s on s.id = e.session_id
    left join public.job_openings j on j.id = e.job_opening_id
    order by e.created_at, e.id
  loop
    v_school_id := coalesce(v_exam.session_school_id, v_exam.job_school_id);
    select sub.id into v_subject_id
    from public.subjects sub
    where sub.code = left(
      'SUBJ_' || upper(regexp_replace(coalesce(nullif(trim(v_exam.subject), ''), 'GENERAL'), '[^A-Za-z0-9]+', '_', 'g')),
      60
    )
    limit 1;

    insert into public.question_banks (
      school_id, owner_user_id, category_code, subject_id, year, title,
      status, version, source_table, source_id, source_version, checksum, created_at, updated_at
    )
    values (
      v_school_id,
      v_exam.created_by,
      case when exists (select 1 from public.exam_categories c where c.code = v_exam.purpose) then v_exam.purpose else null end,
      v_subject_id,
      v_exam.year,
      coalesce(nullif(trim(v_exam.title), ''), 'Imported Exam'),
      case when upper(coalesce(v_exam.status, '')) = 'PUBLISHED' then 'PUBLISHED' else 'DRAFT' end,
      1,
      'exams',
      v_exam.id::text,
      'legacy-json-v1',
      md5(v_exam.questions::text),
      coalesce(v_exam.created_at, now()),
      now()
    )
    on conflict (source_table, source_id, source_version) do update set
      title = excluded.title,
      status = excluded.status,
      school_id = coalesce(public.question_banks.school_id, excluded.school_id),
      owner_user_id = coalesce(public.question_banks.owner_user_id, excluded.owner_user_id),
      category_code = coalesce(public.question_banks.category_code, excluded.category_code),
      subject_id = coalesce(public.question_banks.subject_id, excluded.subject_id),
      year = coalesce(public.question_banks.year, excluded.year),
      checksum = excluded.checksum,
      updated_at = now()
    returning id into v_bank_id;

    for v_q in
      select
        (q.ordinality - 1)::int as ordinal,
        q.value as qjson,
        coalesce(nullif(q.value->>'id',''), 'q_' || q.ordinality::text) as source_key,
        coalesce(nullif(q.value->>'text',''), '') as prompt,
        case when jsonb_typeof(q.value->'correctOption') = 'number' then (q.value->>'correctOption')::int else null end as correct_option
      from jsonb_array_elements(coalesce(v_exam.questions, '[]'::jsonb)) with ordinality as q(value, ordinality)
    loop
      if v_q.prompt = '' then
        insert into public.migration_records (
          migration_id, source_table, source_id, destination_table, destination_id, status, error, metadata
        ) values (
          '20261221000005_stage1_backfill_question_bank_from_exams',
          'exams.questions',
          v_exam.id::text || '#q' || v_q.ordinal::text,
          'questions',
          v_bank_id,
          'SKIPPED',
          'blank question prompt',
          jsonb_build_object('exam_id', v_exam.id, 'ordinal', v_q.ordinal)
        )
        on conflict (migration_id, source_table, source_id, destination_table) do update
          set status=excluded.status, error=excluded.error, metadata=excluded.metadata, updated_at=now();
        continue;
      end if;

      insert into public.questions (
        bank_id, source_key, prompt, marks, ordinal, status, metadata, created_at, updated_at
      )
      values (
        v_bank_id,
        v_q.source_key,
        v_q.prompt,
        case when jsonb_array_length(coalesce(v_exam.questions,'[]'::jsonb)) > 0
          then round((coalesce(v_exam.total_marks, 0)::numeric / jsonb_array_length(coalesce(v_exam.questions,'[]'::jsonb))), 2)
          else 1 end,
        v_q.ordinal,
        case when upper(coalesce(v_exam.status, '')) = 'PUBLISHED' then 'PUBLISHED' else 'DRAFT' end,
        jsonb_build_object('legacy_exam_id', v_exam.id, 'legacy_ordinal', v_q.ordinal),
        coalesce(v_exam.created_at, now()),
        now()
      )
      on conflict (bank_id, source_key) do update set
        prompt = excluded.prompt,
        marks = excluded.marks,
        ordinal = excluded.ordinal,
        status = excluded.status,
        metadata = excluded.metadata,
        updated_at = now()
      returning id into v_question_id;

      insert into public.migration_records (
        migration_id, source_table, source_id, destination_table, destination_id, status, metadata
      ) values (
        '20261221000005_stage1_backfill_question_bank_from_exams',
        'exams.questions',
        v_exam.id::text || '#' || v_q.source_key,
        'questions',
        v_question_id,
        'APPLIED',
        jsonb_build_object('exam_id', v_exam.id, 'bank_id', v_bank_id, 'ordinal', v_q.ordinal)
      )
      on conflict (migration_id, source_table, source_id, destination_table) do update
        set destination_id=excluded.destination_id, status=excluded.status, metadata=excluded.metadata, updated_at=now();

      v_has_correct := false;
      for v_opt in
        select (o.ordinality - 1)::int as ordinal, o.value as optval
        from jsonb_array_elements(
          case when jsonb_typeof(v_q.qjson->'options')='array' then v_q.qjson->'options' else '[]'::jsonb end
        ) with ordinality as o(value, ordinality)
      loop
        insert into public.question_options (question_id, ordinal, content, is_correct, metadata)
        values (
          v_question_id,
          v_opt.ordinal,
          case when jsonb_typeof(v_opt.optval)='string' then trim(both '"' from v_opt.optval::text) else v_opt.optval::text end,
          (v_q.correct_option is not null and v_opt.ordinal = v_q.correct_option),
          jsonb_build_object('legacy_exam_id', v_exam.id, 'legacy_question_key', v_q.source_key)
        )
        on conflict (question_id, ordinal) do update set
          content = excluded.content,
          is_correct = excluded.is_correct,
          metadata = excluded.metadata;
        if v_q.correct_option is not null and v_opt.ordinal = v_q.correct_option then
          v_has_correct := true;
        end if;
      end loop;

      if not coalesce(v_has_correct, false) then
        insert into public.migration_records (
          migration_id, source_table, source_id, destination_table, destination_id, status, error, metadata
        ) values (
          '20261221000005_stage1_backfill_question_bank_from_exams',
          'exams.questions',
          v_exam.id::text || '#' || v_q.source_key || '#correctness',
          'question_options',
          v_question_id,
          'FAILED',
          'no correct option mapped from legacy correctOption',
          jsonb_build_object('exam_id', v_exam.id, 'question_id', v_question_id, 'correct_option', v_q.correct_option)
        )
        on conflict (migration_id, source_table, source_id, destination_table) do update
          set status=excluded.status, error=excluded.error, metadata=excluded.metadata, updated_at=now();
      end if;
    end loop;

    select count(*) into v_expected_questions
    from jsonb_array_elements(coalesce(v_exam.questions,'[]'::jsonb));
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(q.value->'options')='array' then q.value->'options' else '[]'::jsonb end)),0) into v_expected_options
    from jsonb_array_elements(coalesce(v_exam.questions,'[]'::jsonb)) q(value);
    select count(*) into v_actual_questions from public.questions where bank_id = v_bank_id;
    select count(*) into v_actual_options from public.question_options qo join public.questions qq on qq.id=qo.question_id where qq.bank_id = v_bank_id;

    insert into public.migration_records (
      migration_id, source_table, source_id, destination_table, destination_id, status, error, metadata
    ) values (
      '20261221000005_stage1_backfill_question_bank_from_exams',
      'exams',
      v_exam.id::text,
      'question_banks',
      v_bank_id,
      case when v_actual_questions = v_expected_questions and v_actual_options = v_expected_options then 'APPLIED' else 'FAILED' end,
      case when v_actual_questions = v_expected_questions and v_actual_options = v_expected_options then null else 'question/option count mismatch' end,
      jsonb_build_object('expected_questions', v_expected_questions, 'actual_questions', v_actual_questions, 'expected_options', v_expected_options, 'actual_options', v_actual_options)
    )
    on conflict (migration_id, source_table, source_id, destination_table) do update
      set destination_id=excluded.destination_id, status=excluded.status, error=excluded.error, metadata=excluded.metadata, updated_at=now();
  end loop;
end $$;

insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary, metadata
)
select
  '20261221000005_stage1_backfill_question_bank_from_exams',
  'exams',
  'question_banks',
  (select count(*) from public.exams),
  (select count(*) from public.question_banks where source_table='exams' and source_version='legacy-json-v1'),
  greatest((select count(*) from public.exams) - (select count(*) from public.question_banks where source_table='exams' and source_version='legacy-json-v1'), 0),
  case when (select count(*) from public.exams) = (select count(*) from public.question_banks where source_table='exams' and source_version='legacy-json-v1') then 'COMPLETE' else 'FAILED' end,
  case when (select count(*) from public.exams) = (select count(*) from public.question_banks where source_table='exams' and source_version='legacy-json-v1') then null else 'bank count mismatch' end,
  jsonb_build_object('source_version','legacy-json-v1')
on conflict (migration_id, source_table, destination_table) do update set
  expected_count=excluded.expected_count, actual_count=excluded.actual_count, failed_count=excluded.failed_count,
  status=excluded.status, error_summary=excluded.error_summary, metadata=excluded.metadata, updated_at=now();

insert into public.migration_reconciliations (
  migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary, metadata
)
select
  '20261221000005_stage1_backfill_question_bank_from_exams',
  'exams.questions_json',
  'questions',
  (select coalesce(sum(jsonb_array_length(coalesce(questions,'[]'::jsonb))),0) from public.exams),
  (select count(*) from public.questions q join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1'),
  greatest((select coalesce(sum(jsonb_array_length(coalesce(questions,'[]'::jsonb))),0) from public.exams) - (select count(*) from public.questions q join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1'), 0),
  case when (select coalesce(sum(jsonb_array_length(coalesce(questions,'[]'::jsonb))),0) from public.exams) = (select count(*) from public.questions q join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1') then 'COMPLETE' else 'FAILED' end,
  case when (select coalesce(sum(jsonb_array_length(coalesce(questions,'[]'::jsonb))),0) from public.exams) = (select count(*) from public.questions q join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1') then null else 'question count mismatch' end,
  jsonb_build_object('source_version','legacy-json-v1')
on conflict (migration_id, source_table, destination_table) do update set
  expected_count=excluded.expected_count, actual_count=excluded.actual_count, failed_count=excluded.failed_count,
  status=excluded.status, error_summary=excluded.error_summary, metadata=excluded.metadata, updated_at=now();
