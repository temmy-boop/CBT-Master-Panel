# Stage 0 Backup Restore Runbook (Staging Only)

**Project:** CBT Master Panel  
**Production ref:** `jopfjgtcyszqsczorfca`  
**Purpose:** Prove recoverability without touching production.  
**Rule:** Never restore over production. Never use production keys in a public or committed file.

---

## 1) Artifacts

Local logical baseline:

`%TEMP%\opencode\cbt-stage0-full-backup`

Key files:

- `manifest.json` — SHA-256 hashes for every artifact.
- `tables.json`, `columns.json`, `constraints.json`, `indexes.json`, `triggers.json`, `functions.json`, `policies.json`, `grants` files.
- `data_<table>.json` — exported rows for each of the 36 public base tables.
- `table_counts.json` — expected row counts.
- `storage_buckets.json`, `storage_policies.json`, `storage_objects.json`.
- `auth_users_safe.json` — non-secret auth metadata only.
- `local_migration_files.json` — hashes of the 39 local migration files.

Integrity check: re-run a SHA-256 comparison against `manifest.json` before any restore.

---

## 2) Restore target options

### Option A — separate Supabase staging project (preferred)

Create a new Supabase project in the same organization/region, then restore schema/data into it. This requires explicit authorization if project creation may affect billing.

### Option B — local Supabase CLI stack

A local CLI stack can be used if Docker is installed and running. This machine currently has no confirmed Docker/`pg_dump` availability, so this is currently blocked.

### Not allowed

- Restoring into `jopfjgtcyszqsczorfca`.
- Running destructive commands against production.
- Repairing migration history automatically.
- Printing or committing credentials.

---

## 3) Restore order

1. **Prepare staging**
   - Record staging project ref/name.
   - Use staging-only API URL and keys.
   - Confirm staging is empty or intentionally disposable.

2. **Create database structure**
   - Create required extensions.
   - Create enums from `enums.json`.
   - Create base tables and columns from `tables.json` and `columns.json`.
   - Add primary keys, foreign keys, unique and check constraints from `constraints.json`.
   - Add sequences and set last values from `sequences.json`.

3. **Restore programmability**
   - Create functions from `functions.json`, preserving argument names and return types.
   - Recreate triggers from `triggers.json`.
   - Recreate indexes from `indexes.json` after data load where appropriate.
   - Recreate RLS enable/force settings from `rls.json`.
   - Recreate public RLS policies from `policies.json`.

4. **Restore data**
   - Load rows from each `data_<table>.json`.
   - Preserve primary keys and source IDs.
   - Preserve timestamps and JSONB values exactly.
   - Reconcile row counts against `table_counts.json`.

5. **Restore storage metadata**
   - Create buckets from `storage_buckets.json`.
   - Recreate storage policies from `storage_policies.json`.
   - Storage object count is currently zero. If objects are added before a future restore, export binaries separately.

6. **Restore auth access for testing**
   - Do not import auth secrets from reports.
   - Recreate test users in staging using dashboard/Auth admin.
   - Use sandbox credentials only.
   - Map test users to expected profile roles after restore.

7. **Restore application configuration**
   - Point a separate staging frontend at the staging Supabase URL/keys.
   - Do not reuse production keys.
   - Use test Paystack keys only.

---

## 4) Post-restore database verification

Run these checks in staging:

```sql
select count(*) from information_schema.tables
where table_schema='public' and table_type='BASE TABLE';
-- expected: 36

select count(*) from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public';
-- expected: 67

select count(*) from pg_policies where schemaname='public';
-- expected: 33

select count(*) from pg_indexes where schemaname='public';
-- expected: 80

select count(*) from information_schema.triggers where trigger_schema='public';
-- expected: 26
```

Critical row-count check:

```sql
select
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.schools) as schools,
  (select count(*) from public.settings) as settings,
  (select count(*) from public.platform_settings) as platform_settings,
  (select count(*) from public.exams) as exams,
  (select count(*) from public.exam_attempts) as exam_attempts,
  (select count(*) from public.practice_pins) as practice_pins,
  (select count(*) from public.practice_pin_orders) as practice_pin_orders,
  (select count(*) from public.practice_attempts) as practice_attempts,
  (select count(*) from public.payments) as payments;
```

Expected: `2, 1, 1, 1, 18, 0, 1, 1, 1, 0`.

Critical RPC signatures must match production:

```sql
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'start_exam','submit_exam','practice_tests',
    'start_practice_test','submit_practice_test',
    'check_practice_pin','my_practice_pin_status'
  )
order by p.proname;
```

---

## 5) Staging application smoke test

Verify and record:

- [ ] Login with staging admin test account.
- [ ] Login with staging applicant/student test account.
- [ ] Student dashboard loads.
- [ ] Examination list loads from staging.
- [ ] Demo CBT loads at `/exam?demo=1` with no year selector.
- [ ] Paid practice CBT loads at `/read-cbt-test` with category/year selectors.
- [ ] Practice PIN validation succeeds for a staging test PIN and fails for invalid PIN.
- [ ] `start_exam` and `submit_exam` signatures work.
- [ ] `start_practice_test` and `submit_practice_test` signatures work.
- [ ] Results page loads.
- [ ] Admin CBT builder loads and can read existing questions.
- [ ] Payment-related admin interfaces load in sandbox/test mode.
- [ ] No production Paystack live keys are present in staging.

Do not process live payments.

---

## 6) Success criteria

Staging restore is successful only when:

- All structural counts match production.
- Critical row counts match production.
- Critical RPC signatures match production.
- Authentication and primary user journeys pass on staging.
- All differences are documented and accepted.
- No production data or schema was modified.

Only after these pass can the Stage 0 backup/restore gate be marked **VERIFIED**.
