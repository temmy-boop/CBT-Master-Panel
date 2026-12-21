# Stage 1 Phase Closeout (Step 15)

**Status:** PREPARED — NO PRODUCTION APPLY, NO DEPLOY, NO DB CHANGE  
**Date:** 2026-12-21  
**Project:** CBT Master Panel (`jopfjgtcyszqsczorfca`, EU West, PostgreSQL 17)  
**Decision:** **NO-GO** until the sign-off chain in §5 is complete.

This is the single closeout index for all local preparation work. It does not authorise execution. Every migration and frontend change remains prepared/unapplied/undeployed.

---

## 1) Phase outcome

| Area | Outcome |
|---|---|
| Stage 0 audit | COMPLETE — **NOT APPROVED** (`docs/stage0-final-report.md`) |
| Logical backup evidence | COMPLETE — verified manifest, logical only, not a physical restore point |
| Staging restore / smoke | BLOCKED (Management API 403; no Docker/Podman) |
| Migration-history parity | NOT VERIFIED |
| Local migration packs 1–9/13 | COMPLETE — all static checks PASS, none applied |
| Frontend readiness UI | COMPLETE locally, not deployed |
| Governance gates/runbooks | COMPLETE — go/no-go, command sheet, QA pack |
| Production schema/data/policies/functions | **UNCHANGED** |
| Live CBT / practice / payment / PIN / subscription / donation flows | **UNCHANGED** |

---

## 2) Master artifact index

### 2.1 Governance and evidence documents

| Artifact | Purpose | Status |
|---|---|---|
| `docs/stage0-final-report.md` | Evidence-based Stage 0 decision and findings | COMPLETE / NOT APPROVED |
| `docs/migration-baseline-stage0.md` | 39 local migration baseline | COMPLETE |
| `docs/migration-ledger.md` | Unique-ID ledger for every pack | COMPLETE / all packs PREPARED or BLOCKED |
| `docs/backup-evidence-stage0.md` | Logical export evidence + SHA-256 manifest | COMPLETE |
| `docs/backup-options-stage0.md` | Backup/PITR options and cost | COMPLETE |
| `docs/backup-restore-runbook.md` | Staging restore + smoke procedure | COMPLETE / unproven |
| `docs/recruitment-model-reconciliation.md` | Avoid duplicate recruitment tables | VERIFIED |
| `docs/stage1-apply-runbook.md` | Per-step apply/rollback runbook | PREPARED |
| `docs/stage1-go-no-go-checklist.md` | Gates G1–G15 + sign-off template | PREPARED / NO-GO |
| `docs/stage1-apply-command-sheet.md` | Exact operator command sheet | PREPARED |
| `docs/stage1-snapshot-rpc-compatibility.md` | Step 9 compatibility strategy | PREPARED |
| `docs/stage1-entitlement-payment-reconciliation.md` | Step 10 entitlement mapping | PREPARED |
| `docs/stage1-security-hardening-plan.md` | Step 10 security remediation plan | PREPARED / NOT APPLIED |
| `docs/stage1-admin-ui-readiness.md` | Step 12 UI readiness contract | COMPLETED LOCALLY |
| `docs/stage1-admin-read-pack.md` | Step 13 admin RPC pack | PREPARED |
| `docs/stage1-qa-staging-checklist.md` | Step 14 staging QA + smoke tests | PREPARED / NOT RUN |
| `docs/stage1-phase-closeout.md` | This document | PREPARED |

### 2.2 Migration packs (all local; none applied)

| Apply order | Step / ledger ID | SQL file | Static check | Verify SQL |
|---:|---|---|---|---|
| 2 | Step 2 / STAGE0-REPAIR-PACK | `supabase/migrations/20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql` | `scripts/check-stage0-repair-migration.cjs` | `scripts/stage0-repair-verify.sql` |
| 1 | Step 1 / STAGE1-REFERENCE-TENANCY | `supabase/migrations/20261221000001_stage1_reference_tenancy.sql` | `scripts/check-stage1-migration.cjs` | `stage1_readiness()` via runbook |
| 3 | Step 3 / STAGE1-BACKFILL | `supabase/migrations/20261221000003_stage1_backfill_legacy_sources.sql` | `scripts/check-stage1-backfill-migration.cjs` | `scripts/stage1-backfill-verify.sql` |
| 4 | Step 4 / STAGE1-RLS-READS | `supabase/migrations/20261221000004_stage1_rls_and_safe_reads.sql` | `scripts/check-stage1-rls-migration.cjs` | `scripts/stage1-rls-verify.sql` |
| 5 | Step 6 / STAGE1-QUESTION-BANK-BACKFILL | `supabase/migrations/20261221000005_stage1_backfill_question_bank_from_exams.sql` | `scripts/check-stage1-question-bank-backfill.cjs` | `scripts/stage1-question-bank-verify.sql` |
| 6 | Step 7 / STAGE1-DELIVERY-SNAPSHOTS | `supabase/migrations/20261221000006_stage1_delivery_config_and_attempt_snapshots.sql` | `scripts/check-stage1-snapshot-migration.cjs` | `scripts/stage1-snapshot-verify.sql` |
| 7 | Step 9 / STAGE1-COMPAT-READS | `supabase/migrations/20261221000007_stage1_compatibility_reads.sql` | `scripts/check-stage1-compat-reads.cjs` | `scripts/stage1-compat-reads-verify.sql` |
| 8 | Step 10 / STAGE1-ENTITLEMENT-RECON | `supabase/migrations/20261221000008_stage1_entitlement_payment_reconciliation.sql` | `scripts/check-stage1-entitlement-reconciliation.cjs` | `scripts/stage1-entitlement-verify.sql` |
| 9 | Step 13 / STAGE1-ADMIN-READ-PACK | `supabase/migrations/20261221000009_stage1_admin_read_pack.sql` | `scripts/check-stage1-admin-read-pack.cjs` | `scripts/stage1-admin-read-pack-verify.sql` |
| 10 | Step 5 frontend | No SQL | `npx tsc --noEmit`, `npm run build` | `/admin/migration` smoke (S2) |

Step 10 security remediation is **prepared only** and excluded from the apply order.

### 2.3 Frontend changes (local; not deployed)

- `src/App.tsx` — `/admin/migration` route.
- `src/components/layout/AppShell.tsx` — nav entry.
- `src/components/ui/index.tsx` — `red` tone.
- `src/pages/admin/MigrationStatus.tsx` — readiness, ledger, flags, entitlement and security sections.

### 2.4 Scripts

| Script | Purpose |
|---|---|
| `scripts/stage1-preflight.cjs` | Runs all 11 static checks + required-document checks |
| `scripts/check-stage1-closeout.cjs` | Validates ledger uniqueness and closeout artifact references |
| `scripts/stage1-security-audit.sql` | Read-only pre/post security evidence |
| `scripts/stage1-qa-integrity-checks.sql` | Read-only staging QA assertions |
| `scripts/check-stage1-qa-integrity.cjs` | Static coverage/disclosure check for QA SQL |

Plus the nine migration-specific `check-*.cjs` and nine `*-verify.sql` scripts listed in §2.2.

### 2.5 Backup artifact

- Path: `%TEMP%\opencode\cbt-stage0-full-backup`
- Files: 57
- Manifest SHA-256: `CC8360B201C7C7A1E8AED65AA84CE7987294F26950900DAAED40ED0E9EA7E424`
- Classification: logical export with verified integrity; **not** a proven physical restore point.

---

## 3) Dependency / apply graph

```text
G1-G5 gates cleared + GO sign-off + named operator
        |
        +--> [2] repair 11-15 objects ------> stage0-repair-verify
        |
        +--> [1] Stage 1 foundation --------> stage1_readiness()
                    |
                    +--> [3] legacy backfill -----> stage1-backfill-verify
                    |         |
                    |         +--> [10] entitlement reconciliation --> stage1-entitlement-verify
                    |
                    +--> [4] RLS + safe reads ---> stage1-rls-verify
                    |
                    +--> [6] question bank ------> stage1-question-bank-verify
                              |
                              +--> [7] delivery + snapshots -> stage1-snapshot-verify
                                        |
                                        +--> [9] compat reads --> stage1-compat-reads-verify
        |
        +--> [13] admin readiness RPCs --> stage1-admin-read-pack-verify
        |
        +--> [5] frontend deploy --------> tsc + build + smoke S2
        |
        +--> STAGING QA GATE (scripts/stage1-qa-integrity-checks.sql + S1-S11) --> G15
        |
        +--> PRODUCTION APPLY (only after explicit written scope)
```

Hard rules:

- One step at a time; never continue past a failed verification.
- Never run `supabase db push`, `db reset`, or destructive migration repair against production.
- All `stage1_*` flags stay **false** through apply and QA.
- Security hardening RPC/policy/grant changes are a **separate** approved change after client parity.
- Step 13 may be applied before Step 10 (entitlement summary would be empty), but the standard order is Step 10 then Step 13.

---

## 4) Residual risk register

| ID | Risk | Impact | Current control / prepared mitigation | Owner / decision | Gate |
|---|---|---|---|---|---|
| R1 | No verified recoverable backup or PITR (`pitr_enabled=false`, `backups=[]`) | Cannot safely reverse a production change | Logical export with verified manifest only; staging restore required before apply | Operator must obtain native backup/PITR | G1 |
| R2 | No restored staging target (API 403, no Docker/Podman) | No rehearsal or QA evidence | Restore runbook + QA pack prepared | Operator must provide staging DB | G3/G4/G15 |
| R3 | Migration-history parity unresolved (`schema_migrations` absent, remote history empty) | Apply tooling could double-apply or skip | Manual per-step SQL apply in runbook order; never `db push` | Operator decision on history reconciliation | G5 |
| R4 | `exams_read` direct SELECT can expose `correctOption` | Answer-key disclosure | Step 9 safe RPC prepared; policy/grant tightening deferred to separate approval | Security owner | G11 |
| R5 | Global Paystack key RPCs executable by school `ADMIN` | Payment config compromise | `SUPER_ADMIN`-only wrappers planned in hardening doc; UI switch first | Security owner + operator | G11 |
| R6 | Practice PINs reusable (`used_at` checked, never set) | Token sharing / unlimited practice | Atomic claim RPC planned behind write flag; no existing rows mutated | Product + security owner | G11 |
| R7 | `public_result` anon-executable with no DB rate limit | Enumeration of exam no + DOB | Edge rate limit first; optional gated DB wrapper later | Security owner | G11 |
| R8 | Several staff policies/storage folder rules lack school scope | Cross-tenant read exposure | Per-table scoping plan prepared; apply table-by-table after approval | Security owner | G11 |
| R9 | 1 auth user without `profiles` row | Mapping gaps in backfills | Reconciliation rows report mismatches; no source data edited | Operator review | G10 |
| R10 | Live `settings.practice_pin_price = 500.00` vs local default `1000` | Price drift if local config reused | No settings change in any prepared migration; verify source counts on staging | Operator confirmation | G10 |
| R11 | Production missing migration 11–15 objects (10 RPCs, column, index) | Admin flows may fail | Additive repair pack prepared; verified by `stage0-repair-verify.sql` | Operator apply decision | G6 |
| R12 | Step 12 UI calls RPCs not yet deployed | UI detail sections show not-deployed | Graceful `NOT DEPLOYED` / `PREPARED / NOT APPLIED` states | Accepted until Step 13 + frontend deploy | Accepted |
| R13 | Feature flags accidentally enabled early | Legacy/new path divergence | All flags default false; QA section 11 asserts false; disable = instant stop | Operator | G12 |
| R14 | No named operator or change freeze | Uncoordinated apply | Handoff packet in §5 requires name and freeze confirmation | Operator | G13 |
| R15 | Staging QA never executed | Undetected regression before production | QA pack + S1–S11 smoke defined; any failure = NO-GO | Operator | G15 |

---

## 5) Handoff / acceptance packet

Complete this packet before any DB or deploy action.

```text
PHASE HANDOFF PACKET
DATE: [YYYY-MM-DD]
APPROVER: [name / role]
NAMED OPERATOR: [name]
CHANGE FREEZE CONFIRMED: [YES/NO]  WINDOW: [UTC start - UTC end]
TARGET PROJECT: jopfjgtcyszqsczorfca
STAGING PROJECT / DB: [id / verified restore reference]

STAGE 0 DECISION: [NOT APPROVED -> APPROVED with evidence ref]
APPLY SCOPE: [e.g. Steps 2,1,3,4,6,7,9,10,13 + frontend Step 5 to staging;
              then explicit production scope]

GATES:
  G1 backup/PITR ................ [PASS/FAIL] ref: [...]
  G2 backup integrity .......... [PASS/FAIL] manifest: CC8360B2...E424
  G3 staging restore ........... [PASS/FAIL] ref: [...]
  G4 staging smoke ............. [PASS/FAIL] ref: [...]
  G5 migration parity .......... [PASS/FAIL] ref: [...]
  G6 drift reconciled .......... [PASS/FAIL]
  G7 local static checks ....... [PASS/FAIL] output: stage1-preflight OVERALL PASS
  G8 additive-only ............. [PASS/FAIL]
  G9 RPC contracts ............. [PASS/FAIL]
  G10 payment/PIN preservation . [PASS/FAIL]
  G11 security decision ........ [PASS/DEFERRED]
  G12 flags off ................ [PASS/FAIL]
  G13 operator + freeze ........ [PASS/FAIL]
  G14 explicit confirmation .... [PASS/FAIL]
  G15 staging QA gate .......... [PASS/FAIL] ref: [stage1-qa-staging-checklist.md]

PRE-APPLY EVIDENCE CAPTURED: [YES/NO]
PER-STEP POST-VERIFICATION PASSED: [YES/NO / list]
STAGING QA SECTIONS 1-12 + S1-S11: [PASS/FAIL]
PRODUCTION APPLY AUTHORIZED: [YES/NO]  SCOPE: [exact steps]
SECRET VAULT / KEY HANDLING CONFIRMED: [YES/NO]
ROLLBACK CONTACT + PROCEDURE: [name / link]

DECISION: [GO / NO-GO]
SIGNED: [approver]
```

Default is **NO-GO**. Any blank, `FAIL`, or `NO` blocks execution.

---

## 6) Closeout statement

All local preparation for Steps 1–15 is complete. No production database schema, data, policy, grant, function, feature flag or edge configuration was changed. No frontend was deployed. The live CBT, practice, payment, PIN, subscription, donation and result flows remain exactly as they were before this program.

Execution requires: Stage 0 approval → completed GO checklist → staging restore and QA → explicit written apply scope. Until then, the phase remains **PREPARED / NO-GO**.
