# Stage 0 Final Report — Backup, Restore and Production Drift Verification

**Project:** CBT Master Panel  
**Supabase ref:** `jopfjgtcyszqsczorfca`  
**Region:** EU West (`eu-west-1`)  
**Database:** PostgreSQL 17.12  
**Current status:** ACTIVE_HEALTHY  
**Report date:** 2026-12-21  
**Decision:** **NOT APPROVED — STAGE 1 REMAINS BLOCKED**

---

## 0) Scope and safety statement

This Stage 0 work was read-only with respect to production schema and data.

No migrations were applied.  
No schema changes were executed.  
No destructive DDL was executed.  
No production rows were inserted, updated or deleted.  
No production policies or functions were modified.  
No production Paystack keys, tokens, passwords or secret values are printed in this report.  
No credential-bearing artifacts were added to the repository.

A separate staging project creation was attempted after authorization, but the available Supabase token returned `403 Forbidden`. Per instruction, the existing token was maintained and staging creation was not pursued through another credential path.

---

## 1) Final gate matrix

| Requirement | Status | Summary |
|---|---|---|
| Backup availability | **PARTIALLY VERIFIED** | API shows WAL-G enabled, PITR disabled, no listed backups. Dashboard/plan confirmation still required. |
| PITR configuration | **PARTIALLY VERIFIED** | `pitr_enabled=false`. Eligibility and retention by plan documented, but not confirmed in dashboard. |
| Independent backup status | **PARTIALLY VERIFIED** | Logical JSON export created with schema, functions, policies, triggers, storage/auth-safe metadata and all public rows; not a full physical restore point. |
| Backup integrity results | **VERIFIED** | 57 files re-read; all sizes, SHA-256 hashes and JSON parsing checks passed. |
| Staging restoration results | **BLOCKED** | No separate staging project exists; API creation returned 403; no Docker/Podman for local stack. |
| Restored application smoke test | **BLOCKED** | Depends on staging restoration; not performed. |
| Migration-history parity | **NOT VERIFIED** | Remote app migration history is empty; 39 local versions cannot be proven applied. Contiguous unapplied block detected. |
| Full schema drift report | **VERIFIED** | Drift documented from full read-only introspection; breaking gaps identified. |
| Recruitment model reconciliation | **VERIFIED** | Actual `job_openings`/`job_applications`/`exam_attempts.job_application_id` model reconciled. |
| RLS security findings | **VERIFIED** | 33 public policies reviewed; critical cross-tenant and answer-exposure risks documented. No production policy changed. |
| Recovery documentation | **PARTIALLY VERIFIED** | Runbook written; not proven by an actual staging restore. |
| **Overall Stage 0** | **NOT APPROVED** | Recoverable backup and staging restore/smoke test not proven; migration history unconfirmed. |

---

## 2) Backup availability and PITR

### Observed API evidence

`GET /v1/projects/{ref}/database/backups` returned:

- `region = eu-west-1`
- `walg_enabled = true`
- `pitr_enabled = false`
- `backups = []`
- `physical_backup_data = {}`

Additional probes found no accessible scheduled-backup list, backup download, restore-point, PITR, billing, subscription or add-on endpoints for the available token.

### Plan/retention evidence from Supabase documentation

| Plan | Automatic daily backups | Retention | PITR |
|---|---:|---:|---|
| Free | Not included | None | Not included |
| Pro | Included | 7 days | Paid add-on |
| Team | Included | 14 days | Paid add-on |
| Enterprise | Included/custom | Custom | Paid add-on |

PITR pricing documented by Supabase:

| Retention | Approximate monthly cost |
|---:|---:|
| 7 days | about $100/month |
| 14 days | about $200/month |
| 28 days | about $400/month |

The current plan and dashboard backup state remain **NOT VERIFIED** because the token cannot read organization billing/entitlements.

### Storage separation

Database backups do not include Storage object binaries. Current live buckets are:

- `applicant-documents` — private, versioning disabled
- `job-cvs` — private, versioning disabled
- `public-assets` — public, versioning disabled

Current storage object count is zero, but bucket definitions and policies were exported.

**Classification:** Backup availability/PITR = **PARTIALLY VERIFIED**. No charges, upgrades or PITR purchases were made.

---

## 3) Independent database backup

A local logical baseline was exported through the Supabase Management API to:

`%TEMP%\opencode\cbt-stage0-full-backup`

It contains:

- 36 public base table definitions.
- All public columns, constraints, indexes, triggers, sequences and enums.
- 67 public function definitions.
- 33 public RLS policy expressions.
- Table and function grants.
- Storage bucket metadata and storage policies.
- Auth schema table list and safe auth user metadata.
- Selected database configuration settings.
- Full row data for all 36 public tables.
- Hash manifests for export files and the 39 local migration files.

Total public rows exported: **40**.

A native `supabase db dump` was attempted. The CLI authenticated, but the dump step failed because Docker/Podman is not installed:

- `schema.sql`: failed with `DockerRunError`.
- `data.sql`: failed with `DockerRunError`.

### Integrity

| Check | Result |
|---|---|
| All 57 manifest files present | PASS |
| All file sizes match manifest | PASS |
| All SHA-256 hashes match manifest | PASS |
| All files parse as JSON | PASS |
| All 36 public tables have data files | PASS |
| Missing data tables | None |

Manifest SHA-256:

`CC8360B201C7C7A1E8AED65AA84CE7987294F26950900DAAED40ED0E9EA7E424`

### Excluded

Not included in the independent logical export:

- Auth password hashes and auth secrets.
- Storage object binaries.
- Vault encryption keys.
- Edge Function secrets.
- Credentials.
- Supabase platform configuration outside SQL-visible settings.

**Classification:** Independent logical export = **PARTIALLY VERIFIED**; integrity = **VERIFIED**; complete restore point = **NOT VERIFIED**.

---

## 4) Staging restoration

No separate staging Supabase project existed in the account. `GET /v1/projects` listed only production.

`POST /v1/projects` was attempted with the authorized intent to create `cbt-master-panel-stage0-staging`, but the response was:

- HTTP `403 Forbidden`

The available token also returned `403 Forbidden` for organization, entitlement and billing endpoints. Local staging via Supabase CLI is also blocked because Docker/Podman is unavailable.

Per instruction, the existing Supabase access token was maintained. No alternative credential or billing path was used.

**Classification:** Staging restoration = **BLOCKED**.

---

## 5) Staging application smoke test

Not performed because staging restoration is blocked.

The following checklist remains outstanding in `docs/backup-restore-runbook.md`:

- Admin login.
- Student/applicant login.
- Student dashboard.
- Examination listing.
- Demo CBT at `/exam?demo=1`.
- Paid practice CBT at `/read-cbt-test`.
- Practice PIN validation.
- Exam initiation/submission.
- Results.
- Admin CBT builder.
- Payment interfaces in sandbox mode.

Prior live checks of the paid practice flow do not satisfy this staging requirement.

**Classification:** Staging application smoke test = **BLOCKED**.

---

## 6) Migration-history reconciliation

### Remote history sources

- Management API migration history: `[]`.
- `public.supabase_migrations.schema_migrations`: absent.
- `auth.schema_migrations`: 85 internal GoTrue versions, max `20261116120000`.
- `realtime.schema_migrations`: 101 internal versions, max `20261208120000`.
- `storage.migrations`: 84 internal versions, latest `2026-12-18`.
- Branches: none.

These internal platform histories do not record the 39 local application migrations.

### Local ordering

- Local migration files: **39**.
- All version prefixes are unique.
- All versions are strictly increasing.
- Only a cosmetic suffix reuse exists between `20261203000011_*` and `20261219000011_*`; full versions are unique.

### Representation in production

| Migration group | Status |
|---|---|
| `0001`–`0010`, `0016`–`0035`, plus the 4 December 19/20 migrations | **VERIFIED** represented by live schema objects |
| `20261203000011_admission.sql` | **PARTIALLY VERIFIED** — `next_admission_no()` exists; `admin_admit_application()` absent |
| `20261203000012_scoring.sql` | **NOT VERIFIED** — scoring/cutoff/outcome functions absent |
| `20261203000013_sittings_results.sql` | **PARTIALLY VERIFIED** — `admin_publish_results` and `public_result` exist; sitting/attendance functions absent |
| `20261203000014_letters.sql` | **NOT VERIFIED** — `issue_letter` and `verify_letter` absent |
| `20261203000015_notifications.sql` | **NOT VERIFIED** — `applications.admission_notice_sent_at` and `message_log_created_idx` absent |

Absent functions confirmed from the live function export:

- `admin_admit_application(uuid,jsonb)`
- `admin_save_scores`
- `admin_import_scores`
- `admin_save_cutoff`
- `admin_compute_outcomes`
- `admin_save_sitting`
- `admin_delete_sitting`
- `admin_set_attendance`
- `issue_letter(uuid,text)`
- `verify_letter(text)`

Nine of these are called by existing UI pages. No `DROP FUNCTION` statements exist locally for them, so migrations 11–15 appear never to have been applied.

No remote-only application migration versions were found. No extra public tables/columns/functions/policies were detected beyond local intent. Data drift exists in `platform_settings` runtime keys and `settings.practice_pin_price = 500.00` versus local default `1000`.

**Classification:** Migration-history parity = **NOT VERIFIED**. Do not run `db push`, `reset`, or migration repair until a reviewed reconciliation strategy is approved.

---

## 7) Full live-to-local schema drift report

### Live inventory

- Public base tables: **36**
- Public functions: **67**
- Public RLS policies: **33**
- Public indexes: **80**
- Public triggers: **26**
- Public constraints: **159**
- Public sequences: **1**
- RLS enabled: **all 36 public tables**

### Breaking drift

1. **10 missing RPCs** from migrations 11–14, 9 actively used by the UI.
2. **Missing column**: `public.applications.admission_notice_sent_at`.
3. **Missing index**: `public.message_log_created_idx`.

These are schema/application contract gaps. They do not appear to be destructive drift; they look like unapplied migrations.

### Aligned areas

- All 36 public table names align.
- All enums align.
- Constraints and triggers align except the migration 15 artifacts listed above.
- `exams.questions` JSONB shape aligns:
  - keys: `id`, `text`, `options`, `correctOption`
  - `options` elements are strings
  - `correctOption` is numeric
  - 18 papers, 12 questions each
- `exam_attempts.question_order`, `option_order` and `job_application_id` align with migration 28.
- `practice_attempts.pin_hash` is present and consistent with hashing in `create-practice-pin` and PIN RPCs.
- `practice_pins`, `practice_pin_orders` and `settings.practice_pin_price` align structurally.
- School and platform Paystack configuration align structurally; live mode is `test`.
- Practice paper catalogue aligns with the seed data: 18 papers, 2023–2025.
- All 67 functions set `search_path`.

### Data integrity note

`auth.users = 3`, `public.profiles = 2`. One auth user has no profile row. Auth triggers exist and match migrations, so this is likely historical data drift rather than missing trigger logic.

**Classification:** Drift report = **VERIFIED**. Drift remediation = **NOT STARTED**.

---

## 8) Recruitment model reconciliation

The blueprint's conceptual names `recruitment_attempts`, `interview_slots` and `interview_bookings` are not present in production or local migrations.

Actual architecture:

| Concern | Existing object |
|---|---|
| Vacancy | `public.job_openings` |
| Application/candidate | `public.job_applications` |
| Interview fields | `job_applications.interview_at`, `interview_location`, `interview_notes` |
| Invitation message | `job_openings.invitation_message` |
| Recruitment paper | `exams.purpose = 'RECRUITMENT'` with `job_opening_id` |
| Recruitment attempt | `exam_attempts.job_application_id` |
| Status transition | `submit_exam()` moves `INVITED` → `TESTED` |

Recommended decision: preserve the actual model; do not create duplicate recruitment tables without a new approved functional requirement. Any future normalized interview model must be additive and backfilled with source IDs.

Full detail: `docs/recruitment-model-reconciliation.md`.

**Classification:** Recruitment reconciliation = **VERIFIED**.

---

## 9) RLS and security findings

### Critical / high findings

| Severity | Object | Finding |
|---|---|---|
| High | `exams.exams_read` | Policy has no published-status check and no ordinary-user role gate. Any authenticated profile with matching `school_id` can directly `SELECT exams.questions`, including `correctOption`, bypassing `start_exam()` answer stripping. Current applicant profiles have null `school_id`, so immediate candidate abuse is not demonstrated. |
| High | `profiles.profiles_read` | Staff branch has no `my_school_id()` predicate; any non-super staff role can read profiles across tenants. |
| High | `letters.letters_read` | Staff branch has no school scope; cross-tenant letter metadata/reference/verification data may be readable. |
| High | `admin_save_paystack_keys` / `admin_paystack_status` | SECURITY DEFINER and granted to `authenticated`; role check allows school-scoped `ADMIN` to modify/read global platform Paystack configuration. |
| Medium | `parent_children`, `exam_attendance`, `exam_sittings`, `message_log`, `pin_orders`, `pins`, `receipts` | Several staff policies are role-only without school scoping. |
| Medium | `check_practice_pin`, `start_practice_test` | PINs are reusable: `used_at` is checked but never set; unassigned PINs are accepted by any signed-in user. |
| Medium | `public_result(text,date)` | SECURITY DEFINER and granted to `anon`; result lookup by exam number + date of birth with no DB rate limiting. |
| Medium | `storage.objects` / `applicant_docs_read_own` | Staff branch lacks school-folder check, unlike `job_cvs_staff_read`. |
| Low | `resolve_login_email(text)` | Anonymous staff email/username enumeration path. |
| Low | `settings`, `school_state`, `portal_state`, `sessions` | Publicly readable branding/config/session state. No Paystack secret exposure was found. |

### Controls confirmed

- All 36 public tables have RLS enabled.
- 31 public policies are SELECT; 2 are UPDATE; none allow public INSERT/DELETE.
- Sensitive tables have no direct `anon`/`authenticated` grants:
  - `platform_settings`
  - `practice_pins`
  - `practice_pin_orders`
  - `practice_attempts`
  - `admission_sequences`
- All 67 public functions set `search_path`.
- `require_staff(...)` is not executable by `anon`/`authenticated`.
- No verified role-escalation path was found.
- `profiles.role` and `profiles.school_id` are not client-writable.

Practical cross-tenant JWT testing was not performed because staging is blocked. Findings are based on exact live policy expressions, grants and function bodies.

**Classification:** Security review = **VERIFIED/documented**. Remediation = **NOT STARTED**.

---

## 10) Remaining blockers

Stage 0 cannot pass until all of the following are resolved:

1. **Recoverable backup**
   - Confirm dashboard backup/PITR state and plan.
   - Create/confirm a restore point that has been proven recoverable.

2. **Staging restore**
   - Create/use a separate Supabase project.
   - Current token cannot create projects (`403 Forbidden`).
   - No Docker/Podman for local CLI restore.

3. **Application smoke test**
   - Connect a staging frontend.
   - Run the full checklist in `docs/backup-restore-runbook.md`.

4. **Migration-history reconciliation**
   - Remote app migration history is empty.
   - Local migrations 11–15 are not fully represented.
   - Must not repair automatically.

5. **Drift remediation plan**
   - Decide how to handle 10 missing RPCs, missing column and missing index without destructive migration behavior.

6. **Security remediation plan**
   - Decide how to address answer-key exposure, cross-tenant staff policies, global Paystack key access, PIN reuse and anonymous enumeration.

---

## 11) Recovery documentation

Available documents:

- `docs/backup-evidence-stage0.md` — independent export evidence and integrity.
- `docs/backup-options-stage0.md` — plan/PITR options and costs.
- `docs/backup-restore-runbook.md` — staging restore and smoke-test procedure.
- `docs/migration-baseline-stage0.md` — initial baseline.
- `docs/recruitment-model-reconciliation.md` — recruitment naming decision.
- `docs/migration-ledger.md` — governance ledger.
- `docs/stage0-final-report.md` — this report.

The recovery procedure is documented but **not yet proven by an actual restore**.

---

## 12) Final decision

**Stage 0 is NOT APPROVED.**

Stage 1 must not begin.  
No production schema modifications.  
No migrations.  
No destructive DDL.  
No production data transformations.  
No policy or function remediation in production until staging backup/restore is proven and a reviewed change plan is approved.

The priority remains protecting the existing CBT Master Panel before expanding its architecture.
