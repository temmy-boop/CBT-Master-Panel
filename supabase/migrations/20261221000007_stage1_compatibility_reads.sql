-- Stage 1 compatibility reads: feature-flag-gated, answer-key-safe snapshot consumers.
-- Additive/idempotent. NO destructive DDL. NO changes to preserved RPC contracts.
-- Depends on: 20261221000001_stage1_reference_tenancy.sql
--             20261221000004_stage1_rls_and_safe_reads.sql
--             20261221000006_stage1_delivery_config_and_attempt_snapshots.sql
--
-- Preserved contracts (UNCHANGED by this file):
--   start_exam(uuid), submit_exam(uuid,jsonb), practice_tests(),
--   start_practice_test(uuid,text), submit_practice_test(uuid,jsonb).
--
-- All new functions are gated by BOTH stage1_compat_reads and
-- stage1_immutable_snapshots. Both flags default to false.

-- ─── Dedicated rollout flag ────────────────────────────────────────────────
insert into public.stage1_feature_flags (name, enabled, config, description)
values (
  'stage1_compat_reads',
  false,
  '{}'::jsonb,
  'Gates additive answer-key-safe snapshot read RPCs. Enable only after Stage 1 reconciliation passes.'
)
on conflict (name) do nothing;

-- ─── Recursive answer-key redaction helper ────────────────────────────────
-- Removes common answer-key field names from any JSONB payload. Used for
-- legacy exams.questions fallback and non-admin audit payloads.
create or replace function public.stage1_redact_answers(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_result jsonb;
  v_key    text;
  v_val    jsonb;
begin
  if p_value is null then
    return null;
  end if;

  case jsonb_typeof(p_value)
    when 'object' then
      v_result := '{}'::jsonb;
      for v_key, v_val in
        select key, value from jsonb_each(p_value)
      loop
        if lower(v_key) not in (
          'correctoption', 'correct_option', 'correct', 'iscorrect', 'is_correct',
          'answerkey', 'answer_key', 'answer', 'answers', 'solution', 'correctanswer'
        ) then
          v_result := v_result || jsonb_build_object(
            v_key, public.stage1_redact_answers(v_val)
          );
        end if;
      end loop;
      return v_result;

    when 'array' then
      select coalesce(
        jsonb_agg(public.stage1_redact_answers(t.item) order by t.ordinal),
        '[]'::jsonb
      )
      into v_result
      from jsonb_array_elements(p_value) with ordinality as t(item, ordinal);
      return v_result;

    else
      return p_value;
  end case;
end;
$$;

-- ─── Delivery-config metadata (no question/answer content) ────────────────
create or replace function public.stage1_exam_snapshot_meta(p_exam uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if not public.stage1_feature_enabled('stage1_compat_reads')
     or not public.stage1_feature_enabled('stage1_immutable_snapshots') then
    raise exception 'Stage 1 compatibility reads are disabled.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'exam_id', e.id,
    'title', e.title,
    'subject', e.subject,
    'purpose', e.purpose,
    'year', e.year,
    'duration', e.duration,
    'total_marks', e.total_marks,
    'pass_mark', e.pass_mark,
    'delivery_config_id', dc.id,
    'version', dc.version,
    'delivery_mode', dc.delivery_mode,
    'immutable_hash', dc.immutable_hash,
    'question_count', jsonb_array_length(coalesce(e.questions, '[]'::jsonb))
  )
  into v_result
  from public.exams e
  join public.exam_delivery_configs dc
    on dc.exam_id = e.id and dc.version = 1
  where e.id = p_exam
    and e.status = 'Published';

  if v_result is null then
    raise exception 'Exam delivery config is not available.' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

-- ─── Candidate-safe question delivery (NO correctness flags/answers) ──────
create or replace function public.stage1_safe_exam_questions(p_exam uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exam   public.exams;
  v_config public.exam_delivery_configs;
  v_questions jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if not public.stage1_feature_enabled('stage1_compat_reads')
     or not public.stage1_feature_enabled('stage1_immutable_snapshots') then
    raise exception 'Stage 1 compatibility reads are disabled.' using errcode = '42501';
  end if;

  select * into v_exam
  from public.exams
  where id = p_exam and status = 'Published';
  if v_exam.id is null then
    raise exception 'This exam is not available.' using errcode = 'P0002';
  end if;

  select * into v_config
  from public.exam_delivery_configs
  where exam_id = p_exam and version = 1;
  if v_config.id is null then
    raise exception 'Exam delivery config is not available.' using errcode = 'P0002';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'question_id', q.id,
      'source_key', q.source_key,
      'ordinal', q.ordinal,
      'prompt', q.prompt,
      'text', q.prompt,
      'marks', q.marks,
      'options', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'option_id', qo.id,
            'ordinal', qo.ordinal,
            'content', qo.content,
            'text', qo.content
          ) order by qo.ordinal
        )
        from public.question_options qo
        where qo.question_id = q.id
      ), '[]'::jsonb)
    ) order by q.ordinal
  )
  into v_questions
  from public.questions q
  where q.bank_id = v_config.bank_id;

  -- Legacy fallback (only if normalized bank has no rows). Always redacted.
  if v_questions is null then
    v_questions := public.stage1_redact_answers(
      coalesce(v_exam.questions, '[]'::jsonb)
    );
  end if;

  return jsonb_build_object(
    'exam_id', v_exam.id,
    'delivery_config_id', v_config.id,
    'version', v_config.version,
    'delivery_mode', v_config.delivery_mode,
    'immutable_hash', v_config.immutable_hash,
    'questions', v_questions
  );
end;
$$;

-- ─── Owner-only attempt receipt (own answers retained, key redacted) ─────
create or replace function public.stage1_my_attempt_receipt(p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt  public.exam_attempts;
  v_snapshot jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if not public.stage1_feature_enabled('stage1_compat_reads')
     or not public.stage1_feature_enabled('stage1_immutable_snapshots') then
    raise exception 'Stage 1 compatibility reads are disabled.' using errcode = '42501';
  end if;

  select * into v_attempt
  from public.exam_attempts
  where id = p_attempt and profile_id = auth.uid();
  if v_attempt.id is null then
    raise exception 'Attempt not found.' using errcode = 'P0002';
  end if;

  select snapshot into v_snapshot
  from public.exam_attempt_snapshots
  where source_table = 'exam_attempts'
    and source_id = p_attempt::text;
  if v_snapshot is null then
    raise exception 'Attempt snapshot is not available.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_attempt.exam_id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'total', v_attempt.total,
    'started_at', v_attempt.started_at,
    'submitted_at', v_attempt.submitted_at,
    -- The candidate's own submitted answers are retained; the key is not.
    'answers', coalesce(v_snapshot->'attempt'->'answers', '{}'::jsonb),
    'question_order', coalesce(v_snapshot->'attempt'->'question_order', '[]'::jsonb),
    'option_order', coalesce(v_snapshot->'attempt'->'option_order', '{}'::jsonb),
    'exam', public.stage1_redact_answers(v_snapshot->'exam'),
    'delivery_config', public.stage1_redact_answers(v_snapshot->'delivery_config'),
    'snapshot_version', v_snapshot->'snapshot_version',
    'captured_at', v_snapshot->'captured_at'
  );
end;
$$;

-- ─── Admin audit metadata (explicitly does NOT return the answer key) ─────
create or replace function public.stage1_admin_snapshot_audit(p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  perform public.require_staff('SUPER_ADMIN', 'ADMIN');
  if not public.stage1_feature_enabled('stage1_compat_reads')
     or not public.stage1_feature_enabled('stage1_immutable_snapshots') then
    raise exception 'Stage 1 compatibility reads are disabled.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'attempt_id', a.id,
    'exam_id', a.exam_id,
    'profile_id', a.profile_id,
    'snapshot_id', s.id,
    'source_id', s.source_id,
    'question_bank_id', s.question_bank_id,
    'delivery_config_id', s.delivery_config_id,
    'immutable_hash', dc.immutable_hash,
    'captured_at', s.snapshot->'captured_at',
    'question_count', jsonb_array_length(coalesce(s.snapshot->'questions', '[]'::jsonb)),
    'answer_key_present', (s.snapshot::text like '%' || 'is_' || 'correct' || '%')
  )
  into v_result
  from public.exam_attempts a
  join public.exam_attempt_snapshots s
    on s.source_table = 'exam_attempts' and s.source_id = a.id::text
  left join public.exam_delivery_configs dc
    on dc.id = s.delivery_config_id
  where a.id = p_attempt;

  if v_result is null then
    raise exception 'Attempt snapshot not found.' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

-- ─── Least-privilege function grants ──────────────────────────────────────
revoke all on function public.stage1_redact_answers(jsonb) from public, anon, authenticated;
revoke all on function public.stage1_exam_snapshot_meta(uuid) from public, anon, authenticated;
revoke all on function public.stage1_safe_exam_questions(uuid) from public, anon, authenticated;
revoke all on function public.stage1_my_attempt_receipt(uuid) from public, anon, authenticated;
revoke all on function public.stage1_admin_snapshot_audit(uuid) from public, anon, authenticated;

grant execute on function public.stage1_exam_snapshot_meta(uuid) to authenticated;
grant execute on function public.stage1_safe_exam_questions(uuid) to authenticated;
grant execute on function public.stage1_my_attempt_receipt(uuid) to authenticated;
grant execute on function public.stage1_admin_snapshot_audit(uuid) to authenticated;
