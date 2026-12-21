-- Stage 1 RLS/safe-read verification (read-only after apply).

select tablename, policyname, cmd, roles
from pg_policies
where schemaname='public'
  and tablename in ('platform_role_assignments','institution_memberships','entitlements')
order by tablename, policyname;

select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as result
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'stage1_my_platform_roles','stage1_my_memberships','stage1_my_entitlements',
  'stage1_admin_memberships','stage1_admin_migration_status'
)
order by p.proname;

-- Sensitive Stage 1 tables must have no direct anon/authenticated grants.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema='public'
  and table_name in ('question_banks','questions','question_options','exam_delivery_configs','exam_attempt_snapshots','migration_records','migration_reconciliations','stage1_feature_flags')
  and grantee in ('anon','authenticated')
order by table_name, grantee, privilege_type;
