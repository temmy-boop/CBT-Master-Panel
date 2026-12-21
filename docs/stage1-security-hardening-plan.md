# Stage 1 Security Hardening Plan (Prepared, Not Applied)

**Status:** PREPARED — NO PRODUCTION POLICY, GRANT OR FUNCTION CHANGE PERFORMED  
**Date:** 2026-12-21  
**Basis:** `docs/stage0-final-report.md` §9 and read-only live introspection.

This document prepares remediation decisions. It does **not** change production. It does not print secret keys, PIN codes or personal data. Every proposed change must be reviewed, staged and explicitly approved before apply.

---

## 1) Guiding constraints

- Preserve all working CBT, practice, payment, PIN, subscription, donation and result flows.
- No destructive DDL; no table drops/renames; no payment-history mutation.
- Preserved RPC signatures stay unchanged: `start_exam`, `submit_exam`, `practice_tests`, `start_practice_test`, `submit_practice_test`, `public_result`, PIN RPCs.
- Prefer additive gated replacements first; switch clients only after parity.
- Never expose answer keys or secret credentials to clients.

---

## 2) Findings and prepared remediation

| # | Finding (live) | Risk | Prepared approach | Apply decision needed |
|---:|---|---|---|---|
| 1 | `exams_read` policy allows matching-school authenticated users to `SELECT exams.questions` including `correctOption`; no published-status check. Candidate profiles currently have null `school_id`, so abuse is not demonstrated. | Direct answer-key disclosure. | Step 9 already provides `stage1_safe_exam_questions(uuid)` with redaction. Future: switch exam reads to this RPC, verify parity, then **separately** tighten `exams_read` (published-only + staff/school scope) or revoke direct table select from `authenticated`. | Yes — policy/grant change is breaking; must be staged after client switch. |
| 2 | `profiles.profiles_read` staff branch lacks `my_school_id()` predicate. | Cross-tenant staff profile disclosure. | Add school predicate to staff branch: `and profiles.school_id = public.my_school_id()` (keep `SUPER_ADMIN` bypass). | Yes — policy change. |
| 3 | `letters.letters_read` staff branch lacks school scope. | Cross-tenant letter metadata / verification data. | Scope by school via the related application/session or add `school_id` predicate where available; keep `SUPER_ADMIN` bypass. | Yes — policy change. |
| 4 | `admin_save_paystack_keys` and `admin_paystack_status` are `SECURITY DEFINER`, granted to `authenticated`, and accept school-scoped `ADMIN` via `has_role('SUPER_ADMIN','ADMIN')`. Global platform keys can be changed/read by a school admin. | Global payment configuration compromise. | Add `stage1_super_paystack_status()` / `stage1_super_save_paystack_keys(...)` gated by `require_staff('SUPER_ADMIN')` and `stage1_hardening_reads`. Wire admin UI to them, then revoke `authenticated` execute from the two legacy functions and grant only to the new gated wrappers/service role. | Yes — grant change; UI wiring required first. |
| 5 | Practice PINs are reusable: `used_at` is checked but never set; unassigned PINs are accepted by any signed-in user. | Token sharing / unlimited practice. | New `stage1_start_practice_test(uuid,text)` that atomically claims a PIN: `update practice_pins set used_at=now(), assigned_to=auth.uid() where id=v_pin.id and used_at is null and revoked_at is null and (assigned_to is null or assigned_to=auth.uid()) returning id`. Gate with `stage1_hardening_writes`; switch UI after parity. Do **not** mutate existing PIN rows in this phase. | Yes — RPC + client switch. |
| 6 | `public_result(text,date)` is `SECURITY DEFINER`, execute granted to `anon`, no DB rate limiting. | Enumeration / brute force of exam number + DOB. | Primary control at edge (WAF/rate limit). Optional additive DB audit table storing hashed exam-no + DOB and a cooldown check in a gated `stage1_public_result_guarded(...)`. Keep legacy `public_result` unchanged until edge control verified. | Yes — edge config + optional RPC switch. |
| 7 | Several staff policies role-only without school scope (`parent_children`, `exam_attendance`, `exam_sittings`, `message_log`, `pin_orders`, `pins`, `receipts`). | Broader cross-tenant read exposure. | Add `my_school_id()` predicates per table; keep `SUPER_ADMIN` bypass. Apply table-by-table with read verification after each. | Yes — per-policy changes. |
| 8 | Storage `applicant_docs_read_own` staff branch lacks school-folder check. | Cross-tenant document access. | Mirror `job_cvs_staff_read` folder-scope pattern. | Yes — storage policy change. |
| 9 | `resolve_login_email(text)` executable by `anon`. | Staff username/email enumeration. | Keep for now (low severity); add edge rate limiting, then consider restricting to authenticated or returning constant response. | Deferred; no DB change in Step 10. |

`owner_paystack_public_key()` returning a public key is expected and is **not** a secret exposure; the finding is about admin key management RPCs.

---

## 3) Suggested gated flags (future migrations)

- `stage1_hardening_reads` — gates stricter admin/safety read RPCs.
- `stage1_hardening_writes` — gates atomic PIN consumption and other write-path replacements.

Both would default to `false`. Legacy RPCs continue to work until flags are enabled and clients are switched.

---

## 4) Read-only audit

Run `scripts/stage1-security-audit.sql` before and after any future remediation. It reports:

- Current SELECT policy definitions for `exams`, `profiles`, `letters`.
- `anon`/`authenticated` execute privileges on sensitive functions.
- Practice PIN reuse counters (`used_at is null` vs order count) — **no PIN codes**.
- Count of auth users without profiles.
- `public_result` anon-execute status.

It prints no secrets, keys, tokens or personal data.

---

## 5) Apply sequence (when explicitly approved)

1. Capture pre-apply audit output.
2. Apply stricter gated RPCs (additive) first; keep legacy grants intact.
3. Wire frontend to gated RPCs; smoke test admin payments, practice PIN purchase/use, exam reads, result lookup.
4. Verify parity and no regression.
5. Only then, in a separate reviewed change, revoke/grant legacy objects and tighten policies one table at a time.
6. Capture post-apply audit output; update `docs/migration-ledger.md`.

Stop at any sign of payment/PIN/CBT/result regression. There is no destructive rollback; disable flags and leave additive objects unused.

---

## 6) Explicit confirmation required

No production policy, grant, function, storage rule or rate limit was changed during Step 10. All items above remain **PREPARED / NOT APPLIED**.
