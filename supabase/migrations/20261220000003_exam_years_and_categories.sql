-- 20261220 — category + year selection for Read CBT Test.
-- Published practice papers are grouped by category (purpose) and year.

alter table public.exams
  add column if not exists year integer check (year between 1980 and 2100);

alter table public.exams drop constraint if exists exams_purpose_check;
alter table public.exams add constraint exams_purpose_check
  check (purpose in (
    'ADMISSION', 'RECRUITMENT', 'PRACTICE', 'GENERIC',
    'WAEC', 'NECO', 'JAMB', 'BECE', 'NABTEB', 'GCE',
    'COMMON_ENTRANCE', 'POST_UTME', 'JOB', 'APTITUDE'
  ));

alter table public.exams drop constraint if exists exams_purpose_target_check;
alter table public.exams add constraint exams_purpose_target_check
  check (
    (purpose = 'RECRUITMENT' and job_opening_id is not null)
    or (purpose <> 'RECRUITMENT' and job_opening_id is null)
  );

-- ─── Admin builder: save category, year and practice papers ───────────────────
create or replace function public.admin_save_exam(p jsonb)
returns public.exams
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.exams;
  v_job public.job_openings;
  v_state public.school_state;
  v_session uuid;
  v_job_id uuid;
  v_purpose text := coalesce(nullif(p ->> 'purpose', ''), 'ADMISSION');
  v_needs_session boolean := v_purpose in ('ADMISSION', 'RECRUITMENT');
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER');

  if v_purpose = 'RECRUITMENT' then
    v_job_id := nullif(p ->> 'job_opening_id', '')::uuid;
    if v_job_id is null then
      raise exception 'Choose the vacancy this test is for.';
    end if;

    select * into v_job from public.job_openings where id = v_job_id;
    if v_job.id is null then
      raise exception 'Vacancy not found.';
    end if;
    if not public.has_role('SUPER_ADMIN') and v_job.school_id <> public.my_school_id() then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  elsif v_needs_session then
    if public.my_school_id() is not null then
      select * into v_state from public.school_state where school_id = public.my_school_id();
      v_session := v_state.current_session_id;
    end if;
    v_session := coalesce(nullif(p ->> 'session_id', '')::uuid, v_session);

    if v_session is null then
      raise exception 'No session is configured.';
    end if;
  end if;

  if nullif(p ->> 'id', '') is not null then
    update public.exams set
      title = coalesce(nullif(p ->> 'title', ''), title),
      subject = coalesce(nullif(p ->> 'subject', ''), subject),
      purpose = v_purpose,
      year = (p ->> 'year')::integer,
      job_opening_id = case when v_purpose = 'RECRUITMENT' then v_job_id else null end,
      class_level = case
        when v_purpose = 'RECRUITMENT' then null
        when p ? 'class_level' then nullif(p ->> 'class_level', '')
        else class_level
      end,
      duration = coalesce((p ->> 'duration')::integer, duration),
      total_marks = coalesce((p ->> 'total_marks')::numeric, total_marks),
      pass_mark = coalesce((p ->> 'pass_mark')::numeric, pass_mark),
      questions = coalesce((p -> 'questions')::jsonb, questions),
      status = coalesce(p ->> 'status', status),
      session_id = case
        when v_purpose = 'RECRUITMENT' then null
        when v_needs_session then coalesce(v_session, session_id)
        else null
      end,
      updated_at = now()
    where id = (p ->> 'id')::uuid
    returning * into v;
  else
    insert into public.exams (
      title, subject, purpose, year, job_opening_id, class_level, duration,
      total_marks, pass_mark, questions, status, session_id, created_by
    )
    values (
      nullif(p ->> 'title', ''),
      nullif(p ->> 'subject', ''),
      v_purpose,
      (p ->> 'year')::integer,
      case when v_purpose = 'RECRUITMENT' then v_job_id else null end,
      case when v_purpose = 'RECRUITMENT' then null else nullif(p ->> 'class_level', '') end,
      coalesce((p ->> 'duration')::integer, 45),
      coalesce((p ->> 'total_marks')::numeric, 100),
      coalesce((p ->> 'pass_mark')::numeric, 50),
      coalesce((p -> 'questions')::jsonb, '[]'::jsonb),
      coalesce(p ->> 'status', 'Draft'),
      case when v_needs_session then v_session else null end,
      auth.uid()
    )
    returning * into v;
  end if;

  return v;
end;
$$;

-- ─── Candidate list: grouped by category and year ────────────────────────────
create or replace function public.practice_tests()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'subject', e.subject,
      'category', e.purpose,
      'year', e.year,
      'class_level', e.class_level,
      'duration', e.duration,
      'questions', jsonb_array_length(e.questions),
      'attempts', (
        select count(*) from public.practice_attempts a
        where a.exam_id = e.id and a.profile_id = auth.uid()
      ),
      'best_score', (
        select max(a.score) from public.practice_attempts a
        where a.exam_id = e.id and a.profile_id = auth.uid()
      )
    ) order by e.purpose, e.year desc nulls last, e.created_at, e.title)
    from public.exams e
    where e.status = 'Published'
      and e.purpose not in ('ADMISSION', 'RECRUITMENT')
  ), '[]'::jsonb);
end;
$$;

-- ─── Start: return category/year with the safe question payload ──────────────
create or replace function public.start_practice_test(p_exam uuid, p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_exam      public.exams;
  v_pin       public.practice_pins;
  v_attempt   public.practice_attempts;
  v_hash      text;
  v_questions jsonb;
begin
  if auth.uid() is null then
    raise exception 'Please sign in before starting a practice test.' using errcode = '42501';
  end if;

  v_hash := encode(
    extensions.digest(upper(btrim(coalesce(p_code, ''))) || 'CBTPRACTICE_PIN_V1', 'sha256'),
    'hex'
  );

  select * into v_exam
    from public.exams
   where id = p_exam
     and status = 'Published'
     and purpose not in ('ADMISSION', 'RECRUITMENT');

  if v_exam.id is null then
    raise exception 'This practice test is not available.' using errcode = 'P0002';
  end if;

  select * into v_pin
    from public.practice_pins
   where code_hash = v_hash
     and revoked_at is null
     and used_at is null
   limit 1;

  if v_pin.id is null or (v_pin.assigned_to is not null and v_pin.assigned_to <> auth.uid()) then
    raise exception 'That PIN/token is invalid or has expired.' using errcode = '22023';
  end if;

  select * into v_attempt
    from public.practice_attempts
   where profile_id = auth.uid()
     and exam_id = p_exam
     and submitted_at is null
   order by started_at desc
   limit 1;

  if v_attempt.id is null then
    insert into public.practice_attempts (profile_id, exam_id, pin_hash)
    values (auth.uid(), p_exam, v_hash)
    returning * into v_attempt;
  end if;

  select jsonb_agg(jsonb_build_object(
    'id', q.value ->> 'id',
    'text', q.value ->> 'text',
    'options', q.value -> 'options'
  ) order by q.ord)
    into v_questions
    from jsonb_array_elements(v_exam.questions) with ordinality as q(value, ord);

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'title', v_exam.title,
    'subject', v_exam.subject,
    'category', v_exam.purpose,
    'year', v_exam.year,
    'duration', v_exam.duration,
    'started_at', v_attempt.started_at,
    'answers', coalesce(v_attempt.answers, '{}'::jsonb),
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

-- ─── Starter papers by category/year (replace with real past questions) ──────
update public.exams
   set title = 'WAEC Past-Question Practice 2024',
       purpose = 'WAEC',
       year = 2024
 where title = 'Practice CBT Test 1';

update public.exams
   set title = 'JAMB Past-Question Practice 2024',
       purpose = 'JAMB',
       year = 2024
 where title = 'Practice CBT Test 2';

with wanted(category, year, title, subject, template_title) as (
  values
    ('WAEC', 2023, 'WAEC Past-Question Practice 2023', 'English & General Studies', 'WAEC Past-Question Practice 2024'),
    ('NECO', 2024, 'NECO Past-Question Practice 2024', 'English & General Studies', 'WAEC Past-Question Practice 2024'),
    ('NECO', 2023, 'NECO Past-Question Practice 2023', 'English & General Studies', 'WAEC Past-Question Practice 2024'),
    ('JAMB', 2025, 'JAMB Past-Question Practice 2025', 'Use of English / General', 'JAMB Past-Question Practice 2024'),
    ('BECE', 2024, 'BECE Past-Question Practice 2024', 'English & General Studies', 'WAEC Past-Question Practice 2024'),
    ('BECE', 2023, 'BECE Past-Question Practice 2023', 'English & General Studies', 'WAEC Past-Question Practice 2024'),
    ('NABTEB', 2024, 'NABTEB Past-Question Practice 2024', 'General Subjects', 'WAEC Past-Question Practice 2024'),
    ('NABTEB', 2023, 'NABTEB Past-Question Practice 2023', 'General Subjects', 'WAEC Past-Question Practice 2024'),
    ('GCE', 2024, 'GCE Past-Question Practice 2024', 'General Subjects', 'WAEC Past-Question Practice 2024'),
    ('GCE', 2023, 'GCE Past-Question Practice 2023', 'General Subjects', 'WAEC Past-Question Practice 2024'),
    ('COMMON_ENTRANCE', 2024, 'Common Entrance Practice 2024', 'Maths / English / General', 'WAEC Past-Question Practice 2024'),
    ('COMMON_ENTRANCE', 2023, 'Common Entrance Practice 2023', 'Maths / English / General', 'WAEC Past-Question Practice 2024'),
    ('POST_UTME', 2025, 'Post-UTME Practice 2025', 'General Knowledge', 'JAMB Past-Question Practice 2024'),
    ('POST_UTME', 2024, 'Post-UTME Practice 2024', 'General Knowledge', 'JAMB Past-Question Practice 2024'),
    ('JOB', 2024, 'Job Aptitude Practice 2024', 'Numerical & Verbal Reasoning', 'JAMB Past-Question Practice 2024'),
    ('JOB', 2023, 'Job Aptitude Practice 2023', 'Numerical & Verbal Reasoning', 'JAMB Past-Question Practice 2024')
)
insert into public.exams (title, subject, purpose, year, duration, total_marks, pass_mark, status, questions)
select w.title, w.subject, w.category, w.year, t.duration, t.total_marks, t.pass_mark, 'Published', t.questions
  from wanted w
  join public.exams t on t.title = w.template_title
 where not exists (select 1 from public.exams e where e.title = w.title);

revoke all on function public.admin_save_exam(jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_exam(jsonb) to authenticated;
