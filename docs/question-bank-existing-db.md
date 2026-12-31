# Question Bank & Import Manager (Existing-DB Slice)

Route: `/admin/question-bank` (staff shell: **Examinations → Question bank**; Super Admin shell: **Management → Question bank**).

This slice delivers the **Admin Question Bank & Import Manager** parts of `CBT_New.txt` (Phases 3, 4, 5 and parts of 2/11) **entirely on the existing production database**, with **zero schema, RLS policy, RPC, trigger, table, storage-bucket or edge-function changes**.

No migration was applied. The Stage 0 **NO-GO** gates remain unchanged and in force.

## Roles & access control

- Route and navigation are restricted to `EXAM_MANAGER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_OFFICER']`, matching the server-side `require_staff('ADMIN','SUPER_ADMIN','EXAM_OFFICER')` allow-list inside `admin_save_exam(p jsonb)`.
- `/admin/cbt` (CBT builder) route and sidebar item were also aligned from `STAFF_ROLES` to `EXAM_MANAGER_ROLES` because `CbtBuilder` saves through `admin_save_exam` and previously allowed `REGISTRAR` and `FINANCE` into a screen whose save RPC rejects them (and excluded `SUPER_ADMIN`).
- Candidates (`APPLICANT`, `STUDENT`, `PARENT`) never see the manager. The page itself re-checks `useProfile()` + `canAccess(..., EXAM_MANAGER_ROLES)` in addition to the `<RequireRole>` wrapper.

## What works today (on the live database)

All persistence goes through the existing `admin_save_exam(p jsonb)` RPC and the existing `exams` table columns:

- **Create, edit and publish bank papers** in all 12 non-session categories allowed by `exams_purpose_check` (`PRACTICE`, `GENERIC`, `WAEC`, `NECO`, `JAMB`, `BECE`, `NABTEB`, `GCE`, `COMMON_ENTRANCE`, `POST_UTME`, `JOB`, `APTITUDE`), with optional year (blank = general/all years), subject, duration, total marks, pass mark and class label.
- **Full paper editor** (`PaperWorkspace`):
  - Add/edit/delete/reorder/duplicate questions (2–6 options, True/False supported), radio-marked correct answer, topic, subtopic, difficulty, explanation, image URL, and provenance fields.
  - Search, topic/review/licence/duplicate filters, bulk source & licence updates, bulk approve/reject with reviewer name + timestamp, live governance summary and top topics.
  - Export paper questions as CSV (re-importable) or JSON backup (preserves full metadata).
  - Save as Draft or Save & Publish (or keep Closed on Closed papers).
- **5-step Import Wizard**:
  1. Upload `.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls` or `.json` (max 5 MB, max 2,000 rows per batch with explicit opt-in to load the first 2,000). Supports multi-sheet Excel workbooks with a sheet picker, RFC 4180 quoting/delimiters, native JSON `{ text, options, correctOption }` payloads, template downloads (`.xlsx`, `.csv`, `.json`), default source classification, and either a **new paper** or **append to an existing editable paper** (append never deletes or reorders existing questions).
     - `.zip` files are rejected with an honest explanation: server media-storage tables are not enabled on this stage, so users extract the CSV/Excel/JSON file first.
  2. Column mapping with auto-detection, sample previews, native JSON options banner and required-field checks (`text`, options, `correct`). Changing mapping resets per-row manual patches/approvals so overrides never apply to the wrong column.
  3. Preview with filters (All / Valid / Warnings / Duplicates / Errors), duplicate detection within the batch and against the target paper (excluded by default, toggleable), per-row include overrides, and inline **Fix row / Edit row** using the shared question editor (writes back into raw rows and re-validates; 5th/6th option slots filled into unmapped columns are preserved via fallback-key auto-binding). Error rows cannot be selected until fixed.
  4. Human review & licensing: reviewer name stamping, bulk source/licence editing on ticked rows (changing source resets previous approvals for re-review), approve selected/all eligible rows, live publish-readiness preview on the **combined** target paper, and target status choice.
     - **Safety**: if Publish is requested but readiness fails (unreviewed classified items, rejected items, licence blocks, or empty paper), the paper is **automatically saved as Draft** with an explicit notice.
     - Appending to an already-`Published` paper defaults to **keep Published** (so imports do not silently unpublish a live paper). If it is saved as Draft — by choice or governance auto-draft — an explicit warning explains that it will be hidden from `Read CBT Test` until re-published.
     - File-claimed `verified` values and uploaded `reviewer` fields are **never trusted**: every imported row starts as `pending_review` with no reviewer unless a staff reviewer explicitly approves it in the portal.
     - RPC errors keep the wizard state intact so no in-progress review work is lost.
  5. Receipt showing paper ID, requested vs saved status, added/skipped/duplicate counts, and downloads: full import report CSV, re-importable unimported-rows CSV (with skip reasons and original cells), and exported imported-questions CSV.
- **Cross-paper explorer**: searches question text, topic, subtopic, options and paper title across every paper whose questions this browser can read; filters by category, paper, source type, review status and difficulty. Selected questions can be copied into an existing or new paper with **fresh question IDs**, original provenance preserved, target fingerprint duplicates skipped by default, `device_copy` overwrite confirmation, and automatic Draft downgrade if the target's combined publish readiness fails.
- **Governance rules** (`src/lib/questionBank.ts`):
  - `sourceType` is one of `original_platform`, `licensed_past_question`, `official_sample`, `teacher_contributed`, `ai_assisted_draft`.
  - Publishing (via UI checks — enforced in browser, not DB constraints) requires every classified (`sourceType`-bearing) question to be `verificationStatus === 'verified'` with a non-empty `reviewer`, not `rejected`, and licence-cleared:
    - `licensed` or `public_domain` always clear;
    - `not_required_original` clears only for `original_platform`, `teacher_contributed` or `ai_assisted_draft` (AI drafts are licence-clear but still blocked by mandatory human review);
    - `licensed_past_question` and `official_sample` therefore require `licensed` or `public_domain`.
  - Legacy questions without `sourceType` are advisory-only and never block publishing.
  - Original platform questions are never relabelled as past questions (a warning fires if their text says "past question" while classified `original_platform`).

## Where papers appear to candidates (unchanged behaviour)

- **Published** non-ADMISSION/non-RECRUITMENT papers appear on **`/read-cbt-test` (`Read CBT Test`)** via `practice_tests()`, where candidates choose category and year and must redeem a valid **Practice CBT PIN** (`start_practice_test` / `submit_practice_test`).
- **Draft** and **Closed** papers do not appear in `practice_tests()`.
- The free demo CBT at `/exam?demo=1` for `APPLICANT`/`STUDENT`/`PARENT` is unchanged (free, no year selection). `APPLICANT`/`STUDENT`/`PARENT` landing routes are unchanged.
- Payment, subscription, practice PIN and donation flows are untouched. Paystack key management and the subscription page are untouched.

## Safety guards around live `admin_save_exam` quirks

The live `admin_save_exam` function has behaviours that could damage school data if called blindly. The UI guards against all of them without altering the database:

1. **ADMISSION and RECRUITMENT papers are never saved from the Question Bank.**
   - `admin_save_exam` rewrites `session_id` (to school current session for `ADMISSION`, or `NULL` for non-admission/recruitment) and the live `exams_purpose_target_check` requires `job_opening_id` to be non-null iff `purpose = 'RECRUITMENT'`.
   - Editing or importing into an Admission/Recruitment exam could detach its session/vacancy link or expose exam papers incorrectly. In this manager they are **read-only** (view questions, export CSV/JSON, or create a separate new companion bank paper). They are edited in their existing **Examinations** and **CBT builder** screens.
2. **`purpose` is locked on all existing papers** (`purposeLocked = !isNew`); new bank papers only offer the 12 bank purpose codes. `purpose` is always sent explicitly in the RPC payload (`admin_save_exam` defaults omitted/empty purpose to `'ADMISSION'`, which would trigger the session rewrite above).
3. **`session_id` is never sent** in the RPC payload; bank saves only touch non-session papers.
4. **Existing questions are never blind-overwritten** (see RLS section below): full overwrite always includes either live server-readable questions or an explicitly confirmed device copy; target imports and cross-paper copies are append/merge operations that keep existing questions and generate collision-free IDs.

## RLS visibility model and browser-local storage

Live policy `exams_read` allows a school `ADMIN` or `EXAM_OFFICER` to SELECT rows of `exams` only when tied to a school session or job opening (and allows `SUPER_ADMIN` to SELECT all). Bank papers saved with `session_id = NULL` therefore do **not** come back in a direct `.from('exams')` SELECT for school staff — even though `admin_save_exam` (security definer) returns the saved row to its caller.

`src/lib/questionBankStore.ts` merges three labelled sources:

| Origin | Source | Editable? | Overwrite protection |
| --- | --- | --- | --- |
| `server_readable` ("Live server copy") | Direct `.from('exams')` SELECT | Yes (bank purposes only) | Live row always wins and replaces stale device cache entries |
| `device_copy` ("Saved on this device") | Full row returned by `admin_save_exam` and cached in `localStorage` per user (`cbt_qbank_paper_cache_v1_<uid>`, max 60) | Yes (bank purposes only) | Requires ticking an explicit "confirm device copy overwrite" checkbox before save/import/copy |
| `catalogue_locked` ("Catalogue-only · RLS locked") | `practice_tests()` metadata for published papers not in the two sets above | No (`editable: false`, questions never fabricated) | Never saved; offers read-only metadata view and "create new companion paper in this category" |

Additional honest limits:

- **Moving between browsers:** device copies live only in the browser that saved them. A `catalogue_locked` panel explains safe paths: open the original browser, export JSON and re-import on the new browser as a new paper, or sign in as `SUPER_ADMIN` (which bypasses `exams_read`).
- **Removing a device copy** removes only the browser cache entry; it never deletes the exam on the server.
- **Recent activity tab** (`cbt_qbank_activity_v1_<uid>`, max 80 entries) is explicitly labelled as **browser-local activity only** — it is not the school's server audit log and is not shared across browsers or users. (Saves performed by security-definer RPCs are logged only to the extent existing server triggers already do so.)

## Known limitations imposed by unchanged RPC contracts

Live `start_exam` and `start_practice_test` project only `{ id, text, options }` from each question, and `submit_exam` / `submit_practice_test` grade only by `id` and zero-based integer `correctOption`.

- Metadata stored inside each `exams.questions` JSONB object (`topic`, `subtopic`, `difficulty`, `explanation`, `paper`, `class`, `imageUrl`, `sourceType`, `sourceName`, `sourceReference`, `licenseStatus`, `verificationStatus`, `reviewer`, `reviewDate`, `revision`, etc.) **is stored on the row**, and is safe for grading and answer-key privacy because the live RPCs strip it on delivery.
- **`imageUrl` is not sent to candidates** by the live RPCs. The question editor and import banner warn admins about this; question stems must be self-contained in text until an RPC/RPC-version update is approved under the Stage 0 gates.
- Provenance and licensing gates are enforced **in the admin UI**, not in a database trigger. Another client calling `admin_save_exam` directly could bypass UI publish gates — server-enforced governance requires a future additive RPC migration after Stage 0 NO-GO is cleared.
- Cross-admin concurrency on `device_copy` rows is guarded by the overwrite confirmation, not optimistic locking. Relational bank tables (`question_banks`, normalized `questions`, `question_revisions`, `import_jobs`, `question_media`, etc.), server-stored import audit history, ZIP media extraction into storage buckets, and AI generation providers remain **out of scope on this database stage** until additive migrations and staging restore verification are approved.

## RPC contracts & data preservation

Unchanged: `start_exam`, `submit_exam`, `practice_tests`, `start_practice_test`, `submit_practice_test`, `admin_save_exam` signatures and behaviour. No tables were created, altered, renamed or dropped; no existing rows were deleted or modified except bank papers an authorized exam manager explicitly saves. No service-role key or secret is present anywhere in `src/` or shipped client bundles.

## Tests & verification

- `src/test/questionBank.test.ts` (34 tests): CSV RFC 4180 round-trips & delimiters, header mapping, answer parsing (letters, 1-based numbers, zero-based native JSON), licence & review gates, AI-draft publishing block, legacy advisory behaviour, duplicate detection, row correction round-trips (including unmapped option E and `correctOption` column names), merge uniqueness, cross-paper copy planning, governance summaries.
- `src/test/questionBankStore.test.ts` (5 tests): RLS source merging precedence, deduplication of question IDs, catalogue fallback, lossless coercion, cache/log helpers.
- `src/test/questionImportFile.test.ts` (7 tests): ZIP and file-type/size guards, 2,000-row slicing opt-in, CSV/TSV/JSON parsing, multi-sheet `.xlsx` reading with duplicate header renaming, append-merge safety, unimported rows CSV export.
- `src/test/questionBankAdmin.test.tsx` (3 tests): role guard redirect for non-exam-manager staff, merging of server-readable / device-cached / catalogue-locked papers with honest editability badges and button counts, and rendering of the 5-step Import Wizard with template downloads.
- Existing `src/test/smoke.test.tsx` (10 tests) continues to pass. Total: **59 tests passing**, `tsc --noEmit` clean, ESLint clean on all touched files, `npm run build` clean.
