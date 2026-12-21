# Stage 1 Admin UI Readiness (Step 12)

**Status:** COMPLETED LOCALLY — NO PRODUCTION APPLY OR DEPLOY  
**Date:** 2026-12-21  
**File changed:** `src/pages/admin/MigrationStatus.tsx`

## 1) Purpose

Extend the read-only `/admin/migration` page so an ADMIN can see:

- Stage 1 readiness and migration ledger records (existing).
- Stage 1 feature-flag state, including compat/hardening flags.
- Normalized entitlement summary from payment/PIN/subscription history.
- Security hardening audit readiness.

The page performs **no writes** and runs **no migrations**. Before the prepared SQL packs are applied, all unavailable data is shown as `NOT DEPLOYED` or `PREPARED / NOT APPLIED` instead of failing the page.

## 2) Data sources

| UI section | Source | Deployed? | Graceful fallback |
|---|---|---|---|
| Readiness counts | `stage1_readiness()` | Step 1 pack | `NOT DEPLOYED` if RPC missing |
| Reconciliations / records | `stage1_admin_migration_status(text)` | Step 4 pack | `NOT DEPLOYED` if RPC missing |
| Feature flags (reference/tenancy, entitlements, immutable snapshots) | `stage1_readiness()` | Step 1 pack | `NOT DEPLOYED` |
| `stage1_compat_reads` flag | Step 13 `stage1_admin_feature_flags()` | **Prepared / not applied** | `NOT DEPLOYED` |
| Hardening flags | planned, no RPC yet | **Not applied** | `PLANNED / NOT DEPLOYED` |
| Entitlement detail | Step 13 `stage1_admin_entitlement_summary()` | **Prepared / not applied** | Total shown from readiness; detail `NOT DEPLOYED` |
| Security audit | Step 13 `stage1_admin_security_status()` | **Prepared / not applied** | Static plan items shown as `PREPARED / NOT APPLIED` |

Missing-RPC detection matches PostgREST/PostgreSQL messages (`could not find the function`, `42883`). Other errors are surfaced as alerts only when the page is otherwise deployed.

## 3) Planned RPC contracts (prepared in Step 13, not applied)

These contracts were implemented by the prepared Step 13 migration `20261221000009_stage1_admin_read_pack.sql`. They do not exist in production and were **not** added to any migration in Step 12.

```sql
-- Planned: stage1_admin_feature_flags()
returns jsonb -- array of { name, enabled, description }

-- Planned: stage1_admin_entitlement_summary()
returns jsonb -- array of { source_table, status, entitlement_type, count }

-- Planned: stage1_admin_security_status()
returns jsonb -- {
  audited_at,
  exams_read_exposes_answers,
  public_result_anon_executable,
  paystack_admin_scope_wide,
  practice_pin_reusable
}
```

All planned RPCs must be `SECURITY DEFINER`, require staff access via `require_staff('SUPER_ADMIN','ADMIN')`, revoke execute from `public`/`anon`, grant only to `authenticated`, and never return secrets, keys, PIN codes or personal data.

## 4) UI behaviour

- Refresh button refetches all five queries.
- Flags render `ENABLED`, `DISABLED`, `NOT DEPLOYED`, or `PLANNED / NOT DEPLOYED`.
- Entitlement detail renders a table when available; otherwise it shows the readiness total and states the detail RPC is not deployed.
- Security checks render `CLEAR` when a live audit says false, `OPEN / REVIEW` when true, and `PREPARED / NOT APPLIED` when no live audit exists.
- A warning remains visible: Stage 0 is not approved; no schema changes are run from this page.

## 5) Verification

```powershell
cd "G:\CBT Exam Panel"
npx tsc --noEmit
npm run build
node scripts/stage1-preflight.cjs
```

Results on 2026-12-21:

- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS (Vite production build).
- `node scripts/stage1-preflight.cjs` — OVERALL PASS (unchanged; no migration added).

## 6) No apply / no deploy

This step changed frontend source only. It was not deployed to `https://cbt-master-panel.vercel.app`, and no Supabase schema, data, policy, grant, function or feature flag was changed. The live page will continue to show the existing status view until a frontend deploy is explicitly approved.
