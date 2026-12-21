# Stage 1 / Repair Apply Runbook (Steps 2–7)

**Status:** PREPARED — NO PRODUCTION APPLY PERFORMED  
**Project:** CBT Master Panel (`jopfjgtcyszqsczorfca`)  
**Date prepared:** 2026-12-21

This runbook covers the locally prepared repair/Stage 1 packs. It is documentation only. Do not execute against production without explicit confirmation and a verified recoverable backup.

Governance companions: `docs/stage1-go-no-go-checklist.md` (gate decision + sign-off), `docs/stage1-apply-command-sheet.md` (exact operator commands), and `scripts/stage1-preflight.cjs` (local static preflight runner). Current decision: **NO-GO**.

---

## 1) Hard gates (stop conditions)

Do **not** apply if any of these are true:

- No verified recoverable backup / PITR restore point.
- No staging restore + smoke test completed.
- Migration-history reconciliation not approved (remote app migration history is currently empty/unconfirmed).
- Any SQL has not been reviewed.
- Any step would run destructive DDL (`DROP`, destructive rename, table rewrite, data delete/truncate).
- Operator cannot run post-verification SQL immediately after each step.

**Current state:** Stage 0 is **NOT APPROVED**. Steps 2–7 are prepared locally only.

---

## 2) What is included

| Step | Artifact | Purpose | DB apply? |
|---|---|---|---|
| 2 | `supabase/migrations/20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql` | Restore missing migration 11–15 RPCs/column/index (additive/idempotent) | Yes, when approved |
| 1 (foundation) | `supabase/migrations/20261221000001_stage1_reference_tenancy.sql` | Create Stage 1 reference/tenancy/snapshot/ledger/feature-flag tables + helper RPCs | Yes, when approved |
| 3 | `supabase/migrations/20261221000003_stage1_backfill_legacy_sources.sql` | Backfill legacy profiles/PIN ownership into Stage 1 tables + reconciliation rows | Yes, when approved |
| 4 | `supabase/migrations/20261221000004_stage1_rls_and_safe_reads.sql` | Least-privilege RLS/grants + feature-flag-gated safe read RPCs for Stage 1 | Yes, when approved |
| 5 | `src/pages/admin/MigrationStatus.tsx`, `src/App.tsx`, `src/components/layout/AppShell.tsx` | Read-only admin status page; Step 12 adds flag/entitlement/security readiness with graceful not-deployed states (no schema change) | No DB migration (frontend deploy only) |
| 6 | `supabase/migrations/20261221000005_stage1_backfill_question_bank_from_exams.sql` | Backfill `exams.questions` JSONB into normalized question bank tables | Yes, when approved |
| 7 | `supabase/migrations/20261221000006_stage1_delivery_config_and_attempt_snapshots.sql` | Delivery-config mapping + immutable attempt snapshot foundation | Yes, when approved |
| 9 | `supabase/migrations/20261221000007_stage1_compatibility_reads.sql` | Feature-flag-gated, answer-key-safe snapshot read RPCs; preserved RPC contracts unchanged | Yes, when approved (after Step 7) |
| 10 | `supabase/migrations/20261221000008_stage1_entitlement_payment_reconciliation.sql` | Additive entitlement backfill from existing PAID payment/PIN/subscription history | Yes, when approved (after Step 7) |
| 10 (prep only) | `docs/stage1-security-hardening-plan.md`, `scripts/stage1-security-audit.sql` | Security remediation plan + read-only audit; no policy/grant/function change | No DB apply in Step 10 |
| 13 | `supabase/migrations/20261221000009_stage1_admin_read_pack.sql` | Additive staff-only RPCs for admin flag/entitlement/security readiness consumed by Step 12 UI | Yes, when approved (after Step 10) |

Static check scripts:

- `scripts/check-stage0-repair-migration.cjs`
- `scripts/check-stage1-migration.cjs`
- `scripts/check-stage1-backfill-migration.cjs`
- `scripts/check-stage1-rls-migration.cjs`
- `scripts/check-stage1-question-bank-backfill.cjs`
- `scripts/check-stage1-snapshot-migration.cjs`
- `scripts/check-stage1-compat-reads.cjs`
- `scripts/check-stage1-entitlement-reconciliation.cjs`
- `scripts/check-stage1-admin-read-pack.cjs`

Preflight runner (runs all of the above + required-document checks):

- `scripts/stage1-preflight.cjs` → must print `OVERALL: PASS`

Closeout pack: `docs/stage1-phase-closeout.md` (master artifact index, apply graph, risk register, handoff packet); `scripts/check-stage1-closeout.cjs` validates ledger uniqueness and referenced artifacts.

Staging QA pack (after the approved migration set is applied to a restored staging target):

- `scripts/stage1-qa-integrity-checks.sql` → read-only assertions; expected results in `docs/stage1-qa-staging-checklist.md` §2
- `scripts/check-stage1-qa-integrity.cjs` → static coverage/disclosure check

Read-only verification SQL:

- `scripts/stage0-repair-verify.sql`
- `scripts/stage1-backfill-verify.sql`
- `scripts/stage1-rls-verify.sql`
- `scripts/stage1-question-bank-verify.sql`
- `scripts/stage1-snapshot-verify.sql`
- `scripts/stage1-compat-reads-verify.sql`
- `scripts/stage1-entitlement-verify.sql`
- `scripts/stage1-security-audit.sql`
- `scripts/stage1-admin-read-pack-verify.sql`

---

## 3) Preflight (before any apply)

1. **Confirm scope**: production apply is explicitly authorized.
2. **Backup gate**: confirm recoverable backup/PITR restore point in Supabase Dashboard.
3. **Staging gate**: restore to separate staging project and smoke test (see `docs/backup-restore-runbook.md`).
4. **Freeze**: no concurrent manual schema edits.
5. **Local static checks** (must all pass):

```powershell
cd "G:\CBT Exam Panel"
node scripts/check-stage0-repair-migration.cjs
node scripts/check-stage1-migration.cjs
node scripts/check-stage1-backfill-migration.cjs
node scripts/check-stage1-rls-migration.cjs
node scripts/check-stage1-question-bank-backfill.cjs
node scripts/check-stage1-snapshot-migration.cjs
node scripts/check-stage1-compat-reads.cjs
node scripts/check-stage1-entitlement-reconciliation.cjs
npx tsc --noEmit
```

6. **Capture pre-apply evidence** (read-only): run `scripts/stage0-repair-verify.sql` and save results.
7. **Preserved RPC contract check** (must remain unchanged):

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as result
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'start_exam','submit_exam','practice_tests','start_practice_test','submit_practice_test',
  'check_practice_pin','my_practice_pin_status'
) order by p.proname, args;
```

Stop if any preflight fails.

---

## 4) Execution order (when authorized)

Apply one step at a time. Verify after each step before continuing.

| Order | Step | Depends on | Pre-check | Apply | Post-verification | Stop condition |
|---:|---|---|---|---|---|---|
| 1 | Step 2 — Repair missing 11–15 objects | None | `check-stage0-repair-migration.cjs` PASS; pre-run `stage0-repair-verify.sql` | Apply `20261221000002_...sql` | Run `stage0-repair-verify.sql`; all 10 functions present; column/index present; preserved RPC signatures unchanged | Any missing function/column/index or preserved RPC signature changed |
| 2 | Step 1 — Stage 1 reference/tenancy foundation | None (safe before/after Step 2) | `check-stage1-migration.cjs` PASS | Apply `20261221000001_...sql` | Tables exist; RLS enabled; `stage1_readiness()` exists; no existing table changes | Missing table/RPC or existing object changed |
| 3 | Step 3 — Legacy backfill (roles/memberships/entitlements) | Step 1 | `check-stage1-backfill-migration.cjs` PASS; Step 1 verified | Apply `20261221000003_...sql` | Run `stage1-backfill-verify.sql`; counts reconcile; no duplicate source keys | Reconciliation mismatch, duplicates, or source-table mutation detected |
| 4 | Step 4 — Stage 1 RLS + safe reads | Step 1 | `check-stage1-rls-migration.cjs` PASS; Step 1 verified | Apply `20261221000004_...sql` | Run `stage1-rls-verify.sql`; policies exist; sensitive tables have no anon/authenticated grants; RPCs execute for authorized roles | Any sensitive direct grant/policy missing/RPC error |
| 5 | Step 6 — Question-bank backfill | Step 1 (and Step 4 recommended) | `check-stage1-question-bank-backfill.cjs` PASS; Step 1 verified | Apply `20261221000005_...sql` | Run `stage1-question-bank-verify.sql`; exam/question/option counts reconcile; no questions with correct_count != 1 | Count mismatch or correctness failures unresolved |
| 6 | Step 7 — Delivery configs + attempt snapshots | Steps 1,6 | `check-stage1-snapshot-migration.cjs` PASS; Step 6 verified | Apply `20261221000006_...sql` | Run `stage1-snapshot-verify.sql`; delivery configs = exams; attempt snapshots = exam_attempts | Count mismatch or snapshot missing keys |
| 7 | Step 9 — Compatibility read layer | Steps 1,4,6,7 | `check-stage1-compat-reads.cjs` PASS; Step 7 verified | Apply `20261221000007_...sql` | Run `stage1-compat-reads-verify.sql`; both flags false; no `anon` execute; no `is_correct` leak; preserved RPC signatures unchanged | Any flag/privilege/contract mismatch or answer-key leak |
| 8 | Step 10 — Entitlement/payment reconciliation | Steps 1,3,7 | `check-stage1-entitlement-reconciliation.cjs` PASS; source counts captured | Apply `20261221000008_...sql` | Run `stage1-entitlement-verify.sql`; all three reconciliations COMPLETE; source-history counts unchanged; `stage1_entitlements` still false | Any reconciliation FAILED or source-history count change |
| 9 | Step 13 — Admin readiness RPC pack | Steps 1,4,8,10 | `check-stage1-admin-read-pack.cjs` PASS; Step 10 verified | Apply `20261221000009_...sql` | Run `stage1-admin-read-pack-verify.sql`; staff-only grants; no secret/PIN/personal/answer-key leak; ADMIN can call all three RPCs | Any privilege/leak/contract mismatch |
| 10 | Step 5 — Frontend status page deploy | Steps 1–4,13 recommended | `npx tsc --noEmit` PASS; app build passes | Deploy frontend code | Admin can open `/admin/migration`; page shows “not deployed” before SQL or real data after SQL | Route/auth regression or UI errors |

Step 10 security work is **prep only** in this phase: run `scripts/stage1-security-audit.sql` for pre/post evidence; do not change policies, grants, functions or edge rate limits without a separate approved change. See `docs/stage1-security-hardening-plan.md`.

**Do not continue** to the next step until the current step’s post-verification passes.

---

## 5) Application smoke checks after Step 2 (repair)

Because Step 2 restores missing RPCs used by admin UI, verify:

- Admin login.
- Applications detail admission action (`admin_admit_application`).
- Exams scoring save/import/cutoff/compute actions.
- Sittings create/delete/attendance actions.
- Admission letter issue action (`issue_letter`).
- Public result lookup still works (`public_result` unchanged).

If any fails: stop, capture error, do not apply further steps.

### 5a) Step 9 rollout gate (compatibility reads)

After Step 9 is applied, **do not enable flags** as part of the apply step. Run `scripts/stage1-compat-reads-verify.sql` and confirm:

- `stage1_compat_reads = false` and `stage1_immutable_snapshots = false`.
- `anon_exec = false` for all five new functions.
- No `is_correct` leak rows.
- Preserved RPC signature output matches the pre-apply snapshot.

Client consumption plan is in `docs/stage1-snapshot-rpc-compatibility.md`. Enabling flags is a separate, explicitly approved action after reconciliation.

---

## 6) Rollback / recovery

These packs are additive. There is no destructive rollback script and no destructive DDL.

If a step fails:

1. **Stop immediately.** Do not run later steps.
2. **Do not “fix forward” with ad-hoc destructive SQL.**
3. Capture: step ID, SQL error, verification output, timestamps.
4. If data integrity is wrong: keep feature flags OFF (`stage1_*` remain disabled by default).
5. Leave additive objects unused. Do not drop them without an approved reviewed script.
6. If production integrity is impacted: restore from verified backup/PITR to a separate staging target first; production restore only under approved incident procedure.
7. Record outcome in `docs/migration-ledger.md`.

Feature-flag safety (after Stage 1 apply):

- Keep `stage1_reference_tenancy = false` until membership backfill is verified.
- Keep `stage1_entitlements = false` until entitlement reconciliation is verified.
- Keep `stage1_immutable_snapshots = false` until snapshot reconciliation is verified.
- Keep `stage1_compat_reads = false` until compatibility-read verification passes (Step 9).

---

## 7) Post-apply acceptance checklist

- [ ] Step 2 verify SQL passes.
- [ ] Preserved RPC signatures unchanged.
- [ ] Admin smoke checks pass after Step 2.
- [ ] Stage 1 tables/RPCs created (Steps 1,4).
- [ ] Backfill reconciliation rows show `COMPLETE` / zero failed counts (Steps 3,6,7).
- [ ] No sensitive Stage 1 direct grants to `anon/authenticated`.
- [ ] Step 9 verify SQL passes: both compat flags false, no `anon` execute, no `is_correct` leak, preserved RPC signatures unchanged.
- [ ] Step 10 entitlement reconciliations COMPLETE and source-history counts unchanged; `stage1_entitlements` still false.
- [ ] Step 10 security audit captured; no policy/grant/function/edge change applied.
- [ ] Step 13 admin RPCs staff-only; no secret/PIN/personal/answer-key leak; ADMIN can call all three RPCs.
- [ ] `stage1_readiness()` returns expected counts.
- [ ] `/admin/migration` loads for authorized admin and shows data.
- [ ] No existing exam/practice/payment/PIN flow regressed.
- [ ] Migration ledger updated with execution IDs, timestamps, operator, and results.
- [ ] `docs/stage1-go-no-go-checklist.md` sign-off completed with **DECISION: GO** before any apply.
- [ ] Staging QA SQL sections 1–12 passed and smoke tests S1–S11 passed (`docs/stage1-qa-staging-checklist.md`).

---

## 8) Explicit confirmation required before execution

Execution is blocked until an operator explicitly confirms:

- “Apply Step 2 to production”, or
- “Apply Steps 2–4 to production”, or
- “Apply Steps 2–7 to production”.

Default: **no apply**.
