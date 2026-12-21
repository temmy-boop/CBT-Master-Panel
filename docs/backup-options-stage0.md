# Backup, PITR and Staging Options (Stage 0)

**Project:** CBT Master Panel (`jopfjgtcyszqsczorfca`)  
**Status:** **PARTIALLY VERIFIED**  
**Rule:** No subscription upgrade, PITR add-on purchase, or new billable project without explicit authorization.

---

## 1) Observed Supabase Management API state

Endpoint checked:

`GET /v1/projects/{ref}/database/backups`

Observed fields:

- `region = eu-west-1`
- `walg_enabled = true`
- `pitr_enabled = false`
- `backups = []`
- `physical_backup_data = {}`

Conclusion:

- WAL-G capability flag is enabled, but that alone does not prove a usable restore point.
- No managed backups are listed by the API.
- PITR is reported disabled.
- Physical backup metadata is empty through the API.

Additional API probes found no exposed scheduled-backup list, download, restore-point, PITR, billing, subscription or add-on endpoints for this token.

**Dashboard check still required:** `Project Settings > Database > Backups`, `Point in Time`, and organization billing/plan.

---

## 2) Backup availability and retention by Supabase plan

According to current Supabase documentation:

| Plan | Automatic daily backups | Retention | PITR |
|---|---:|---:|---|
| Free | Not included | None | Not included |
| Pro | Included | 7 days | Paid add-on |
| Team | Included | 14 days | Paid add-on |
| Enterprise | Included/custom | Custom | Paid add-on |

The current organization plan is **NOT VERIFIED** through the available API. It must be checked in the Supabase Dashboard.

Important limitations from Supabase docs:

- Daily database backups do **not** include Storage object binaries, only metadata.
- Custom role passwords are not stored in downloadable daily backups.
- Deleting a project permanently removes backups.
- Free-tier projects are paused after inactivity.
- Restoring into a new project is a paid-plan feature and requires physical backups on the source project.

---

## 3) PITR availability and cost

Supabase documentation states PITR is available on Pro, Team and Enterprise as an add-on.

| Recovery retention | Approximate monthly price |
|---:|---:|
| 7 days | about $100/month |
| 14 days | about $200/month |
| 28 days | about $400/month |

PITR would provide up to seconds-granularity recovery, with a typical worst-case RPO of about two minutes when WAL archiving is active.

**Current project:** PITR reported disabled. Do not enable or purchase without explicit authorization.

---

## 4) Restore-to-new-project option

Supabase supports restoring a backup into a new project from the Database Backups dashboard.

What it transfers:

- Database schema, data and indexes.
- Database roles, permissions and users.
- Auth user data including hashed passwords.
- Vault encryption root key.

What it does **not** fully transfer:

- Storage object binary files — only metadata.
- Edge Functions.
- Auth settings and API keys.
- Realtime/database/integration settings.
- Project settings and add-ons.

Restrictions:

- Paid plan required.
- Physical backups enabled on source required.
- New project incurs additional monthly cost.
- The cloned project cannot be used as a source for further clones.
- Binary restore may start external extension jobs such as `pg_cron`; review before use.

Current API evidence shows `physical_backup_data={}` and no listed backups, so this path is **NOT VERIFIED** until the dashboard is checked.

---

## 5) Independent logical export

An independent Management API JSON logical export was created locally. It includes all public schema metadata and all 36 public table rows, plus safe auth and storage metadata.

Status: **VERIFIED as an integrity-checked export**, but **NOT VERIFIED as a complete restore point** because it excludes:

- Auth password hashes.
- Storage object binaries.
- Vault keys and secrets.
- Edge Function secrets.
- Platform/project settings outside SQL-visible configuration.

A native `supabase db dump` was attempted but blocked because this machine has no Docker/Podman runtime.

---

## 6) Storage backup requirement

Database backups do not back up Storage object binaries.

Current live state:

- `applicant-documents` — private, versioning disabled.
- `job-cvs` — private, versioning disabled.
- `public-assets` — public, versioning disabled.
- Storage objects currently exported: **0**.

Even with zero objects today, a future backup procedure must separately export/download object binaries whenever files are uploaded.

---

## 7) Required authorization decisions

Before Stage 0 can progress:

1. Confirm current Supabase plan in Dashboard.
2. Decide whether to enable PITR (approximately $100/month for 7 days).
3. Decide whether to create a staging project.
   - Free plan: up to 2 active projects; API shows 1 active project, so a free staging slot may be possible if the organization is on Free.
   - Pro/Team: additional projects typically add compute cost, about $10/month for Micro after the included credit.
4. Confirm who will perform the dashboard restore-to-new-project or staging restore.
5. Confirm whether Docker/Podman may be installed on this machine for native logical dumps.

No charges or new billable resources have been created during this audit.
