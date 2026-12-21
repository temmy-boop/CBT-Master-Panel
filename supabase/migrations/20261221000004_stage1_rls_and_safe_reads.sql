-- Stage 1 RLS + safe read RPCs.
-- Additive/idempotent. NO destructive DDL. No changes to existing tables/RPCs.
-- Purpose: add least-privilege direct-read policies for new Stage 1 tables and
-- feature-flag-gated safe read RPCs. No question/answer content is exposed.

-- ─── Direct table grants (least privilege) ────────────────────────────────
-- Sensitive/question-bank/migration-ledger tables remain revoked from anon/authenticated.
revoke all on public.stage1_feature_flags from anon, authenticated;
revoke all on public.platform_role_assignments from anon, authenticated;
revoke all on public.institution_memberships from anon, authenticated;
revoke all on public.question_banks from anon, authenticated;
revoke all on public.questions from anon, authenticated;
revoke all on public.question_options from anon, authenticated;
revoke all on public.exam_delivery_configs from anon, authenticated;
revoke all on public.exam_attempt_snapshots from anon, authenticated;
revoke all on public.entitlements from anon, authenticated;
revoke all on public.migration_records from anon, authenticated;
revoke all on public.migration_reconciliations from anon, authenticated;

grant select on public.platform_role_assignments to authenticated;
grant select on public.institution_memberships to authenticated;
grant select on public.entitlements to authenticated;

-- ─── RLS policies (idempotent) ────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='platform_role_assignments' and policyname='pra_self_read'
  ) then
    create policy pra_self_read on public.platform_role_assignments
      for select to authenticated
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='platform_role_assignments' and policyname='pra_staff_read'
  ) then
    create policy pra_staff_read on public.platform_role_assignments
      for select to authenticated
      using (public.has_role('SUPER_ADMIN', 'ADMIN'));
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='institution_memberships' and policyname='im_self_read'
  ) then
    create policy im_self_read on public.institution_memberships
      for select to authenticated
      using (user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='institution_memberships' and policyname='im_school_staff_read'
  ) then
    create policy im_school_staff_read on public.institution_memberships
      for select to authenticated
      using (
        public.has_role('SUPER_ADMIN')
        or (
          public.has_role('ADMIN', 'REGISTRAR', 'EXAM_OFFICER', 'FINANCE')
          and school_id = public.my_school_id()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='entitlements' and policyname='ent_self_read'
  ) then
    create policy ent_self_read on public.entitlements
      for select to authenticated
      using (profile_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='entitlements' and policyname='ent_school_staff_read'
  ) then
    create policy ent_school_staff_read on public.entitlements
      for select to authenticated
      using (
        public.has_role('SUPER_ADMIN')
        or (
          public.has_role('ADMIN', 'REGISTRAR', 'FINANCE')
          and school_id is not null
          and school_id = public.my_school_id()
        )
      );
  end if;
end $$;

-- ─── Safe read RPCs (feature-flag gated where applicable) ────────────────
create or replace function public.stage1_my_platform_roles()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'role', r.role,
      'status', r.status,
      'source', r.source,
      'updated_at', r.updated_at
    ) order by r.role)
    from public.platform_role_assignments r
    where r.user_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

create or replace function public.stage1_my_memberships()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not public.stage1_feature_enabled('stage1_reference_tenancy') then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id,
      'school_id', m.school_id,
      'institution_role', m.institution_role,
      'status', m.status,
      'source', m.source,
      'updated_at', m.updated_at
    ) order by m.created_at desc)
    from public.institution_memberships m
    where m.user_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

create or replace function public.stage1_my_entitlements()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if not public.stage1_feature_enabled('stage1_entitlements') then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'entitlement_type', e.entitlement_type,
      'status', e.status,
      'source_table', e.source_table,
      'source_id', e.source_id,
      'granted_at', e.granted_at,
      'expires_at', e.expires_at,
      'consumed_at', e.consumed_at
    ) order by e.created_at desc)
    from public.entitlements e
    where e.profile_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

create or replace function public.stage1_admin_memberships(p_school uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := p_school;
begin
  if not public.stage1_feature_enabled('stage1_reference_tenancy') then
    raise exception 'stage1_reference_tenancy feature is disabled' using errcode = '42501';
  end if;

  if public.has_role('SUPER_ADMIN') then
    null;
  elsif public.has_role('ADMIN', 'REGISTRAR') then
    v_school := coalesce(v_school, public.my_school_id());
    if v_school is null or v_school <> public.my_school_id() then
      raise exception 'not authorised' using errcode = '42501';
    end if;
  else
    raise exception 'not authorised' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id,
      'school_id', m.school_id,
      'user_id', m.user_id,
      'institution_role', m.institution_role,
      'status', m.status,
      'source', m.source,
      'source_id', m.source_id,
      'created_at', m.created_at,
      'updated_at', m.updated_at
    ) order by m.created_at desc)
    from public.institution_memberships m
    where (v_school is null or m.school_id = v_school)
  ), '[]'::jsonb);
end;
$$;

create or replace function public.stage1_admin_migration_status(p_migration_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_staff('SUPER_ADMIN', 'ADMIN');

  return jsonb_build_object(
    'reconciliations', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from public.migration_reconciliations r
      where p_migration_id is null or r.migration_id = p_migration_id
    ), '[]'::jsonb),
    'recent_records', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (
        select * from public.migration_records mr
        where p_migration_id is null or mr.migration_id = p_migration_id
        order by mr.created_at desc
        limit 100
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.stage1_my_platform_roles() from public, anon, authenticated;
revoke all on function public.stage1_my_memberships() from public, anon, authenticated;
revoke all on function public.stage1_my_entitlements() from public, anon, authenticated;
revoke all on function public.stage1_admin_memberships(uuid) from public, anon, authenticated;
revoke all on function public.stage1_admin_migration_status(text) from public, anon, authenticated;

grant execute on function public.stage1_my_platform_roles() to authenticated;
grant execute on function public.stage1_my_memberships() to authenticated;
grant execute on function public.stage1_my_entitlements() to authenticated;
grant execute on function public.stage1_admin_memberships(uuid) to authenticated;
grant execute on function public.stage1_admin_migration_status(text) to authenticated;
