-- Stage 1 question-bank backfill verification (read-only).

select
  (select count(*) from public.exams) as exams_total,
  (select count(*) from public.question_banks where source_table='exams' and source_version='legacy-json-v1') as banks_backfilled,
  (select coalesce(sum(jsonb_array_length(coalesce(questions,'[]'::jsonb))),0) from public.exams) as legacy_questions_total,
  (select count(*) from public.questions q join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1') as normalized_questions_total,
  (select coalesce(sum(jsonb_array_length(case when jsonb_typeof(q.value->'options')='array' then q.value->'options' else '[]'::jsonb end)),0) from public.exams e, jsonb_array_elements(coalesce(e.questions,'[]'::jsonb)) q(value)) as legacy_options_total,
  (select count(*) from public.question_options qo join public.questions q on q.id=qo.question_id join public.question_banks b on b.id=q.bank_id where b.source_table='exams' and b.source_version='legacy-json-v1') as normalized_options_total;

select migration_id, source_table, destination_table, expected_count, actual_count, failed_count, status, error_summary
from public.migration_reconciliations
where migration_id='20261221000005_stage1_backfill_question_bank_from_exams'
order by destination_table;

-- Questions with missing or multiple correct options (should be zero rows)
select q.id, q.bank_id, count(*) filter (where qo.is_correct) as correct_count
from public.questions q
left join public.question_options qo on qo.question_id=q.id
join public.question_banks b on b.id=q.bank_id
where b.source_table='exams' and b.source_version='legacy-json-v1'
group by q.id, q.bank_id
having count(*) filter (where qo.is_correct) <> 1;
