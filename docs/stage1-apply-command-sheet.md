# Stage 1 Apply Command Sheet (Operator Use Only)

**Status:** PREPARED — NO COMMANDS IN THIS SHEET HAVE BEEN RUN AGAINST PRODUCTION  
**Prerequisite:** `docs/stage1-go-no-go-checklist.md` must show **DECISION: GO** and explicit apply scope must be given in writing.

> **Never run** `supabase db push`, `supabase db reset`, `supabase db pull --local`, or any destructive migration repair against production. Migration history is unconfirmed.

---

## 0) Set variables (operator fills in)

```powershell
$PROJECT = "G:\CBT Exam Panel"
$STAGING_DB_URL = "<staging-postgres-url>"   # must be a verified restore of the backup
$TARGET_DB_URL  = "<target-postgres-url>"    # staging first; production only after GO

cd $PROJECT
```

Credentials must come from the operator’s secret store. Do not paste keys or URLs into docs, commits or chat.

---

## 1) Preflight (must be all PASS)

```powershell
cd $PROJECT
node scripts/stage1-preflight.cjs
npx tsc --noEmit
```

Expected: `OVERALL: PASS`, `npx tsc --noEmit` exit 0.

If any check fails: stop. Do not continue.

---

## 2) Capture pre-apply evidence (read-only)

```powershell
# Run each in Supabase SQL editor against the target and save output with timestamps.
# scripts/stage0-repair-verify.sql
# scripts/stage1-security-audit.sql
# scripts/stage1-entitlement-verify.sql  (source-history count baseline)
# scripts/stage1-admin-read-pack-verify.sql (after Step 13 apply)
```

Also save the preserved RPC signature output from `scripts/stage1-security-audit.sql` and confirm it matches `docs/stage1-go-no-go-checklist.md` G9.

---

## 3) Apply one migration at a time

Use **Option A** (Supabase SQL editor) or **Option B** (`psql`). Apply to **staging first**, run the post-verification for that step, then repeat on production only after authorization.

### Option A — Supabase SQL editor

For each SQL file below: open it, paste the full contents into the target project’s SQL editor, run, and record the timestamp/result in `docs/migration-ledger.md`.

### Option B — psql (if available)

```powershell
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f "supabase/migrations/<FILE>"
```

Replace `<FILE>` with the exact filename in the table below.

---

## 4) Ordered apply + verification table

| Order | Step | Apply file | Post-verification SQL to run immediately after | Stop if |
|---:|---|---|---|---|
| 1 | 2 — Repair 11–15 objects | `supabase/migrations/20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql` | `scripts/stage0-repair-verify.sql` | Any missing function/column/index; preserved RPC signature changed |
| 2 | 1 — Foundation | `supabase/migrations/20261221000001_stage1_reference_tenancy.sql` | Confirm tables/RLS + `stage1_readiness()` | Existing table/object changed |
| 3 | 3 — Legacy backfill | `supabase/migrations/20261221000003_stage1_backfill_legacy_sources.sql` | `scripts/stage1-backfill-verify.sql` | Reconciliation mismatch, duplicates, source mutation |
| 4 | 4 — RLS + safe reads | `supabase/migrations/20261221000004_stage1_rls_and_safe_reads.sql` | `scripts/stage1-rls-verify.sql` | Sensitive direct grant; policy missing; RPC error |
| 5 | 6 — Question-bank backfill | `supabase/migrations/20261221000005_stage1_backfill_question_bank_from_exams.sql` | `scripts/stage1-question-bank-verify.sql` | Count mismatch or correctness failure |
| 6 | 7 — Delivery + snapshots | `supabase/migrations/20261221000006_stage1_delivery_config_and_attempt_snapshots.sql` | `scripts/stage1-snapshot-verify.sql` | Count mismatch or missing snapshot keys |
| 7 | 9 — Compatibility reads | `supabase/migrations/20261221000007_stage1_compatibility_reads.sql` | `scripts/stage1-compat-reads-verify.sql` | Flag/privilege mismatch, `is_correct` leak, RPC signature change |
| 8 | 10 — Entitlement reconciliation | `supabase/migrations/20261221000008_stage1_entitlement_payment_reconciliation.sql` | `scripts/stage1-entitlement-verify.sql` | Any reconciliation `FAILED`; source-history count change |
| 9 | 13 — Admin readiness RPCs | `supabase/migrations/20261221000009_stage1_admin_read_pack.sql` | `scripts/stage1-admin-read-pack-verify.sql` | Privilege/leak mismatch; ADMIN cannot call all three RPCs |
| 10 | 5 — Frontend deploy | No DB file | `npx tsc --noEmit`, app build, open `/admin/migration` as ADMIN | Route/auth regression or UI error |

**Do not continue** to the next row until the current row’s verification passes.

---

## 5) After each apply

```powershell
# Re-run static preflight (still must pass)
node scripts/stage1-preflight.cjs
```

Record in `docs/migration-ledger.md`:

- migration ID
- target project
- operator
- UTC timestamp
- post-verification result
- any stop condition observed

---

## 5b) Staging QA gate (before production apply)

```powershell
# Run on the restored staging target after all approved steps are applied.
# scripts/stage1-qa-integrity-checks.sql
```

Expected results and smoke tests S1–S11 are in `docs/stage1-qa-staging-checklist.md`. Any failed assertion or smoke test = **NO-GO** for production.

---

## 6) Post-apply acceptance (all must be checked)

- [ ] All preserved RPC signatures unchanged (`scripts/stage1-security-audit.sql`).
- [ ] Admin smoke checks pass after Step 2 (see `docs/stage1-apply-runbook.md` §5).
- [ ] All backfill reconciliations `COMPLETE` / `failed_count = 0`.
- [ ] No sensitive Stage 1 direct grants to `anon`/`authenticated`.
- [ ] `stage1_*` flags all **false**.
- [ ] `/admin/migration` loads for ADMIN.
- [ ] No exam/practice/payment/PIN/subscription/result regression.
- [ ] Security hardening changes were **not** applied in this scope.

---

## 7) Rollback / incident

If any step fails:

1. Stop immediately. Do not run later steps.
2. Do not fix forward with ad-hoc destructive SQL.
3. Keep flags off; leave additive objects unused.
4. Capture step ID, error, verification output, timestamp.
5. Restore only from a verified backup/PITR to a separate target first; production restore only under an approved incident procedure.
6. Update `docs/migration-ledger.md` with the outcome.

---

## 8) Explicit confirmation reminder

This sheet is documentation only. Default: **do not run any apply command**. Production apply requires a completed GO decision and an explicit written scope.
