# Stage 1 Snapshot / RPC Compatibility Strategy

**Status:** PREPARED — NO PRODUCTION APPLY PERFORMED  
**Date:** 2026-12-21  
**Scope:** additive read-layer only; existing RPC contracts are not modified.

## 1) Objective

Enable a safe future switch from legacy `exams.questions` (which exposes answer-correctness to readers) to the immutable Stage 1 snapshot/delivery-config foundation — **without** changing any preserved RPC signature or behavior.

## 2) Non-negotiables

Preserved RPC contracts remain untouched by this pack:

- `start_exam(uuid) returns jsonb`
- `submit_exam(uuid, jsonb) returns jsonb`
- `practice_tests() returns jsonb`
- `start_practice_test(uuid, text) returns jsonb`
- `submit_practice_test(uuid, jsonb) returns jsonb`

Also unchanged: `check_practice_pin`, `my_practice_pin_status`, `public_result`.

No answer key or service-role credential is returned by any new RPC. No source table is mutated. No destructive DDL is used.

## 3) Artifacts

| File | Purpose |
|---|---|
| `supabase/migrations/20261221000007_stage1_compatibility_reads.sql` | Additive flag-gated read RPCs + redaction helper |
| `scripts/check-stage1-compat-reads.cjs` | Static safety check |
| `scripts/stage1-compat-reads-verify.sql` | Read-only post-apply verification |

Depends on Step 1 (foundation), Step 4 (safe reads/roles), Step 6 (question bank), Step 7 (delivery configs/snapshots).

## 4) Feature-flag model

A new flag `stage1_compat_reads` is inserted (disabled by default). Every new RPC requires **both**:

- `stage1_compat_reads = true`
- `stage1_immutable_snapshots = true`

Both remain `false` until reconciliation passes. Disabling either flag immediately blocks all new read RPCs; legacy flows keep working because they do not call these functions.

## 5) New read surface

| Function | Caller | Returns | Answer-key posture |
|---|---|---|---|
| `stage1_exam_snapshot_meta(uuid)` | authenticated | Delivery config metadata only (version, mode, hash, counts) | No question/answer content |
| `stage1_safe_exam_questions(uuid)` | authenticated | Ordered questions + options for a Published exam | `is_correct`/answer fields stripped; normalized bank selects only id/source_key/ordinal/prompt/marks/content; `source_key` maps to legacy `question_order`, and `text` aliases are included for legacy-shape parity |
| `stage1_my_attempt_receipt(uuid)` | owner (auth.uid = attempt.profile_id) | Own score/answers/order + redacted exam/config + snapshot timestamps | Own answers retained; correctness key stripped |
| `stage1_admin_snapshot_audit(uuid)` | admin via `require_staff('SUPER_ADMIN','ADMIN')` | Snapshot id, hash, counts, `answer_key_present` boolean | Never returns the key itself |
| `stage1_redact_answers(jsonb)` | internal only (revoked from anon/auth) | Recursively strips common key field names | Helper; no direct client grant |

All functions are `SECURITY DEFINER` with explicit `auth.uid()` / ownership / staff checks inside, because snapshot tables have no direct client grants. Function execute is revoked from `public`/`anon` and granted only to `authenticated`.

## 6) Legacy fallback rule

`stage1_safe_exam_questions` reads the normalized bank first. Only when the bank has **zero** rows for the mapped `bank_id` does it fall back to `exams.questions`, and that fallback is always passed through `stage1_redact_answers`. Therefore no path can return `correctOption`/`is_correct`.

## 7) Rollout / consumption plan (future, not executed)

1. Apply Steps 2 → 1 → 3 → 4 → 6 → 7 → 9 (see `docs/stage1-apply-runbook.md`).
2. Run `scripts/stage1-compat-reads-verify.sql`; confirm flags false, no `anon` execute, no `is_correct` leak, preserved RPC signatures unchanged.
3. Keep client code on existing RPCs. Add **new** optional code paths that call `stage1_safe_exam_questions` / `stage1_my_attempt_receipt` behind a client-side kill switch defaulting off.
4. Enable `stage1_immutable_snapshots` first (after snapshot reconciliation), then `stage1_compat_reads`, and smoke-test the new paths with a small admin/applicant cohort.
5. Compare rendered question IDs/order and scores against legacy output. If mismatch: set `stage1_compat_reads = false` — legacy flow is unaffected.
6. Only after full parity is proven should new paths become default. Legacy RPCs are **not** deleted or repointed in this phase.

## 8) Failure handling

- Any RPC raising `42501` means a flag is off or caller is unauthorized — expected during rollout; no data change occurs.
- Any `P0002` means the snapshot/delivery config is missing for that exam/attempt — do not fix forward with ad-hoc SQL; re-run Step 7 reconciliation checks.
- If an answer-key leak is ever observed: set `stage1_compat_reads = false` immediately, capture output, and stop rollout.

## 9) Verification checklist

- [ ] `node scripts/check-stage1-compat-reads.cjs` → PASS.
- [ ] `stage1_compat_reads` and `stage1_immutable_snapshots` present and false.
- [ ] `anon_exec = false` for all five new functions; `authenticated_exec = true` only for the four RPCs.
- [ ] `is_correct` leak query returns zero rows.
- [ ] Preserved RPC signature query matches the pre-apply snapshot exactly.
- [ ] No source/snapshot table mutation; no destructive DDL.

## 10) Explicit confirmation still required

This file is applied only as part of an explicitly authorized apply scope. Default: **no apply**.
