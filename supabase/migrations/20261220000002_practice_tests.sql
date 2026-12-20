-- 20261220 — PIN-gated Read CBT Test page.
-- Published, non-admission papers become paid practice tests. Attempts and
-- scores are stored separately from admission/recruitment CBT attempts.

-- ─── 1. Allow real practice papers in the CBT builder ─────────────────────────
alter table public.exams drop constraint if exists exams_purpose_check;
alter table public.exams add constraint exams_purpose_check
  check (purpose in (
    'ADMISSION', 'RECRUITMENT', 'PRACTICE', 'JAMB', 'NECO', 'WAEC',
    'COMMON_ENTRANCE', 'GENERIC'
  ));

alter table public.exams drop constraint if exists exams_purpose_target_check;
alter table public.exams add constraint exams_purpose_target_check
  check (
    (purpose = 'RECRUITMENT' and job_opening_id is not null)
    or (purpose <> 'RECRUITMENT' and job_opening_id is null)
  );

-- ─── 2. Practice attempts (never mixed with admission attempts) ───────────────
create table if not exists public.practice_attempts (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references auth.users (id) on delete cascade,
  exam_id      uuid not null references public.exams (id) on delete cascade,
  pin_hash     text not null,
  answers      jsonb not null default '{}'::jsonb,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  score        integer,
  total        integer
);
create index if not exists practice_attempts_user_idx
  on public.practice_attempts (profile_id, exam_id, started_at desc);
create index if not exists practice_attempts_open_idx
  on public.practice_attempts (profile_id, submitted_at)
  where submitted_at is null;

alter table public.practice_attempts enable row level security;
revoke all on public.practice_attempts from anon, authenticated;

-- ─── 3. Published practice papers visible to signed-in learners ──────────────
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
      'purpose', e.purpose,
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
    ) order by e.created_at, e.title)
    from public.exams e
    where e.status = 'Published'
      and e.purpose not in ('ADMISSION', 'RECRUITMENT')
  ), '[]'::jsonb);
end;
$$;

-- ─── 4. Start a test: verify the paid PIN on the server ───────────────────────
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

  -- Never send the stored correct answers to the browser.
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
    'duration', v_exam.duration,
    'started_at', v_attempt.started_at,
    'answers', coalesce(v_attempt.answers, '{}'::jsonb),
    'questions', coalesce(v_questions, '[]'::jsonb)
  );
end;
$$;

-- ─── 5. Submit and grade a practice attempt ───────────────────────────────────
create or replace function public.submit_practice_test(p_attempt uuid, p_answers jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_attempt public.practice_attempts;
  v_exam    public.exams;
  v_score   integer;
  v_total   integer;
begin
  if auth.uid() is null then
    raise exception 'Please sign in before submitting a practice test.' using errcode = '42501';
  end if;

  select * into v_attempt
    from public.practice_attempts
   where id = p_attempt
     and profile_id = auth.uid()
     and submitted_at is null;

  if v_attempt.id is null then
    raise exception 'This attempt is no longer open.' using errcode = 'P0002';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_total := jsonb_array_length(v_exam.questions);

  select count(*)::integer into v_score
    from jsonb_array_elements(v_exam.questions) as q(value)
   where coalesce(p_answers ->> (q.value ->> 'id'), '') =
         coalesce(q.value ->> 'correctOption', '');

  update public.practice_attempts
     set answers = coalesce(p_answers, '{}'::jsonb),
         submitted_at = now(),
         score = v_score,
         total = v_total
   where id = v_attempt.id;

  return jsonb_build_object(
    'score', v_score,
    'total', v_total,
    'title', v_exam.title
  );
end;
$$;

revoke all on function public.practice_tests() from public, anon, authenticated;
revoke all on function public.start_practice_test(uuid, text) from public, anon, authenticated;
revoke all on function public.submit_practice_test(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.practice_tests() to authenticated;
grant execute on function public.start_practice_test(uuid, text) to authenticated;
grant execute on function public.submit_practice_test(uuid, jsonb) to authenticated;

-- ─── 6. Two published starter papers so the page is usable immediately ───────
insert into public.exams (title, subject, purpose, duration, total_marks, pass_mark, status, questions)
select
  'Practice CBT Test 1',
  'English & General Studies',
  'PRACTICE',
  20,
  100,
  50,
  'Published',
  jsonb_build_array(
    jsonb_build_object('id', 'p1q1', 'text', 'Choose the option nearest in meaning to the underlined word: The manager was reluctant to approve the request.', 'options', jsonb_build_array('eager', 'unwilling', 'ready', 'pleased'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q2', 'text', 'Choose the correct option: Neither the teacher nor the students ____ present.', 'options', jsonb_build_array('was', 'were', 'is', 'has been'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q3', 'text', 'Which word is the antonym of scarce?', 'options', jsonb_build_array('rare', 'plentiful', 'limited', 'few'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q4', 'text', 'Choose the correctly punctuated sentence.', 'options', jsonb_build_array('Its a beautiful day.', 'It''s a beautiful day.', 'Its'' a beautiful day.', 'Its a beautiful day?'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q5', 'text', 'The idiom bite the bullet means to:', 'options', jsonb_build_array('run away quickly', 'face a difficulty bravely', 'hide the truth', 'spend money carelessly'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q6', 'text', 'The committee ____ its report yesterday.', 'options', jsonb_build_array('submit', 'submitted', 'has submit', 'was submit'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q7', 'text', 'Choose the correctly spelled word.', 'options', jsonb_build_array('accomodation', 'accommodation', 'acommodation', 'accomodation'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q8', 'text', 'He has lived in this city ____ 2010.', 'options', jsonb_build_array('for', 'from', 'since', 'during'), 'correctOption', 2),
    jsonb_build_object('id', 'p1q9', 'text', 'Which word is the odd one out?', 'options', jsonb_build_array('mango', 'orange', 'cucumber', 'banana'), 'correctOption', 2),
    jsonb_build_object('id', 'p1q10', 'text', 'A person who studies birds is called a:', 'options', jsonb_build_array('botanist', 'geologist', 'chemist', 'ornithologist'), 'correctOption', 3),
    jsonb_build_object('id', 'p1q11', 'text', 'Choose the word that completes the sentence: She is used to ____ early.', 'options', jsonb_build_array('wake', 'waking', 'woke', 'wakes'), 'correctOption', 1),
    jsonb_build_object('id', 'p1q12', 'text', 'Which sentence is in the passive voice?', 'options', jsonb_build_array('The boy kicked the ball.', 'The ball was kicked by the boy.', 'The boy is kicking the ball.', 'The boy will kick the ball.'), 'correctOption', 1)
  )
where not exists (select 1 from public.exams where title = 'Practice CBT Test 1');

insert into public.exams (title, subject, purpose, duration, total_marks, pass_mark, status, questions)
select
  'Practice CBT Test 2',
  'Aptitude & General Knowledge',
  'PRACTICE',
  20,
  100,
  50,
  'Published',
  jsonb_build_array(
    jsonb_build_object('id', 'p2q1', 'text', 'What is 2 + 2?', 'options', jsonb_build_array('3', '4', '5', '6'), 'correctOption', 1),
    jsonb_build_object('id', 'p2q2', 'text', 'What comes next in the series: 2, 4, 8, 16, ___?', 'options', jsonb_build_array('18', '24', '32', '30'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q3', 'text', 'What is 15% of 200?', 'options', jsonb_build_array('15', '20', '30', '35'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q4', 'text', 'Which of these is the capital city of Nigeria?', 'options', jsonb_build_array('Lagos', 'Abuja', 'Port Harcourt', 'Ibadan'), 'correctOption', 1),
    jsonb_build_object('id', 'p2q5', 'text', 'Which planet is known as the largest planet in our solar system?', 'options', jsonb_build_array('Earth', 'Saturn', 'Jupiter', 'Mars'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q6', 'text', 'CPU stands for:', 'options', jsonb_build_array('Central Processing Unit', 'Computer Personal Unit', 'Central Program Utility', 'Core Processing Unit'), 'correctOption', 0),
    jsonb_build_object('id', 'p2q7', 'text', 'A triangle has two angles of 60 degrees each. What is the third angle?', 'options', jsonb_build_array('30 degrees', '60 degrees', '90 degrees', '120 degrees'), 'correctOption', 1),
    jsonb_build_object('id', 'p2q8', 'text', 'What is 25% of 80?', 'options', jsonb_build_array('10', '15', '20', '25'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q9', 'text', 'A car travels 60 km in 1.5 hours. What is its average speed?', 'options', jsonb_build_array('30 km/h', '40 km/h', '45 km/h', '50 km/h'), 'correctOption', 1),
    jsonb_build_object('id', 'p2q10', 'text', 'Which number is odd?', 'options', jsonb_build_array('12', '18', '27', '36'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q11', 'text', 'Which of these is a renewable energy source?', 'options', jsonb_build_array('coal', 'petrol', 'solar', 'natural gas'), 'correctOption', 2),
    jsonb_build_object('id', 'p2q12', 'text', 'If 3x = 21, what is x?', 'options', jsonb_build_array('5', '6', '7', '8'), 'correctOption', 2)
  )
where not exists (select 1 from public.exams where title = 'Practice CBT Test 2');
