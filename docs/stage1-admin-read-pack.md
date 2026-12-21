# Stage 1 Admin Read Pack (Step 13)

**Status:** PREPARED — NO PRODUCTION APPLY PERFORMED  
**Date:** 2026-12-21  
**Migration:** `20261221000009_stage1_admin_read_pack.sql`

## 1) Purpose

Implement the three planned RPC contracts consumed by the Step 12 admin readiness UI so that `/admin/migration` can show live feature flags, entitlement summary and security-audit readiness once the Stage 1 SQL packs are applied.

This pack is additive and read-only. It does not change any existing RPC, policy, grant on existing objects, payment flow, PIN flow, subscription flow or CBT flow.

## 2) Functions

| Function | Returns | Reads | Access |
|---|---|---|---|
| `stage1_admin_feature_flags()` | Array of `{name, enabled, description}` | `stage1_feature_flags` | Staff only |
| `stage1_admin_entitlement_summary()` | Array of `{source_table, status, entitlement_type, count}` | `entitlements` | Staff only |
| `stage1_admin_security_status()` | `{audited_at, exams_read_exposes_answers, public_result_anon_executable, paystack_admin_scope_wide, practice_pin_reusable}` | Catalog privileges + practice PIN/order counts | Staff only |

All three are `SECURITY DEFINER`, check `auth.uid()`, call `require_staff('SUPER_ADMIN','ADMIN')`, revoke execute from `public`/`anon`, and grant execute only to `authenticated`.

## 3) Security rules

- No secret keys, test/live Paystack secrets, PIN codes/hashes, gateway payloads, exam numbers, dates of birth, emails or answer keys are returned.
- `stage1_admin_entitlement_summary()` returns grouped counts only — no metadata, source IDs or payer identity.
- `stage1_admin_security_status()` uses privilege introspection and aggregate counts only; it returns booleans, not raw rows.

### Security-status interpretation

- `exams_read_exposes_answers` is `true` when `authenticated` can directly `SELECT public.exams` (which includes `questions` with correctness data). It is a privilege indicator, not proof of abuse.
- `public_result_anon_executable` is `true` when `anon` can execute `public_result(text,date)`.
- `paystack_admin_scope_wide` is `true` when `authenticated` can execute `admin_save_paystack_keys(...)` (the function additionally checks role internally, but school `ADMIN` qualifies).
- `practice_pin_reusable` is `true` when a paid PIN remains unconsumed beyond a short grace window, consistent with the current RPCs checking but never setting `used_at`.

A `false` value means only that the indicator is not currently present; it is not a full penetration test.

## 4) Apply position

Apply only after explicit approval, after Step 1/4/8 are verified, and normally together with or after Step 9/10. It can be applied before Step 10, but the entitlement summary will then be empty until Step 10 is applied.

Keep all `stage1_*` flags off. These admin report functions are intentionally **not** feature-flagged so the UI can always report readiness.

## 5) Verification

Local static check:

```powershell
cd "G:\CBT Exam Panel"
node scripts/check-stage1-admin-read-pack.cjs
node scripts/stage1-preflight.cjs
```

Post-apply read-only SQL:

```powershell
# scripts/stage1-admin-read-pack-verify.sql
```

Expected:

- Static check PASS; preflight OVERALL PASS.
- `anon_exec = false`, `authenticated_exec = true`, `SECURITY DEFINER` for all three functions.
- Secret/personal/answer-key leak query returns zero rows.
- Authorized ADMIN can call all three RPCs without error.

## 6) Rollback / recovery

No destructive rollback. If a verification check fails: stop, leave additive objects unused, capture output, do not run later steps, and record the outcome in `docs/migration-ledger.md`. Do not mutate source tables to make indicators look clear.

## 7) Explicit confirmation required

No production apply has been performed. No admin UI has been deployed with these RPCs live.
