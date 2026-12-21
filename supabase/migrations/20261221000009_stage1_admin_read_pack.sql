-- Stage 1 admin readiness read pack (Step 13).
-- Additive/idempotent. NO destructive DDL. NO source-table mutation.
-- Depends on: 20261221000001_stage1_reference_tenancy.sql
--             20261221000004_stage1_rls_and_safe_reads.sql
--             20261221000008_stage1_entitlement_payment_reconciliation.sql
--
-- Implements the three planned RPC contracts consumed by /admin/migration:
--   stage1_admin_feature_flags()
--   stage1_admin_entitlement_summary()
--   stage1_admin_security_status()
--
-- All are SECURITY DEFINER, staff-only, and return no secrets, keys, PIN codes,
-- raw gateway payloads or personal data. They are NOT feature-flagged: they only
-- report readiness and must remain readable so the admin UI can show status.

-- ─── Feature flags ─────────────────────────────────────────────────────────
create or replace function public.stage1_admin_feature_flags()
returns jsonb
language plpgsql
stable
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

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', f.name,
        'enabled', f.enabled,
        'description', f.description
      ) order by f.name
    ),
    '[]'::jsonb
  )
  into v_result
  from public.stage1_feature_flags f;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

-- ─── Entitlement summary (no metadata, emails or source IDs) ───────────────
create or replace function public.stage1_admin_entitlement_summary()
returns jsonb
language plpgsql
stable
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

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'source_table', e.source_table,
        'status', e.status,
        'entitlement_type', e.entitlement_type,
        'count', e.count
      ) order by e.source_table, e.entitlement_type, e.status
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select source_table, status, entitlement_type, count(*) as count
    from public.entitlements
    group by source_table, status, entitlement_type
  ) e;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

-- ─── Security audit readiness (introspection, no secrets) ──────────────────
create or replace function public.stage1_admin_security_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_exams_select boolean;
  v_public_result_anon boolean := false;
  v_paystack_auth boolean := false;
  v_pin_reuse boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  perform public.require_staff('SUPER_ADMIN', 'ADMIN');

  -- Direct SELECT on exams includes exams.questions with correctOption.
  v_exams_select := has_table_privilege('authenticated', 'public.exams', 'SELECT');

  select has_function_privilege(p.oid, 'anon', 'EXECUTE')
  into v_public_result_anon
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'public_result'
  limit 1;

  select has_function_privilege(p.oid, 'authenticated', 'EXECUTE')
  into v_paystack_auth
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'admin_save_paystack_keys'
  limit 1;

  -- Current practice PIN RPCs check used_at but never set it. A paid PIN that
  -- remains unused beyond a short grace window is a reuse-risk indicator.
  select exists (
    select 1
    from public.practice_pins pin
    join public.practice_pin_orders ord on ord.pin_id = pin.id
    where pin.used_at is null
      and pin.revoked_at is null
      and coalesce(ord.paid_at, ord.created_at) < now() - interval '1 hour'
  )
  into v_pin_reuse;

  return jsonb_build_object(
    'audited_at', now(),
    'exams_read_exposes_answers', coalesce(v_exams_select, false),
    'public_result_anon_executable', coalesce(v_public_result_anon, false),
    'paystack_admin_scope_wide', coalesce(v_paystack_auth, false),
    'practice_pin_reusable', coalesce(v_pin_reuse, false)
  );
end;
$$;

-- ─── Least-privilege function grants ──────────────────────────────────────
revoke all on function public.stage1_admin_feature_flags() from public, anon, authenticated;
revoke all on function public.stage1_admin_entitlement_summary() from public, anon, authenticated;
revoke all on function public.stage1_admin_security_status() from public, anon, authenticated;

grant execute on function public.stage1_admin_feature_flags() to authenticated;
grant execute on function public.stage1_admin_entitlement_summary() to authenticated;
grant execute on function public.stage1_admin_security_status() to authenticated;
