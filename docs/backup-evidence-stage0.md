# Independent Backup Evidence (Stage 0)

**Project:** CBT Master Panel  
**Supabase ref:** `jopfjgtcyszqsczorfca`  
**Captured:** 2026-12-21  
**Status:** **PARTIALLY VERIFIED** — independent logical export created and integrity verified; not yet proven by a staging restore. No credentials or secrets are included in this document.

---

## 1) What was captured

An independent, read-only logical baseline was exported from the live Supabase project through the Supabase Management API SQL endpoint. It was written only to the local machine:

`%TEMP%\opencode\cbt-stage0-full-backup`

The export contains:

- All 36 public base table definitions.
- All public columns, constraints, indexes, triggers, sequences, enums and RLS flags.
- All 67 public function definitions with volatility/security-definer metadata.
- All 33 public RLS policy expressions.
- Table grants and function grants.
- Storage bucket definitions and storage policies.
- Storage object metadata.
- Authentication schema table list and safe user metadata only.
- Selected database configuration settings.
- Full row data for all 36 public base tables.
- Hash manifest for all exported files.
- Hash manifest for the 39 local migration SQL files.

No `DROP`, `ALTER`, `CREATE`, `INSERT`, `UPDATE`, `DELETE`, migration, or destructive command was executed against production.

---

## 2) Volume captured

| Item | Count |
|---|---:|
| Public base tables | 36 |
| Public table data files | 36 |
| Total public rows exported | 40 |
| Public functions | 67 |
| Public RLS policies | 33 |
| Public indexes | 80 |
| Public triggers | 26 |
| Public constraints | 159 |
| Public sequences | 1 |
| Storage buckets | 3 |
| Storage objects | 0 |
| Auth users, safe metadata only | 3 |
| Export files | 57 |

Critical row counts are preserved in `table_counts.json`, including:

- `profiles = 2`
- `schools = 1`
- `settings = 1`
- `platform_settings = 1`
- `exams = 18`
- `practice_pins = 1`
- `practice_pin_orders = 1`
- `practice_attempts = 1`
- `exam_attempts = 0`
- `payments = 0`

---

## 3) Excluded from the independent export

The following are **not** included in this logical export and remain a recovery limitation:

- Auth password hashes and auth secrets.
- Supabase-managed physical backups or WAL-G artifacts.
- Storage object binary files. Current live object count is zero, but bucket definitions and policies are included.
- Service-role keys, PATs, Paystack keys, or other credentials.
- Supabase platform configuration outside project SQL-visible settings.

Therefore this artifact is a **verification and logical data export**, not a complete Supabase project restore point.

---

## 4) Integrity verification

Every artifact was hashed with SHA-256 in `manifest.json`, then re-read and verified.

| Check | Result |
|---|---|
| All manifest files present | PASS |
| All file sizes match manifest | PASS |
| All SHA-256 hashes match manifest | PASS |
| All files parse as JSON | PASS |
| All 36 public tables have data files | PASS |
| Missing data tables | None |
| Credentials exposed in report | None |

Manifest SHA-256:

`CC8360B201C7C7A1E8AED65AA84CE7987294F26950900DAAED40ED0E9EA7E424`

Artifact directory:

`%TEMP%\opencode\cbt-stage0-full-backup`

These artifacts are local-only and are not committed to the repository.

**2027-01-01 update:** local temp cleanup removed `%TEMP%\opencode\cbt-stage0-full-backup`; the 57 data files are no longer on disk (manifest hash above remains as historical evidence). A fresh, durable read-only logical data-only snapshot was captured via `scripts/stage0-live-snapshot.cjs` to `.stage0-backup/2027-01-01T14-14-22-481Z/` (gitignored): 36 public tables, 44 rows, 38 files, manifest SHA-256 `7C4401C6AC2C3FA5B9B7A780EA759EDE4809A71442DB6303073D9BAAA7800288`, all 38 files re-read and hash-verified. It is still a logical data export, not a physical restore point; see `docs/stage0-unblock-plan.md`.

---

## 5) CLI dump attempt

A native `supabase db dump` was attempted as an independent PostgreSQL SQL dump. The CLI authenticated to the project, but the dump step is blocked because this machine has no Docker/Podman runtime:

- `schema.sql` dump: failed with `DockerRunError` (`docker: command not found`).
- `data.sql` dump: failed with `DockerRunError` (`docker: command not found`).

No SQL dump files were produced. The checked-in alternative remains the Management API JSON export described above. Installing Docker/Podman or using a machine with `pg_dump` available would allow a native logical SQL dump to be added.

---

## 6) Restore limitations

This export can support:

- Schema comparison.
- Function/policy/trigger reconstruction review.
- Row-count reconciliation.
- Re-import of public table data into a staging database after schema creation.

It does **not** by itself prove:

- Supabase Auth password-bearing user restoration.
- Storage binary restoration.
- Edge Function secret restoration.
- SMTP, billing, domain and platform-level configuration restoration.
- A complete tested production recovery.

See `docs/backup-restore-runbook.md` for the required staging restore procedure.

---

## 7) Stage 0 classification

| Requirement | Status |
|---|---|
| Independent backup strategy defined | **VERIFIED** |
| Independent logical export created | **VERIFIED** |
| Backup file integrity verified | **VERIFIED** |
| Recoverable production backup from Supabase dashboard | **NOT VERIFIED** |
| PITR enabled/available | **NOT VERIFIED** |
| Staging restoration from this artifact | **BLOCKED** |
| Restored app smoke test | **BLOCKED** |

Stage 0 remains **NOT APPROVED** until a separate staging restore and application smoke test are completed.
