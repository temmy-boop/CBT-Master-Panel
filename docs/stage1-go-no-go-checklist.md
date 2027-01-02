# Stage 1 Go / No-Go Readiness Checklist

**Project:** CBT Master Panel — `jopfjgtcyszqsczorfca` (EU West, PostgreSQL 17)  
**Prepared:** 2026-12-21  
**Current decision:** **NO-GO — Stage 0 NOT APPROVED; no production apply authorized**  
**Scope of this document:** governance/readiness only. No schema, data, policy, grant, function or edge change has been applied.

---

## 1) Decision rule

Production apply is permitted **only if every GO gate below is satisfied** and an operator gives explicit written confirmation of the apply scope.

Any single `BLOCKED`, `NOT VERIFIED`, or failed check means **NO-GO**. Default state is **NO-GO**.

---

## 2) Gate matrix

| ID | Gate | Required evidence | Current status | Decision |
|---|---|---|---|---|
| G1 | Recoverable backup / PITR | Dashboard-confirmed restore point; PITR or proven physical backup. WAL-G enabled + `pitr_enabled=false` + `backups=[]` is **not** sufficient. | **PARTIALLY VERIFIED** — `docs/stage0-final-report.md` §2, `docs/backup-evidence-stage0.md`, `docs/backup-options-stage0.md`; also blocked by expired Supabase PAT (`HTTP 401`). See `docs/stage0-unblock-plan.md`. | **NO-GO** |
| G2 | Independent backup integrity | Logical export re-read; SHA-256 manifest verified. Must be understood as logical, not physical. | **VERIFIED (refreshed 2027-01-01)** — durable 38-file data-only snapshot at `.stage0-backup/2027-01-01T14-14-22-481Z/` (36 tables, 44 rows), manifest `7C4401C6…0288`; earlier `%TEMP%` 57-file export was removed by temp cleanup (its manifest `CC8360B2…E424` remains documented). | Satisfied (evidence only) |
| G3 | Staging restore | Separate Supabase project restored from verified backup. Management API returned `403 Forbidden`; no Docker/Podman; stored PATs now return `HTTP 401`. | **BLOCKED** — see `docs/stage0-unblock-plan.md` §3 | **NO-GO** |
| G4 | Staging smoke test | Full app smoke test on restored staging per `docs/backup-restore-runbook.md`. | **BLOCKED** (depends on G3) | **NO-GO** |
| G5 | Migration-history parity | Remote app history `[]`; `supabase_migrations.schema_migrations` absent; internal platform histories only. Reconciliation strategy approved by owner on 2027-01-02 (see `docs/stage0-unblock-plan.md` §3 G5); execution still pending G3 staging. | **STRATEGY APPROVED / NOT EXECUTED** | Satisfied as plan; execution blocked by G3 |
| G6 | Schema drift reconciled | 10 missing RPCs, `applications.admission_notice_sent_at`, `message_log_created_idx` documented; additive repair pack prepared. | **VERIFIED (report) / NOT APPLIED** | Ready only with G1–G5 |
| G7 | Local static safety checks | All eleven `check-*.cjs` scripts PASS. | **VERIFIED** — run `node scripts/stage1-preflight.cjs` | Satisfied |
| G8 | Additive-only migrations | Steps 1–4, 6–10 contain no destructive DDL and no source-table mutation; Step 5 is frontend only. | **VERIFIED by static checks + review** | Satisfied |
| G9 | Preserved RPC contracts | `start_exam`, `submit_exam`, `practice_tests`, `start_practice_test`, `submit_practice_test`, `public_result`, PIN RPCs unchanged. Verified in `scripts/stage0-repair-verify.sql`, `scripts/stage1-compat-reads-verify.sql`, `scripts/stage1-security-audit.sql`. | **VERIFIED locally** | Satisfied |
| G10 | Payment/PIN/subscription preservation | Step 10 reconciliation writes only Stage 1 tables; source counts captured in `scripts/stage1-entitlement-verify.sql`. | **PREPARED / NOT APPLIED** | Satisfied as design; verify after apply |
| G11 | Security remediation decision | `exams_read`, staff policy scoping, global Paystack RPCs, PIN reuse, `public_result` anon/rate-limit documented. No production change in Step 10. | **PREPARED / NOT APPLIED** | Requires separate approval; not a blocker for additive apply if flags stay off |
| G12 | Feature flags off | `stage1_reference_tenancy`, `stage1_entitlements`, `stage1_immutable_snapshots`, `stage1_compat_reads` all false. Future hardening flags also default false. | **VERIFIED by design** | Satisfied |
| G13 | Operator + freeze | Named operator, no concurrent manual schema edits, post-verify available immediately. | **NOT CONFIRMED** | **NO-GO** until named |
| G15 | Staging QA gate | `scripts/stage1-qa-integrity-checks.sql` §1–12 pass; smoke S1–S11 pass. | **NOT RUN** — staging restore blocked (see G3) | **NO-GO** |
| G14 | Explicit apply confirmation | Written scope such as “Apply Steps 2–10 to production”. | **NOT GIVEN** | **NO-GO** |

**Final gate result:** **NO-GO**. Blockers: G1 (deferred), G3 (deferred), G4, G13, G14, G15. G5 strategy approved, execution awaits G3.

---

## 3) Evidence bundle index

### Stage 0 / governance

| Artifact | Purpose | Status |
|---|---|---|
| `docs/stage0-final-report.md` | Evidence-based decision, drift, security findings | COMPLETE — NOT APPROVED |
| `docs/migration-baseline-stage0.md` | 39 local migration baseline | COMPLETE |
| `docs/migration-ledger.md` | All prepared packs, dependencies, status | COMPLETE — all Step 1–10 entries PREPARED / NOT APPLIED |
| `docs/backup-evidence-stage0.md` | Logical export evidence + SHA-256 manifest | COMPLETE |
| `docs/backup-options-stage0.md` | Plan/PITR options and costs | COMPLETE |
| `docs/backup-restore-runbook.md` | Required staging restore/smoke procedure | COMPLETE — not proven |
| `docs/recruitment-model-reconciliation.md` | Avoid duplicate recruitment tables | VERIFIED |
| `docs/stage1-apply-runbook.md` | Step-by-step apply/rollback runbook | PREPARED |
| `docs/stage1-go-no-go-checklist.md` | This document | PREPARED |
| `docs/stage1-apply-command-sheet.md` | Exact operator command sheet | PREPARED |

### Migration packs (all local, none applied)

| Step | Migration | Static check | Post-verify SQL |
|---:|---|---|---|
| 1 | `20261221000001_stage1_reference_tenancy.sql` | `check-stage1-migration.cjs` | `stage1_readiness()` via runbook |
| 2 | `20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql` | `check-stage0-repair-migration.cjs` | `stage0-repair-verify.sql` |
| 3 | `20261221000003_stage1_backfill_legacy_sources.sql` | `check-stage1-backfill-migration.cjs` | `stage1-backfill-verify.sql` |
| 4 | `20261221000004_stage1_rls_and_safe_reads.sql` | `check-stage1-rls-migration.cjs` | `stage1-rls-verify.sql` |
| 6 | `20261221000005_stage1_backfill_question_bank_from_exams.sql` | `check-stage1-question-bank-backfill.cjs` | `stage1-question-bank-verify.sql` |
| 7 | `20261221000006_stage1_delivery_config_and_attempt_snapshots.sql` | `check-stage1-snapshot-migration.cjs` | `stage1-snapshot-verify.sql` |
| 9 | `20261221000007_stage1_compatibility_reads.sql` | `check-stage1-compat-reads.cjs` | `stage1-compat-reads-verify.sql` |
| 10 | `20261221000008_stage1_entitlement_payment_reconciliation.sql` | `check-stage1-entitlement-reconciliation.cjs` | `stage1-entitlement-verify.sql` |
| 13 | `20261221000009_stage1_admin_read_pack.sql` | `check-stage1-admin-read-pack.cjs` | `stage1-admin-read-pack-verify.sql` |

Supporting docs: `docs/stage1-snapshot-rpc-compatibility.md`, `docs/stage1-entitlement-payment-reconciliation.md`, `docs/stage1-security-hardening-plan.md`, `docs/stage1-admin-ui-readiness.md`, `docs/stage1-admin-read-pack.md`, `docs/stage1-qa-staging-checklist.md`, `docs/stage1-phase-closeout.md`.  
Supporting audit SQL: `scripts/stage1-security-audit.sql`, `scripts/stage1-qa-integrity-checks.sql`.

### Independent backup artifact

- Path: `%TEMP%\opencode\cbt-stage0-full-backup`
- Files: 57
- Manifest SHA-256: `CC8360B201C7C7A1E8AED65AA84CE7987294F26950900DAAED40ED0E9EA7E424`
- Classification: logical export with verified integrity; **not** a proven physical restore point.

---

## 4) Apply sequence summary (only after GO)

1. Step 2 — repair missing migration 11–15 objects.
2. Step 1 — Stage 1 foundation.
3. Step 3 — legacy backfill.
4. Step 4 — RLS + safe reads.
5. Step 6 — question-bank backfill.
6. Step 7 — delivery configs + attempt snapshots.
7. Step 9 — compatibility read layer.
8. Step 10 — entitlement/payment reconciliation.
9. Step 5 — frontend `/admin/migration` deploy.

Security remediation from Step 10 is **not** in this apply sequence; it requires its own approval after client switching.

---

## 5) Stop conditions

Stop immediately if any of the following occurs:

- A post-verification query fails or shows a mismatch.
- A preserved RPC signature changes.
- Any source payment/PIN/subscription/receipt row count changes unexpectedly.
- Any sensitive table gains `anon`/`authenticated` direct access.
- `is_correct` or an answer key appears in any new RPC output.
- A feature flag is found enabled before reconciliation is complete.
- Unexpected error during apply; do not fix forward with ad-hoc destructive SQL.

Recovery rule: leave additive objects unused, keep flags off, capture evidence, and restore only from a verified backup/PITR under an approved incident procedure.

---

## 6) Sign-off template

```text
DECISION: [GO / NO-GO]
DATE: [YYYY-MM-DD]
APPROVER: [name / role]
APPLY SCOPE: [e.g. Steps 2–10 to production]
TARGET PROJECT: jopfjgtcyszqsczorfca

GATES:
G1 backup/PITR: [PASS/FAIL] ref: [link]
G2 backup integrity: [PASS/FAIL] manifest: [hash]
G3 staging restore: [PASS/FAIL] ref: [link]
G4 staging smoke test: [PASS/FAIL] ref: [link]
G5 migration parity: [PASS/FAIL] ref: [link]
G6 drift reconciled: [PASS/FAIL]
G7 static checks: [PASS/FAIL] output: [stage1-preflight]
G8 additive-only: [PASS/FAIL]
G9 RPC contracts: [PASS/FAIL]
G10 payment/PIN preservation: [PASS/FAIL]
G11 security decision: [PASS/DEFERRED]
G12 flags off: [PASS/FAIL]
G13 operator + freeze: [PASS/FAIL] operator: [name]
G14 explicit confirmation: [PASS/FAIL]
G15 staging QA gate: [PASS/FAIL] ref: [stage1-qa-staging-checklist.md sign-off]

CONDITIONS / WAIVERS: [none or list]
OPERATOR: [name]
POST-APPLY ACCEPTANCE: [all checked / exceptions listed]
SIGNED: [approver]
```

Until this template is completed with **DECISION: GO** and all blockers (G1, G3, G4, G5, G13, G14, G15) cleared, the answer is **NO-GO**.
