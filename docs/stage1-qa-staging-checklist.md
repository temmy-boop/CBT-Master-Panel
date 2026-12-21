# Stage 1 Staging QA / Data-Integrity Checklist (Step 14)

**Status:** PREPARED — NO PRODUCTION APPLY OR STAGING RUN PERFORMED  
**Date:** 2026-12-21  
**Artifact:** `scripts/stage1-qa-integrity-checks.sql`  
**Prerequisite:** A verified staging restore of the Stage 0 backup with the approved migration set applied. Stage 0 remains **NOT APPROVED** until G1–G5 are cleared.

This checklist defines the exact assertions and user flows that must pass on staging **before** any production apply. It is read-only: the SQL pack executes no writes or DDL and prints no secrets, PIN codes, keys, emails, exam numbers or dates of birth.

---

## 1) When to run

1. Restore staging from the verified logical backup (`docs/backup-restore-runbook.md`).
2. Apply the approved migration set in the runbook order (Steps 2 → 1 → 3 → 4 → 6 → 7 → 9 → 10 → 13 → 5).
3. Confirm all per-step post-verification queries passed.
4. Run `node scripts/stage1-preflight.cjs` locally → `OVERALL: PASS`.
5. Run this QA pack on staging and complete the smoke tests below.

If any assertion fails: **stop**. Do not apply to production.

---

## 2) SQL assertions and expected results

Run `scripts/stage1-qa-integrity-checks.sql` in the staging SQL editor as a read-only role. Sections 1–12 must meet the stated expectations; section 13 is informational.

| § | Check | Expected result |
|---:|---|---|
| 1 | Required functions exist | **0 rows** missing. Includes preserved CBT/practice RPCs and all Stage 1 admin/readiness RPCs. |
| 2 | Required tables exist | **0 rows** missing. Includes payment, PIN, attempt, snapshot and ledger tables. |
| 3 | Migration 15 drift artifacts | `admission_notice_column_present = true`, `message_log_index_present = true`. |
| 4 | Preserved RPC signatures | Must match the pre-apply snapshot from `scripts/stage1-security-audit.sql`. Any change = **FAIL**. |
| 5 | Sensitive table grants | **0 rows**. No direct `anon`/`authenticated` grants on settings, PIN, entitlement, snapshot, question or ledger tables. |
| 6 | Sensitive function privileges | `anon_exec = false` for all listed functions. |
| 7 | Payment/PIN/subscription integrity | `paid_payments_without_amount = 0`, `orphan_receipts = 0`, `duplicate_pin_hashes = 0`, `orphan_pin_orders = 0`, `duplicate_subscription_references = 0`. Totals are informational and must equal the pre-apply evidence. |
| 8 | CBT attempt integrity | All anomaly columns `= 0`: invalid links, duplicate application/job attempts, submitted without timestamp, submitted without score, practice submitted without score. |
| 9 | Legacy exam question shape | `malformed_exam_questions = 0`. |
| 10 | Stage 1 reconciliations | Every row `status = COMPLETE`, `failed_count = 0`, `actual_count = expected_count`. |
| 11 | Feature flags | All listed `stage1_*` flags `enabled = false`. |
| 12 | Admin RPC privilege posture | `anon_exec = false`, `authenticated_exec = true` for all three admin readiness RPCs. |
| 13 | Result publication distribution | Informational only; compare with pre-apply counts. No personal data printed. |

### Important interpretation notes

- Section 7 identifies duplicate PIN **hashes** only by count, never by value. It does not print a hash, code or email.
- Section 8's link rule reflects the recruitment model: each attempt has exactly one of `application_id` or `job_application_id`.
- Section 9 checks the JSON shape (`id`, `text`, `options` array, numeric `correctOption`) without printing any question content or answer values.
- A `FAILED` reconciliation in section 10 is **not** fixed by editing payment/PIN history. Investigate the mapping and use a reviewed follow-up migration.

---

## 3) Manual smoke tests (staging)

Run these as the two known accounts. Never log keys, PIN codes or full result data into docs or chat.

| ID | Flow | Actor | Steps | Pass condition |
|---|---|---|---|---|
| S1 | Sign-in + routing | `APPLICANT` test account (credentials from secret store) | Sign in; confirm landing on `/exam?demo=1` | Demo CBT opens, no year selector, no payment prompt |
| S2 | Admin access | `ADMIN` test account (credentials from secret store) | Sign in; open `/admin/migration` | Page loads; readiness/flags/entitlement/security sections render; no console errors |
| S3 | Demo CBT | `APPLICANT` | Start demo, answer, submit | Score shown; no answer key or `correctOption` returned in network responses |
| S4 | Paid CBT read path | `APPLICANT` | Open `/read-cbt-test`; select category + year | Selection works; access still requires existing paid entitlement/PIN as before |
| S5 | Practice PIN purchase | `APPLICANT` | Buy PIN through existing Paystack test-key flow | Order/payment/receipt history unchanged in shape; no duplicate rows |
| S6 | Practice CBT | `APPLICANT` | Redeem PIN, start, submit practice test | `practice_tests`, `start_practice_test`, `submit_practice_test` behave as before; attempt row created with `pin_hash` |
| S7 | Subscription | `ADMIN` | Open subscription page; verify status display | Page active; no Paystack live/test secret displayed or logged |
| S8 | Admin Paystack keys | `ADMIN` | Open key form | Existing behaviour unchanged; no secret value echoed back to UI after save |
| S9 | Result lookup | Anonymous | Use `public_result` with valid published exam number/DOB | Published result returns; unpublished/lookup miss returns no data; no enumeration change |
| S10 | Donation/payment history | `APPLICANT`/`ADMIN` | Open history views | All pre-existing rows visible; no row count change from migrations |
| S11 | Migration page before/after flags | `ADMIN` | With flags off, reload `/admin/migration` | All flags show `DISABLED` or `NOT DEPLOYED`; no write buttons exist |

S1/S3/S4/S6 are the highest-risk flows: any regression there is an immediate stop condition.

---

## 4) Acceptance sign-off

```text
STAGING QA SIGN-OFF
DATE: [YYYY-MM-DD]
TARGET: [staging project URL/id]
BACKUP RESTORE REF: [runbook evidence]
MIGRATION SET: [steps applied]

SQL SECTIONS 1-12 PASS: [YES/NO]
PRESERVED RPC SIGNATURES UNCHANGED: [YES/NO]
SOURCE HISTORY COUNTS UNCHANGED: [YES/NO]
RECONCILIATIONS ALL COMPLETE: [YES/NO]
FLAGS ALL FALSE: [YES/NO]
SMOKE S1-S11 PASS: [YES/NO]
NO SECRET/KEY/PIN/ANSWER-KEY EXPOSURE OBSERVED: [YES/NO]
EXCEPTIONS: [none or list]
SIGNED: [name]
```

A `NO` anywhere means **NO-GO** for production.

---

## 5) No apply

This step prepared the QA pack and checklist only. It did not run against staging or production, did not change any schema/data/policy/function, and did not deploy the frontend.
