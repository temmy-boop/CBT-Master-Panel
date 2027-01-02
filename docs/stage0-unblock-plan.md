# Stage 0 Unblock Plan (Action Required)

**Project:** CBT Master Panel — Supabase `jopfjgtcyszqsczorfca` (EU West, Postgres 17)  
**Date:** 2027-01-01  
**Current decision:** **NO-GO — no production schema/RLS/RPC/table change has been applied.**  
**Rule:** No subscription upgrade, PITR add-on purchase, staging project creation, or production apply without explicit owner authorization.

This document lists the exact remaining actions to reach GO. Everything possible without dashboard authorization has already been done (see §1).

---

## 1) Work completed locally on 2027-01-01

| Item | Result |
|---|---|
| Fresh read-only logical data snapshot | `.stage0-backup/2027-01-01T14-14-22-481Z/` (gitignored), 36 public tables, **44 rows**, 0 failures, 38 hashed files, manifest SHA-256 `7C4401C6AC2C3FA5B9B7A780EA759EDE4809A71442DB6303073D9BAAA7800288`; all 38 files re-read and hash-verified. |
| Proof no Stage 1 SQL is applied | All five `stage1_*` RPCs return PostgREST `HTTP 404` (`stage1_readiness`, `stage1_admin_migration_status`, `stage1_admin_feature_flags`, `stage1_admin_entitlement_summary`, `stage1_admin_security_status`). |
| Local migration baseline | 48 SQL files: 39 baseline versions + 9 prepared-but-unapplied Stage 1 packs; SHA-256 index in `local_migration_hashes.json`. |
| Static safety preflight | `node scripts/stage1-preflight.cjs` → **OVERALL: PASS** (11 SQL checks + 13 required documents). |
| Super Admin UI | Stage 1 readiness link/route hidden behind `src/lib/stage0Gate.ts` (`STAGE0_APPROVED = false`), deployed live; no more `Could not find the function public.stage1_*` console errors. |

**Important correction to prior evidence:** the earlier 57-file export at `%TEMP%\opencode\cbt-stage0-full-backup` (manifest `CC8360B2…E424`) was removed by local temp cleanup. Its SHA-256 remains documented in `docs/backup-evidence-stage0.md`, but the files are no longer on disk. The new `.stage0-backup/` snapshot is durable and gitignored, but is **data-only logical JSON** — it does **not** include DDL, auth password hashes, storage binaries, or a physical restore point. G1 and G3 therefore remain unresolved.

---

## 2) Fresh blocker discovered: Supabase PATs are expired

Both stored tokens in the local keys file now return `HTTP 401 {"message":"Invalid access token"}` on all Supabase Management API endpoints (`/v1/projects`, `/v1/projects/{ref}/database/backups`, `/v1/projects/{ref}/database/pitr`, `/v1/organizations`).

**Owner action:** create a new Personal Access Token in Supabase Dashboard → Account → Access Tokens → **Generate new token** (scopes: read/write for projects, database, backups; organization read). Replace `SupaBaseToken` in `C:\Users\US\Desktop\CBT Exam Panel_Keys.txt`. Do not paste the token into chat or commit it.

With a valid PAT we can verify G1/G3 API state directly and attempt a staging restore.

---

## 3) Gate-by-gate actions

### G1 — Recoverable backup / PITR (owner decision + dashboard action)
1. Open Supabase Dashboard → **Project Settings → Database → Backups**.
2. Check whether a managed daily backup exists and can be restored. Previous API state: `walg_enabled=true`, `pitr_enabled=false`, `backups=[]`, `physical_backup_data={}`.
3. Decide and authorize one:
   - **Option A (recommended):** enable **Point in Time Recovery (PITR)** (~$100/month for 7-day retention on Pro). This gives a proven restore point and satisfies G1.
   - **Option B:** confirm a dashboard-visible physical backup/restore point with a downloadable or restorable artifact.
4. Confirm current plan (Free / Pro / Team) in **Organization → Billing**. Do not purchase an upgrade without telling me explicitly.

### G3 — Staging restore (owner authorization + fresh PAT)
Pick one route:
- **Route A (Supabase-hosted staging):** Dashboard → **Restore to new project** from the G1 restore point, or create a separate staging project (Free plan allows up to 2 active projects; on Pro/Team an added Micro project costs ~$10/month) and restore the verified backup. Note: prior Management API project creation returned `403 Forbidden` with the old token; a fresh owner PAT is required.
- **Route B (local PostgreSQL):** install Docker/Podman or `psql`/`pg_dump` on this machine, restore the verified backup into a local Postgres 17 instance. This also unlocks native `supabase db dump` (currently blocked by `DockerRunError`).

### G4 & G15 — Staging smoke test + QA gate (after G3)
Run `docs/backup-restore-runbook.md` smoke checks S1–S11 and `scripts/stage1-qa-integrity-checks.sql` §1–12 on the restored staging DB. Evidence file: `docs/stage1-qa-staging-checklist.md` sign-off.

### G5 — Migration-history parity (strategy; no production action until GO)
Facts: local repo has 39 baseline versions + 9 prepared Stage 1 versions. Remote `supabase_migrations.schema_migrations` was not visible and remote app history was empty/unconfirmed, while the 39 baseline objects demonstrably exist in production.

**Approved reconciliation strategy (requires your sign-off):**
1. **Never run** `supabase db push`, `supabase db reset`, or `supabase db pull --local` against production.
2. On **staging only**, reconcile the 39 baseline versions into `supabase_migrations.schema_migrations` (via `supabase migration repair --status applied` or equivalent explicit INSERT of the 39 known-applied versions), then run `scripts/stage0-repair-verify.sql` to confirm every baseline object exists.
3. Apply the 9 prepared Stage 1 SQL packs **one at a time** in the exact order of `docs/stage1-apply-command-sheet.md`, running each post-verify SQL after its step.
4. Mirror the resulting `schema_migrations` rows into production **only** inside the approved apply window, with the same baseline-first ordering.

### G13 & G14 — Operator, freeze and explicit approval
- Name the operator (you or a named assistant) and confirm a no-manual-schema-edits freeze window.
- Give written apply scope, e.g.: **“Apply Steps 2–10 to production on project jopfjgtcyszqsczorfca.”**
- Use the sign-off template in `docs/stage1-go-no-go-checklist.md` §6.

### Re-enabling the read-only status page
`src/lib/stage0Gate.ts` has one switch: `STAGE0_APPROVED`. After GO and apply, flipping it to `true` restores the `/admin/migration` Super Admin / Admin link and route. It stays `false` while Stage 0 is NO-GO.

---

## 4) Owner decisions recorded (2027-01-02)

| Gate | Decision | Effect |
|---|---|---|
| G1 — PITR / proven restore point | **DEFERRED** by owner | No PITR purchase or dashboard backup change. G1 remains NO-GO. |
| G3 — Staging restore | **DEFERRED** by owner | No staging project created, no Docker installed. G3, G4 and G15 remain NO-GO. |
| G5 — Migration-history parity | **STRATEGY APPROVED** by owner | Baseline-first reconciliation (39 known-applied baseline versions → 9 prepared Stage 1 packs, one at a time, never `supabase db push` on production) is approved as the plan; **not executed** because staging (G3) is deferred. |

**Current status:** Stage 0 remains **NO-GO** — no production schema, RLS, RPC, table or policy change; no new Supabase project or paid add-on. The `/admin/migration` surface stays hidden behind `STAGE0_APPROVED = false`.

**To resume later:** authorize G1 and G3, supply a fresh owner PAT, then execute G5 + G4/G15 on staging, name an operator/freeze (G13), and give explicit written production apply confirmation (G14).
