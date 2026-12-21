# Stage 1 Entitlement / Payment Reconciliation

**Status:** PREPARED — NO PRODUCTION APPLY PERFORMED  
**Date:** 2026-12-21  
**Migration:** `20261221000008_stage1_entitlement_payment_reconciliation.sql`

## 1) Purpose

Create Stage 1 entitlement rows from **existing** practice-PIN, payment and subscription history without changing any source record. This gives the platform a normalized view of who already paid for what, while leaving every payment, donation, PIN and receipt row untouched.

## 2) Safety rules

- Additive/idempotent (`ON CONFLICT` on the Stage 1 unique keys).
- No `DROP`, `TRUNCATE`, table rewrite, or destructive rename.
- No `INSERT`/`UPDATE`/`DELETE` on `payments`, `practice_pins`, `practice_pin_orders`, `school_subscriptions` or `receipts`.
- No secret keys, raw gateway payloads, PIN codes or email addresses are exposed by the verification SQL.
- Existing payment/PIN/subscription RPCs and UI flows remain unchanged.

## 3) Mapping

| Source | Filter | Stage 1 entitlement type | Status rule | Profile resolution |
|---|---|---|---|---|
| `practice_pin_orders` | `status = PAID` | `PRACTICE_PIN` | `REVOKED` if PIN revoked, `CONSUMED` if `used_at`, else `ACTIVE` | `practice_pins.assigned_to`, else `auth.users` match by normalized email; unmatched rows are **not** inserted and are reported as reconciliation failure |
| `payments` | `status = PAID`, `payer_profile_id` present | `PIN` / `APPLICATION` / `ACCEPTANCE` → `EXAM_ACCESS`; `TUITION` / `LEVY` → `MANUAL` | `ACTIVE` | `payer_profile_id` |
| `school_subscriptions` | `status = PAID` | `SUBSCRIPTION` | `EXPIRED` only when `expires_at` is present and `<= now()`, else `ACTIVE` | Earliest-created school `ADMIN`/`SUPER_ADMIN` profile; schools without one are reported as reconciliation failure |

`expires_at` is carried only for subscriptions. `metadata` keeps reference, amount, purpose/status and source IDs for audit — no secrets.

## 4) Ledger entries

- One `migration_records` row per created/updated entitlement (keyed by `migration_id`, source table, source ID, destination table).
- One `migration_reconciliations` row per source table with `expected_count`, `actual_count`, `failed_count`, `status` and `error_summary`.

A mismatch means the source history is intact but some rows cannot be mapped (e.g. a paid PIN order whose email has no auth user). Do **not** fix by editing source data. Investigate and decide a reviewed recovery action.

## 5) Apply order

Apply only after explicit approval and after Step 1 foundation is verified. Recommended position: after Step 7 and Step 9, before any client consumption of Stage 1 entitlements. Keep `stage1_entitlements = false` until reconciliation shows `COMPLETE` for all three sources.

## 6) Verification

Local static check:

```powershell
cd "G:\CBT Exam Panel"
node scripts/check-stage1-entitlement-reconciliation.cjs
```

Post-apply read-only SQL:

```powershell
# run scripts/stage1-entitlement-verify.sql in Supabase SQL editor
```

Expected:

- Static check = **PASS**.
- All three reconciliation rows = `COMPLETE`, `failed_count = 0`.
- Source-history counts equal pre-apply evidence captured earlier.
- No `FAILED` row is accepted as ready for feature-flag enablement.

## 7) Rollback / recovery

There is no destructive rollback. If the migration fails or reconciles with gaps:

1. Stop; do not enable `stage1_entitlements`.
2. Leave the additive entitlement rows unused by application code.
3. Capture reconciliation output and the specific failed source rows.
4. Fix mapping logic in a reviewed follow-up migration — never by mutating payment history.
5. Record outcome in `docs/migration-ledger.md`.

## 8) Explicit confirmation required

This pack is prepared only. No production apply has been performed.
