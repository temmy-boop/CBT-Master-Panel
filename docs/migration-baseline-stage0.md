# Stage 0 Baseline & Safety Report (Read-only)

**Project:** CBT Master Panel (`cbt-master-panel`)  
**Supabase ref:** `jopfjgtcyszqsczorfca` (EU West, Postgres 17, project status ACTIVE_HEALTHY)  
**Date:** 2026-12-21 (local audit)  
**Scope:** Baseline/safety gate only. **No schema changes. No migrations executed. No destructive DDL.**  
**Evidence source:** local repo (`supabase/migrations/*`, code) + read-only Supabase Management API/SQL introspection. A machine-readable snapshot was saved locally during audit to `%TEMP%\opencode\cbt-db-snapshot2.json` (not committed).

---

## 1) Safety gate status (MANDATORY)

| Gate | Status | Evidence / note |
|---|---|---|
| Backup availability verified | **PARTIAL / NOT VERIFIED RECOVERABLE** | Management API reported `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`, `physical_backup_data={}`. This is not a verified recoverable backup. |
| PITR status/retention verified | **PARTIAL** | API reports PITR disabled (`pitr_enabled=false`); no retention evidence available via API response. Confirm in Supabase dashboard/plan. |
| Recoverable baseline backup created | **PARTIALLY VERIFIED** | Independent logical export created and integrity-verified; see `docs/backup-evidence-stage0.md`. It is not a full physical restore point. |
| Backup restored to separate staging environment | **BLOCKED** | No staging restore performed. Native CLI dump is blocked by missing Docker/Podman; staging project API creation returned 403 with the existing token. |
| Restored app+DB verified usable | **BLOCKED** | Depends on staging restore. |
| Recovery procedure documented | **DRAFTED** | Runbook: `docs/backup-restore-runbook.md`. Requires a real restore test. |
| Destructive DDL frozen | **PASS (for this workstream)** | No DDL/DML schema changes executed; no migration applied. |

**Stage 0 exit decision:** **DO NOT PROCEED to Stage 1** until backup/recovery is verified by an actual staging restore and the migration-history/drift items below are reconciled.

---

## 2) Read-only live DB inventory (verified)

### Counts
- Public base tables: **36**
- Public functions: **67** (15 critical RPCs checked by signature)
- RLS policies: **33**
- Indexes: **80**
- Triggers: **26**
- RLS enabled on all public base tables: **YES** (no public table with RLS off)

### Public base tables (live)
`admission_sequences, applications, audit_logs, cutoffs, exam_attendance, exam_attempts, exam_centres, exam_scores, exam_sittings, exam_subjects, exams, fee_structures, job_applications, job_openings, letters, message_log, notifications, parent_children, parents, payments, pin_orders, pins, platform_settings, portal_state, practice_attempts, practice_pin_orders, practice_pins, profiles, receipts, school_state, school_subscriptions, schools, sessions, settings, students, subscription_plans`

### Storage buckets (live)
- `applicant-documents` (private)
- `job-cvs` (private)
- `public-assets` (public)

### Critical data counts (live)
- `profiles=2`, `schools=1`, `settings=1`, `platform_settings=1`
- `exams=18` (published; 2 each: BECE, COMMON_ENTRANCE, GCE, JAMB, JOB, NABTEB, NECO, POST_UTME, WAEC)
- `practice_pins=1`, `practice_pin_orders=1`, `practice_attempts=1`
- `applications=0`, `exam_attempts=0`, `payments=0`, `pin_orders=0`, `job_applications=0`, `school_subscriptions=0`

### Critical RPC signatures (live; must remain backward-compatible)
- `admin_save_exam(p jsonb) => exams`
- `app_role() => text`
- `check_practice_pin(p_code text) => boolean`
- `has_role(VARIADIC roles text[]) => boolean`
- `my_exams() => jsonb`
- `my_practice_pin_status() => jsonb`
- `my_school_id() => uuid`
- `my_subscription() => jsonb`
- `practice_tests() => jsonb`
- `require_staff(VARIADIC roles text[]) => void`
- `school_context(p_slug text) => jsonb`
- `start_exam(p_exam uuid) => jsonb`
- `start_practice_test(p_exam uuid, p_code text) => jsonb`
- `submit_exam(p_attempt uuid, p_answers jsonb) => jsonb`
- `submit_practice_test(p_attempt uuid, p_answers jsonb) => jsonb`

### RLS observations (live)
- RLS enabled on all public tables.
- No direct client policies on sensitive tables: `platform_settings`, `practice_pins`, `practice_pin_orders`, `practice_attempts` (service/RPC-only pattern) — **good**.
- `settings` has public SELECT; `profiles` has SELECT + self UPDATE; `exams/exam_attempts/job_openings/job_applications/schools/school_subscriptions/applications/payments/pins/pin_orders` have scoped SELECT policies.
- Full policy-by-policy review against least privilege is still required before Stage 1+.

---

## 3) Live-vs-local drift report (initial)

### 3.1 Migration history
- Local migration files: **39** (`supabase/migrations/20261202000001_*` through `20261220000003_*`).
- Live SQL query could **not** find `supabase_migrations.schema_migrations` (only `auth.schema_migrations` and `realtime.schema_migrations` visible). 
- **Drift status:** migration-history parity **UNCONFIRMED**. Confirm applied versions via Supabase Dashboard/CLI migration history before Stage 1.

### 3.2 Table/model naming reconciliation
- Initial audit assumption incorrectly expected `interview_slots`, `interview_bookings`, `recruitment_attempts` as separate tables.
- Actual local migrations implement recruitment using `job_openings`, `job_applications` (with interview columns added in `20261204000032_recruitment_cv_interviews.sql`) and `exam_attempts.job_application_id` (recruitment attempts tracked in exam attempts / related RPCs). Live DB matches this pattern (has `job_openings`, `job_applications`, no separate `recruitment_attempts/interview_*` tables).
- **Action:** treat as naming reconciliation item, not missing-table drift. Confirm with product/code owners before designing new recruitment entities.

### 3.3 Confirmed schema facts relevant to migration safety
- `exams.questions` is JSONB (embedded questions/options/correctOption) — denormalized source of truth today.
- `exam_attempts` contains `question_order`, `option_order`, `job_application_id` (live) in addition to earlier base fields.
- `practice_attempts` contains `pin_hash` (live) and no `practice_pin_id` column; code/migrations must be reconciled carefully during entitlement backfill.
- `settings` is singleton (`id=1`) and contains `practice_pin_price`.
- `schools` includes Paystack key/mode fields; `platform_settings` stores platform Paystack/maintenance mode fields.

### 3.4 Drift checks still required (before Stage 1)
- Full column-by-column diff: live DB vs every local migration DDL.
- Full function/RPC body diff: live vs local `create or replace function` definitions (signatures matched for critical RPCs; bodies not diffed).
- Full RLS policy diff (policy expressions/roles) and trigger/constraint diff.
- Confirm no live-only objects (manual hotfix functions/tables/policies) outside migrations.
- Confirm storage bucket policies in live project match migration intent.

---

## 4) Backup & recovery runbook (draft — must be executed/tested)

> Do not mark complete until a real staging restore is performed.

1. **Pre-change snapshot (operator):** In Supabase dashboard, confirm backup/PITR status and retention for project `jopfjgtcyszqsczorfca`. Export/confirm latest recoverable backup point.
2. **Create staging restore target:** restore backup/PITR to a separate staging Supabase project/instance (never production).
3. **Post-restore verification checklist:**
   - App boots against staging (`VITE_SUPABASE_URL/ANON_KEY` pointed to staging).
   - Auth login works (admin + applicant test accounts).
   - `practice_tests()` returns published rows; `check_practice_pin` behaves as expected.
   - `start_exam`/`submit_exam` and `start_practice_test`/`submit_practice_test` signatures and basic flows work.
   - Admin settings/subscriptions/CBT builder load.
   - Counts match baseline for critical tables (`profiles, schools, settings, exams, practice_pins, practice_pin_orders, practice_attempts, payments, applications`).
4. **Recovery record:** capture backup id/time, restore time, staging ref, verifier, and pass/fail.
5. **Only after pass:** mark Stage 0 gates 1-3/5 complete in migration ledger.

---

## 5) Destructive-DDL freeze (active)

Allowed in this program (after gates pass): additive tables/columns/indexes/functions/views/policies, additive enum values, idempotent backfills, compatibility wrappers.
Forbidden: `DROP TABLE/COLUMN`, destructive renames, type rewrites that lose data, table rewrites without rollback, deleting legacy records, replacing payment/PIN source-of-truth tables.

---

## 6) Migration ledger (initialized)

See `docs/migration-ledger.md`. No migration entries executed yet.

## 7) Stage 1 preconditions (blocked until all pass)
- [ ] Backup availability verified in dashboard (with artifact/PITR evidence)
- [ ] Staging restore completed and app/DB smoke-verified
- [ ] Migration-history parity confirmed (CLI/dashboard)
- [ ] Full live-vs-local schema/function/policy/trigger drift diff completed
- [ ] Recruitment model naming reconciled (`job_applications/exam_attempts` vs proposed separate tables)
- [ ] Baseline report approved

**Next safe step after approval:** complete remaining drift diff (function bodies/policies/triggers/columns) and record backup/staging-restore evidence; then propose Stage 1 additive migration pack (reference + tenancy foundations) for review — still no destructive DDL.
