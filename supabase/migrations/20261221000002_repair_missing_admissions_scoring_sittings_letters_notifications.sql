-- Stage 0/2 Repair — missing admission/scoring/sittings/letters/notifications objects.
-- Additive/idempotent repair pack. NO destructive DDL.
-- Purpose: restore missing RPCs/column/index from local migrations 11-15
-- that are not present in production, without changing preserved RPC contracts.
-- Do not apply automatically without explicit confirmation.

-- from 20261203000011_admission.sql
create or replace function public.admin_admit_application(p_id uuid, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app     public.applications;
  v_no      text;
  v_class   text;
  v_student uuid;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'REGISTRAR');

  select * into v_app from public.applications where id = p_id;
  if v_app.id is null then
    raise exception 'Application not found.';
  end if;

  if v_app.status = 'ADMITTED' then
    return jsonb_build_object(
      'already', true,
      'admission_no', (select admission_no from public.students where application_id = p_id)
    );
  end if;

  if v_app.status in ('REJECTED', 'NOT_ADMITTED') then
    raise exception 'This application was marked not successful.';
  end if;

  v_class := coalesce(nullif(p ->> 'class', ''), v_app.proposed_class, 'JSS 1');
  v_no := coalesce(
    nullif(p ->> 'admission_no', ''),
    public.next_admission_no(v_app.session_id, 'admission')
  );

  insert into public.students (profile_id, application_id, admission_no, class, status, admitted_on)
  values (v_app.profile_id, v_app.id, v_no, v_class, 'Active', current_date)
  on conflict (application_id) do update
    set admission_no = excluded.admission_no,
        class = excluded.class,
        status = 'Active'
  returning id into v_student;

  update public.applications
     set status = 'ADMITTED',
         admitted_at = now(),
         class_admitted = v_class
   where id = p_id;

  -- Role changes are server-owned: this is the only path to STUDENT.
  update auth.users
     set raw_app_meta_data =
           coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'STUDENT')
   where id = v_app.profile_id;

  insert into public.notifications (profile_id, title, body, link)
  values (
    v_app.profile_id,
    'You have been admitted',
    'Congratulations! Your admission number is ' || v_no || '.',
    '/dashboard'
  );

  return jsonb_build_object(
    'admission_no', v_no,
    'student_id', v_student,
    'class', v_class
  );
end;
$$;

revoke all on function public.admin_admit_application(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_admit_application(uuid, jsonb) to authenticat

-- from 20261203000012_scoring.sql
create or replace function public.admin_save_scores(p_application uuid, p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app     public.applications;
  v_item    jsonb;
  v_subject public.exam_subjects;
  v_score   numeric;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER', 'REGISTRAR');

  select * into v_app from public.applications where id = p_application;
  if v_app.id is null then
    raise exception 'Application not found.';
  end if;

  for v_item in select * from jsonb_array_elements(p_scores) loop
    select * into v_subject
      from public.exam_subjects
     where id = (v_item ->> 'subject_id')::uuid
       and session_id = v_app.session_id;

    if v_subject.id is null then
      raise exception 'Unknown subject for this session.';
    end if;

    v_score := (v_item ->> 'score')::numeric;
    if v_score is null or v_score < 0 or v_score > v_subject.max_score then
      raise exception 'Score for % must be between 0 and %.', v_subject.name, v_subject.max_score;
    end if;

    insert into public.exam_scores (application_id, subject_id, score, entered_by, updated_at)
    values (p_application, v_subject.id, v_score, auth.uid(), now())
    on conflict (application_id, subject_id) do update
      set score = excluded.score, entered_by = excluded.entered_by, updated_at = now();
  end loop;
end;
$$;

-- â”€â”€â”€ Bulk import (Excel rows already parsed by the browser) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
-- p_rows: [{ "application_no": "LAR/2026/0001", "subject": "Mathematics", "score": 72 }]
create or replace function public.admin_import_scores(p_session uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row     jsonb;
  v_app     public.applications;
  v_subject public.exam_subjects;
  v_score   numeric;
  v_ok      integer := 0;
  v_errors  jsonb := '[]'::jsonb;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER', 'REGISTRAR');

  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      select * into v_app
        from public.applications
       where session_id = p_session
         and application_no = btrim(v_row ->> 'application_no');

      if v_app.id is null then
        raise exception 'Application % not found', v_row ->> 'application_no';
      end if;

      select * into v_subject
        from public.exam_subjects
       where session_id = p_session
         and lower(name) = lower(btrim(v_row ->> 'subject'));

      if v_subject.id is null then
        raise exception 'Unknown subject %', v_row ->> 'subject';
      end if;

      v_score := (v_row ->> 'score')::numeric;
      if v_score < 0 or v_score > v_subject.max_score then
        raise exception 'Score % out of range for %', v_score, v_subject.name;
      end if;

      insert into public.exam_scores (application_id, subject_id, score, entered_by, updated_at)
      values (v_app.id, v_subject.id, v_score, auth.uid(), now())
      on conflict (application_id, subject_id) do update
        set score = excluded.score, entered_by = excluded.entered_by, updated_at = now();

      v_ok := v_ok + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object(
        'row', v_row,
        'error', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object('imported', v_ok, 'errors', v_errors);
end;
$$;

-- â”€â”€â”€ Cut-off â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
create or replace function public.admin_save_cutoff(p_session uuid, p_total numeric, p_subject_min jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN');

  insert into public.cutoffs (session_id, total_min, subject_min, published_by, updated_at)
  values (p_session, coalesce(p_total, 0), coalesce(p_subject_min, '{}'::jsonb), auth.uid(), now())
  on conflict (session_id) do update
    set total_min = excluded.total_min,
        subject_min = excluded.subject_min,
        published_by = excluded.published_by,
        updated_at = now();

  update public.sessions set cutoff_total = coalesce(p_total, 0) where id = p_session;
end;
$$;

-- â”€â”€â”€ Apply cut-off to every candidate with scores â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
create or replace function public.admin_compute_outcomes(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app        public.applications;
  v_total      numeric;
  v_cutoff     numeric;
  v_subject    jsonb;
  v_ok         boolean;
  v_success    integer := 0;
  v_failed     integer := 0;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER', 'REGISTRAR');

  select coalesce(c.total_min, s.cutoff_total, 0), coalesce(c.subject_min, '{}'::jsonb)
    into v_cutoff, v_subject
    from public.sessions s
    left join public.cutoffs c on c.session_id = s.id
   where s.id = p_session;

  for v_app in
    select * from public.applications
     where session_id = p_session
       and status not in ('REJECTED', 'NOT_ADMITTED')
  loop
    select coalesce(sum(score), 0) into v_total
      from public.exam_scores
     where application_id = v_app.id;

    -- every configured subject minimum must be met
    select coalesce(bool_and(
             coalesce((
               select es.score
                 from public.exam_scores es
                 join public.exam_subjects su on su.id = es.subject_id
                where es.application_id = v_app.id
                  and lower(su.name) = lower(kv.key)
                limit 1
             ), 0) >= (kv.value)::numeric
           ), true)
      into v_ok
      from jsonb_each_text(v_subject) kv;

    if v_total >= v_cutoff and v_ok then
      v_success := v_success + 1;
      update public.applications
         set total_score = v_total, cutoff_applied = v_cutoff, outcome = 'SUCCESSFUL'
       where id = v_app.id;
    else
      v_failed := v_failed + 1;
      update public.applications
         set total_score = v_total, cutoff_applied = v_cutoff, outcome = 'NOT_SUCCESSFUL'
       where id = v_app.id;
    end if;
  end loop;

  return jsonb_build_object('successful', v_success, 'not_successful', v_failed, 'cutoff', v_cutoff);
end;
$$;

revoke all on function public.admin_save_scores(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_import_scores(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_save_cutoff(uuid, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.admin_compute_outcomes(uuid) from public, anon, authenticated;

grant execute on function public.admin_save_scores(uuid, jsonb) to authenticated;
grant execute on function public.admin_import_scores(uuid, jsonb) to authenticated;
grant execute on function public.admin_save_cutoff(uuid, numeric, jsonb) to authenticated;
grant execute on function public.admin_compute_outcomes(uuid) to authenticated;

-- from 20261203000013_sittings_results.sql (missing functions only)
create or replace function public.admin_save_sitting(p jsonb)
returns public.exam_sittings
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.exam_sittings;
  v_session uuid;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER', 'REGISTRAR');

  v_session := coalesce(
    nullif(p ->> 'session_id', '')::uuid,
    (select current_session_id from public.portal_state where id = 1)
  );

  if nullif(p ->> 'id', '') is not null then
    update public.exam_sittings set
      name     = coalesce(nullif(p ->> 'name', ''), name),
      centre   = coalesce(p ->> 'centre', centre),
      starts_at = coalesce((p ->> 'starts_at')::timestamptz, starts_at),
      ends_at   = coalesce((p ->> 'ends_at')::timestamptz, ends_at)
    where id = (p ->> 'id')::uuid
    returning * into v;
  else
    insert into public.exam_sittings (session_id, name, centre, starts_at, ends_at)
    values (
      v_session,
      nullif(p ->> 'name', ''),
      nullif(p ->> 'centre', ''),
      (p ->> 'starts_at')::timestamptz,
      (p ->> 'ends_at')::timestamptz
    )
    returning * into v;
  end if;

  return v;
end;
$$;

create or replace function public.admin_delete_sitting(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER');
  delete from public.exam_sittings where id = p_id;
end;
$$;

-- â”€â”€â”€ Attendance â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
-- p_rows: [{ "application_id": "...", "present": true }]
create or replace function public.admin_set_attendance(p_sitting uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row   jsonb;
  v_count integer := 0;
begin
  perform public.require_staff('ADMIN', 'SUPER_ADMIN', 'EXAM_OFFICER', 'REGISTRAR');

  if not exists (select 1 from public.exam_sittings where id = p_sitting) then
    raise exception 'Sitting not found.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    insert into public.exam_attendance (sitting_id, application_id, present, marked_by, marked_at)
    values (p_sitting, (v_row ->> 'application_id')::uuid, coalesce((v_row ->> 'present')::boolean, false), auth.uid(), now())
    on conflict (sitting_id, application_id) do update
      set present = excluded.present, marked_by = excluded.marked_by, marked_at = now();
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- â”€â”€â”€ Publish / unpublish â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

-- from 20261203000014_letters.sql
create or replace function public.issue_letter(p_application uuid, p_kind text default 'PROVISIONAL')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app    public.applications;
  v_letter public.letters;
  v_code   text;
  v_ref    text;
begin
  select * into v_app from public.applications where id = p_application;
  if v_app.id is null then
    raise exception 'Application not found.';
  end if;

  if auth.uid() is distinct from v_app.profile_id
     and not public.has_role('ADMIN', 'SUPER_ADMIN', 'REGISTRAR') then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  if v_app.status <> 'ADMITTED' then
    raise exception 'Only admitted candidates can receive an admission letter.';
  end if;

  select * into v_letter
    from public.letters
   where application_id = p_application and kind = p_kind
   limit 1;

  if v_letter.id is null then
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    v_ref := 'LTR/' || to_char(now(), 'YYYY') || '/' ||
             lpad(((select count(*) from public.letters) + 1)::text, 4, '0');

    insert into public.letters (reference, application_id, kind, verification_code, issued_by)
    values (v_ref, p_application, p_kind, v_code, auth.uid())
    returning * into v_letter;
  end if;

  return jsonb_build_object(
    'reference', v_letter.reference,
    'verification_code', v_letter.verification_code,
    'issued_at', v_letter.issued_at,
    'kind', v_letter.kind
  );
end;
$$;

create or replace function public.verify_letter(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.letters;
  v_app public.applications;
begin
  select * into v
    from public.letters
   where upper(verification_code) = upper(btrim(p_code))
   limit 1;

  if v.id is null then
    return null;
  end if;

  select * into v_app from public.applications where id = v.application_id;

  return jsonb_build_object(
    'valid', true,
    'reference', v.reference,
    'kind', v.kind,
    'issued_at', v.issued_at,
    'candidate', btrim(concat_ws(' ', v_app.surname, v_app.first_name, v_app.middle_name)),
    'application_no', v_app.application_no,
    'class_admitted', v_app.class_admitted,
    'admission_no', (select admission_no from public.students where application_id = v.application_id)
  );
end;
$$;

revoke all on function public.issue_letter(uuid, text) from public, anon, authenticated;
revoke all on function public.verify_letter(text) from public, anon, authenticated;

grant execute on function public.issue_letter(uuid, text) to authenticated;
grant execute on function public.verify_letter(text) to anon, authenticated;

-- from 20261203000015_notifications.sql
-- 0015 â€” notification bookkeeping
alter table public.applications
  add column if not exists admission_notice_sent_at timestamptz;

create index if not exists message_log_created_idx on public.message_log (created_at desc);

