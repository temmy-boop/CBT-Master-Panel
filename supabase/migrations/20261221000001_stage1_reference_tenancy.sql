-- Stage 1 — Reference, tenancy and migration-foundation tables.
-- Additive only. Not applied during Stage 0.
-- Purpose: create normalized reference data, institution-specific memberships,
-- separation of global/institution roles, immutable snapshot/entitlement shells,
-- and migration ledger tables without changing any existing production object.

-- ─── Feature flags ──────────────────────────────────────────────────────────
create table if not exists public.stage1_feature_flags (
  name text primary key,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

-- ─── Global platform roles (separate from institution roles) ───────────────
create table if not exists public.platform_role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in (
    'SUPER_ADMIN', 'ADMIN', 'REGISTRAR', 'EXAM_OFFICER', 'FINANCE',
    'APPLICANT', 'STUDENT', 'PARENT'
  )),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  source text not null default 'LEGACY_PROFILE' check (source in (
    'LEGACY_PROFILE', 'DASHBOARD', 'MIGRATION', 'SUPPORT'
  )),
  source_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_role_assignments_user_role_key unique (user_id, role)
);

-- ─── Institution-specific membership ──────────────────────────────────────
create table if not exists public.institution_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  institution_role text not null check (institution_role in (
    'ADMIN', 'REGISTRAR', 'EXAM_OFFICER', 'FINANCE',
    'TEACHER', 'STUDENT', 'PARENT', 'STAFF', 'MEMBER'
  )),
  status text not null default 'ACTIVE' check (status in (
    'INVITED', 'ACTIVE', 'SUSPENDED', 'INACTIVE'
  )),
  source text not null default 'LEGACY_PROFILE' check (source in (
    'LEGACY_PROFILE', 'INVITATION', 'DASHBOARD', 'MIGRATION', 'IMPORT'
  )),
  source_id text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institution_memberships_unique_role unique (
    school_id, user_id, institution_role
  )
);

create index if not exists institution_memberships_school_role_idx
  on public.institution_memberships (school_id, institution_role, status);
create index if not exists institution_memberships_user_idx
  on public.institution_memberships (user_id, status);

-- ─── Normalized reference data ────────────────────────────────────────────
create table if not exists public.exam_categories (
  code text primary key,
  label text not null,
  description text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.exam_years (
  year integer primary key check (year between 1980 and 2100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category_code text references public.exam_categories (code) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Question bank foundation ─────────────────────────────────────────────
create table if not exists public.question_banks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools (id) on delete cascade,
  owner_user_id uuid references auth.users (id) on delete set null,
  category_code text references public.exam_categories (code) on delete set null,
  subject_id uuid references public.subjects (id) on delete set null,
  year integer references public.exam_years (year) on delete set null,
  title text not null,
  status text not null default 'DRAFT' check (
    status in ('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED')
  ),
  version integer not null default 1 check (version > 0),
  source_table text,
  source_id text,
  source_version text,
  checksum text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_banks_source_key unique (
    source_table, source_id, source_version
  )
);

create index if not exists question_banks_school_status_idx
  on public.question_banks (school_id, status, category_code, year);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references public.question_banks (id) on delete cascade,
  source_key text,
  prompt text not null,
  marks numeric(6,2) not null default 1 check (marks >= 0),
  ordinal integer,
  status text not null default 'DRAFT' check (
    status in ('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED')
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_bank_source_key unique (bank_id, source_key)
);

create index if not exists questions_bank_ordinal_idx
  on public.questions (bank_id, ordinal, status);

create table if not exists public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  ordinal integer not null check (ordinal >= 0),
  content text not null,
  is_correct boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint question_options_question_ordinal_key unique (question_id, ordinal)
);

create unique index if not exists question_options_one_correct_idx
  on public.question_options (question_id)
  where is_correct;

-- ─── Exam delivery and immutable snapshot shells ──────────────────────────
create table if not exists public.exam_delivery_configs (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  bank_id uuid references public.question_banks (id) on delete set null,
  version integer not null default 1 check (version > 0),
  delivery_mode text not null default 'LEGACY_JSON' check (
    delivery_mode in ('LEGACY_JSON', 'NORMALIZED_BANK')
  ),
  config jsonb not null default '{}'::jsonb,
  immutable_hash text,
  status text not null default 'DRAFT' check (
    status in ('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED')
  ),
  created_at timestamptz not null default now(),
  constraint exam_delivery_configs_exam_version_key unique (exam_id, version)
);

create table if not exists public.exam_attempt_snapshots (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exam_attempts (id) on delete cascade,
  source_table text not null default 'exam_attempts',
  source_id text not null,
  question_bank_id uuid references public.question_banks (id) on delete set null,
  delivery_config_id uuid references public.exam_delivery_configs (id) on delete set null,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint exam_attempt_snapshots_source_key unique (source_table, source_id)
);

-- ─── Unified entitlement shell ────────────────────────────────────────────
create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references auth.users (id) on delete cascade,
  school_id uuid references public.schools (id) on delete cascade,
  entitlement_type text not null check (entitlement_type in (
    'PRACTICE_PIN', 'SUBSCRIPTION', 'EXAM_ACCESS', 'RECRUITMENT', 'MANUAL'
  )),
  source_table text not null,
  source_id text not null,
  status text not null default 'ACTIVE' check (
    status in ('ACTIVE', 'CONSUMED', 'EXPIRED', 'REVOKED')
  ),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  consumed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint entitlements_source_key unique (source_table, source_id)
);

create index if not exists entitlements_profile_status_idx
  on public.entitlements (profile_id, status, entitlement_type);
create index if not exists entitlements_school_status_idx
  on public.entitlements (school_id, status, entitlement_type);

-- ─── Migration ledger ─────────────────────────────────────────────────────
create table if not exists public.migration_records (
  id uuid primary key default gen_random_uuid(),
  migration_id text not null,
  source_table text not null,
  source_id text not null,
  destination_table text not null,
  destination_id uuid not null,
  status text not null default 'PENDING' check (
    status in ('PENDING', 'APPLIED', 'SKIPPED', 'FAILED', 'RECONCILED')
  ),
  error text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint migration_records_source_key unique (
    migration_id, source_table, source_id, destination_table
  )
);

create table if not exists public.migration_reconciliations (
  id uuid primary key default gen_random_uuid(),
  migration_id text not null,
  source_table text not null,
  destination_table text not null,
  expected_count bigint not null default 0 check (expected_count >= 0),
  actual_count bigint not null default 0 check (actual_count >= 0),
  failed_count bigint not null default 0 check (failed_count >= 0),
  status text not null default 'PENDING' check (
    status in ('PENDING', 'RUNNING', 'COMPLETE', 'FAILED', 'RECONCILED')
  ),
  error_summary text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint migration_reconciliations_scope_key unique (
    migration_id, source_table, destination_table
  )
);

-- ─── RLS on every new table ───────────────────────────────────────────────
alter table public.stage1_feature_flags enable row level security;
alter table public.platform_role_assignments enable row level security;
alter table public.institution_memberships enable row level security;
alter table public.exam_categories enable row level security;
alter table public.exam_years enable row level security;
alter table public.subjects enable row level security;
alter table public.question_banks enable row level security;
alter table public.questions enable row level security;
alter table public.question_options enable row level security;
alter table public.exam_delivery_configs enable row level security;
alter table public.exam_attempt_snapshots enable row level security;
alter table public.entitlements enable row level security;
alter table public.migration_records enable row level security;
alter table public.migration_reconciliations enable row level security;

-- ─── Updated-at triggers (idempotent) ─────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'stage1_feature_flags', 'platform_role_assignments',
    'institution_memberships', 'exam_categories', 'subjects',
    'question_banks', 'questions', 'entitlements',
    'migration_records', 'migration_reconciliations'
  ]
  loop
    if not exists (
      select 1 from pg_trigger
      where tgrelid = ('public.' || t)::regclass
        and tgname = 'stage1_touch_updated_at'
    ) then
      execute format(
        'create trigger stage1_touch_updated_at before update on public.%I '
        || 'for each row execute function public.touch_updated_at()',
        t
      );
    end if;
  end loop;
end $$;

-- ─── Reference seed data (idempotent, non-destructive) ────────────────────
insert into public.exam_categories (code, label, sort_order)
values
  ('ADMISSION', 'Admission', 10),
  ('RECRUITMENT', 'Recruitment', 20),
  ('PRACTICE', 'Practice', 30),
  ('GENERIC', 'Generic', 40),
  ('WAEC', 'WAEC', 50),
  ('NECO', 'NECO', 60),
  ('JAMB', 'JAMB', 70),
  ('BECE', 'BECE', 80),
  ('NABTEB', 'NABTEB', 90),
  ('GCE', 'GCE', 100),
  ('COMMON_ENTRANCE', 'Common Entrance', 110),
  ('POST_UTME', 'Post UTME', 120),
  ('JOB', 'Job', 130),
  ('APTITUDE', 'Aptitude', 140)
on conflict (code) do update set
  label = excluded.label,
  sort_order = excluded.sort_order,
  updated_at = now();

insert into public.exam_years (year)
values (2023), (2024), (2025)
on conflict (year) do nothing;

insert into public.stage1_feature_flags (name, enabled, config, description)
values
  ('stage1_reference_tenancy', false, '{}'::jsonb,
   'Activates normalized reference and institution membership structures'),
  ('stage1_entitlements', false, '{}'::jsonb,
   'Activates unified entitlement reads after verified backfill'),
  ('stage1_immutable_snapshots', false, '{}'::jsonb,
   'Activates immutable exam attempt snapshots after verified backfill')
on conflict (name) do nothing;

-- ─── Access control ───────────────────────────────────────────────────────
revoke all on public.stage1_feature_flags,
  public.platform_role_assignments,
  public.institution_memberships,
  public.question_banks,
  public.questions,
  public.question_options,
  public.exam_delivery_configs,
  public.exam_attempt_snapshots,
  public.entitlements,
  public.migration_records,
  public.migration_reconciliations
from anon, authenticated;

grant select on public.exam_categories, public.exam_years, public.subjects
to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'exam_categories'
      and policyname = 'stage1_exam_categories_public_read'
  ) then
    create policy stage1_exam_categories_public_read
      on public.exam_categories for select to anon, authenticated
      using (active);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'exam_years'
      and policyname = 'stage1_exam_years_public_read'
  ) then
    create policy stage1_exam_years_public_read
      on public.exam_years for select to anon, authenticated
      using (active);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'subjects'
      and policyname = 'stage1_subjects_public_read'
  ) then
    create policy stage1_subjects_public_read
      on public.subjects for select to anon, authenticated
      using (active);
  end if;
end $$;

-- ─── Stage 1 helper functions ─────────────────────────────────────────────
create or replace function public.stage1_feature_enabled(p_name text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
begin
  select enabled into v_enabled
  from public.stage1_feature_flags
  where name = p_name;

  return coalesce(v_enabled, false);
end;
$$;

create or replace function public.has_institution_role(
  p_school uuid,
  p_role text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  select exists (
    select 1
    from public.institution_memberships m
    where m.school_id = p_school
      and m.user_id = auth.uid()
      and m.institution_role = p_role
      and m.status = 'ACTIVE'
  ) into v_ok;

  return coalesce(v_ok, false);
end;
$$;

create or replace function public.admin_stage1_set_feature_flag(
  p_name text,
  p_enabled boolean,
  p_config jsonb default '{}'::jsonb,
  p_description text default null
)
returns public.stage1_feature_flags
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.stage1_feature_flags;
begin
  perform public.require_staff('SUPER_ADMIN');

  insert into public.stage1_feature_flags (
    name, enabled, config, description, updated_at, updated_by
  )
  values (
    p_name, p_enabled, coalesce(p_config, '{}'::jsonb), p_description,
    now(), auth.uid()
  )
  on conflict (name) do update set
    enabled = excluded.enabled,
    config = excluded.config,
    description = coalesce(excluded.description, public.stage1_feature_flags.description),
    updated_at = now(),
    updated_by = auth.uid()
  returning * into v;

  return v;
end;
$$;

create or replace function public.admin_stage1_set_membership(
  p_school uuid,
  p_user uuid,
  p_role text,
  p_status text default 'ACTIVE',
  p_source text default 'DASHBOARD',
  p_source_id text default null
)
returns public.institution_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.institution_memberships;
begin
  if not (
    public.has_role('SUPER_ADMIN')
    or (public.has_role('ADMIN') and public.my_school_id() = p_school)
  ) then
    raise exception 'not authorised' using errcode = '42501';
  end if;

  insert into public.institution_memberships (
    school_id, user_id, institution_role, status, source, source_id, created_by
  )
  values (
    p_school, p_user, p_role, p_status, p_source, p_source_id, auth.uid()
  )
  on conflict (school_id, user_id, institution_role) do update set
    status = excluded.status,
    source = excluded.source,
    source_id = excluded.source_id,
    updated_at = now()
  returning * into v;

  return v;
end;
$$;

create or replace function public.stage1_readiness()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.require_staff('SUPER_ADMIN', 'ADMIN', 'REGISTRAR', 'EXAM_OFFICER', 'FINANCE');

  select jsonb_build_object(
    'stage1_reference_tenancy', public.stage1_feature_enabled('stage1_reference_tenancy'),
    'stage1_entitlements', public.stage1_feature_enabled('stage1_entitlements'),
    'stage1_immutable_snapshots', public.stage1_feature_enabled('stage1_immutable_snapshots'),
    'exam_categories', (select count(*) from public.exam_categories),
    'exam_years', (select count(*) from public.exam_years),
    'subjects', (select count(*) from public.subjects),
    'question_banks', (select count(*) from public.question_banks),
    'questions', (select count(*) from public.questions),
    'institution_memberships', (select count(*) from public.institution_memberships),
    'entitlements', (select count(*) from public.entitlements),
    'migration_records', (select count(*) from public.migration_records)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.stage1_feature_enabled(text) from public, anon, authenticated;
revoke all on function public.has_institution_role(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_stage1_set_feature_flag(text, boolean, jsonb, text) from public, anon, authenticated;
revoke all on function public.admin_stage1_set_membership(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.stage1_readiness() from public, anon, authenticated;

grant execute on function public.stage1_feature_enabled(text) to anon, authenticated;
grant execute on function public.has_institution_role(uuid, text) to authenticated;
grant execute on function public.admin_stage1_set_feature_flag(text, boolean, jsonb, text) to authenticated;
grant execute on function public.admin_stage1_set_membership(uuid, uuid, text, text, text, text) to authenticated;
grant execute on function public.stage1_readiness() to authenticated;
