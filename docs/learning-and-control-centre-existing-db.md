# Learning Mode, Learning Centre & Control Centre (Existing-DB Slice)

**Status:** Shipped on the live database with **zero schema, RLS policy, RPC, trigger, storage, or Edge Function changes**.
Stage 0 remains **NO-GO** and every `stage1_*` feature flag remains off. No `stage1_*` compatibility RPC is called from any page in this slice.

## 1. What runs live today vs what is Stage 1-blocked

### Runs live on the existing database
- **Learning Centre (`/learning`, candidate roles `APPLICANT`, `STUDENT`, `PARENT`)**
  - Real personal KPIs (sessions, mean score, answered, correct, incorrect, unanswered), 14-day activity chart, and day streaks computed from the candidate's own demo attempts, Learning Mode sessions, and bookmarks on that browser.
  - Weakest-area subject breakdown and examination-body breakdown with one-click subject retry drills.
  - Saved demo question bookmarks with answers **hidden by default** until the learner clicks **Reveal answer**.
  - Live `practice_tests()` paper recommendations (card grid) linking to `/read-cbt-test` where category, year, and the **Practice PIN/token gate** are still enforced. Links never bypass the PIN gate.
- **Learning Mode runner (`/learning/practice`, candidate roles)**
  - Modes: `?mode=retry` (retry incorrect), `?mode=bookmarks`, `?mode=subject&subject=...`, `?mode=random`, `?mode=custom&keys=...`.
  - **Untimed:** shows elapsed time only; never auto-submits. **Finish session early** uses an inline two-step confirmation (`Finish & record`), never a native `confirm()`.
  - **Instant feedback only on free demo questions from `DEMO_EXAMS`:** answers lock on click and highlight correct vs chosen option with explanation text when present. Skipping a question advances without revealing anything.
  - Paid/official papers are **never** pulled into Learning Mode or ungraded client-side scoring. They stay timed, PIN-gated, server-graded (`start_exam` / `submit_exam` totals-only).
- **Control Centre (`/super`, `SUPER_ADMIN` only)**
  - Heading `Control Centre`; sidebar label in `SuperShell` is `Control Centre` (`end` active matching so subroutes do not keep `/super` highlighted).
  - Live bank governance KPIs (published bank papers, catalogue questions, directly readable papers, missing provenance, human-verified count, awaiting review), purpose and subject breakdowns, real `exam_attempts` and `profiles` aggregates under caller RLS, school/subscription overview, and admission vs subscription revenue cards with explicit source labels.
  - Safe-column server audit preview (`.select('id, actor_role, action, entity, entity_id, created_at')`) and clearly labelled device-local Question Bank activity (`This browser only · not a server log`).
  - Role-checked `ModuleLauncherGrid` built from `MODULE_CATALOG` filtered by `canAccess(role, entry.roles)` and cross-checked in tests against the real `<Route>` guards in `App.tsx`.
  - Reachable staff/admin pages from `SuperShell` sidebar via distinct pathnames: `/admin/cbt` (CBT builder), `/admin/audit` (Audit log), `/admin/migration` (Stage 1 readiness). No duplicate sidebar links share a pathname with different query strings.
- **Staff examination overview (`/admin`, `STAFF_ROLES` = `ADMIN`, `REGISTRAR`, `EXAM_OFFICER`, `FINANCE`)**
  - Keeps the four admission stat cards and adds `data-testid="admin-cbt-overview"` with RLS-honest CBT figures, role-checked tool launcher, and a compact restricted-metrics panel.
  - `Audit.tsx` shows `Row-level security limits audit visibility to SUPER_ADMIN` to non-`SUPER_ADMIN` viewers (such as `ADMIN` via `/admin/audit`) instead of implying zero activity.
- **Question Bank deep links (`/admin/question-bank?tab=...`)**
  - `?tab=papers` (default, clears `tab`), `?tab=import`, `?tab=explore`, `?tab=activity` open the exact tab directly and stay synced with tab clicks.

### Blocked by Stage 0 NO-GO / current live RLS (not built or faked here)
- Phase 3 relational question bank tables and server-side topic/revision tables.
- Phase 5 server-persisted import job history and audit triggers on `exams` / `questions`.
- Phase 8 backend freemium entitlements, Flutterwave adapter, and platform-wide practice PIN revenue/attempt analytics.
- Phase 9 teacher/class model, Phase 10 PDF/document library bucket and table.
- Phase 12 RLS hardening: `practice_attempts`, `practice_pins`, `practice_pin_orders`, `platform_settings`, and `admission_sequences` currently have **RLS enabled with zero SELECT policies** (and revoked privileges on several), so PostgREST returns no rows to any client role.

## 2. Why restricted metrics never show `0`

The platform rule is: **never fabricate numbers or disguise a permission boundary as a real zero.**

1. **RLS-blocked / non-exposed platform metrics** (`RESTRICTED_METRICS` in `src/lib/controlCentreStats.ts`, rendered by `RestrictedMetricsGrid` with `data-testid="restricted-metrics-grid"`):
   - Per-student practice attempt analytics (`practice_attempts` has RLS with no SELECT policy).
   - Practice PIN sales and practice PIN revenue (`practice_pins`, `practice_pin_orders` have RLS with no SELECT policies). Admission PIN revenue from `super_summary()` and school subscription revenue from `super_schools_overview()` are labelled explicitly with their source tables and are **not** practice revenue.
   - Platform-wide question provenance/review audit trail (no `exams` audit triggers; Question Bank activity log is per-browser per-user localStorage).
   - Item-level difficulty / topic mastery across platform practice (per-question practice answers live in unreadable `practice_attempts` and legacy questions lack `topic`).
   - Each card renders a `Not exposed by DB` badge, the exact reason, and `To unlock: ...` (the additive migration/policy change required). It **never renders a numeric `0` or `₦0` headline**.
2. **Unfiltered-but-empty numeric samples** show `—` (em dash), never a fabricated `0%`. For example, mean visible CBT score on `/super` and `/admin` shows `—` when no scored attempts are visible.
3. **Readable local collections** on the Learning Centre **do** show real `0` counts (e.g., `0` incorrect answers when the learner's own recorded attempts genuinely have zero incorrect answers), because those collections are actually readable and complete for this device.
4. **Unclassified legacy questions are not "pending approval".** Live `exams` rows have 216 questions with no `sourceType`. `computePaperQuestionStats` reports them explicitly as `missingSourceType` / missing provenance; `computeGovernanceSummary` keeps `byVerification.legacy` separate from `pendingApproval` so unclassified legacy items are never counted as if someone actively submitted them for review.

## 3. `exams_read` RLS nuance for bank papers

Live policy `exams_read` allows a `SELECT` on `exams` only when:
- the caller is `SUPER_ADMIN` (via JWT `app_metadata.role`), OR
- `exams.session_id` belongs to the caller's school (`my_school_id()`), OR
- `exams.job_opening_id` belongs to a job opening in the caller's school.

All **18 live bank papers have `session_id = NULL` and `job_opening_id = NULL`**:
- `SUPER_ADMIN` reads all 18 directly with full `questions` JSONB. Counts of provenance/metadata on `/super` therefore reflect full question content.
- Candidates and school staff (`ADMIN`, `REGISTRAR`, `EXAM_OFFICER`, `FINANCE` — note there is **no role check inside the school branch**, only school ownership) cannot directly `SELECT` those `session_id IS NULL` rows.
- Everyone can read published bank paper **metadata** (title, subject, category, year, duration, question count, and the caller's own `attempts` / `best_score`) via the `practice_tests()` RPC.
- Because of this:
  - `/admin` shows **Published bank papers** from `practice_tests()` and **School exam papers** from direct `exams` `SELECT` as separate, explicitly labelled KPIs, plus an info alert explaining why catalogue papers are metadata-only in direct exam `SELECT` (shown whenever `catalogueNotDirectlyReadable > 0`).
  - `practice_tests()` `attempts` and `best_score` are always labelled as **the signed-in account's own records**, never platform-wide attempt totals.

## 4. Route-guard and link matrix

Link targets must pass **both** the React `RequireRole` guard in `App.tsx` **and** the viewer's expected RLS visibility. Every `MODULE_CATALOG` entry is tested against both `App.tsx` guards and `canAccess`.

| Route | `RequireRole` in `App.tsx` | Notes |
| --- | --- | --- |
| `/super` | `SUPER_ADMIN` (`SUPER_ROLES`) | `SuperShell`; heading `Control Centre` |
| `/admin` | `STAFF_ROLES` (`ADMIN`, `REGISTRAR`, `EXAM_OFFICER`, `FINANCE`) | **`SUPER_ADMIN` gets `/forbidden` here** — never link `SUPER_ADMIN` to `/admin` |
| `/admin/subscription`, `/admin/sittings`, `/admin/reports`, `/admin/exams`, `/admin/applications`, `/admin/notifications` | `STAFF_ROLES` | Never put in `SUPER_ADMIN` launcher or sidebar |
| `/admin/pins`, `/admin/sessions`, `/admin/migration`, `/admin/audit`, `/admin/recruitment` | `ADMIN_ROLES` (`SUPER_ADMIN`, `ADMIN`) | On `/admin`, `PINs sold` card link and `Stage 1 readiness` link render only for `ADMIN_ROLES` (plain non-linked card otherwise). On `/admin/audit`, `ADMIN` sees the RLS notice; `/admin/audit` in `MODULE_CATALOG` is restricted to `['SUPER_ADMIN']` to match RLS visibility of audit rows. |
| `/admin/question-bank`, `/admin/cbt` | `EXAM_MANAGER_ROLES` (`SUPER_ADMIN`, `ADMIN`, `EXAM_OFFICER`) | Links on `/admin` shown only when `canAccess(role, EXAM_MANAGER_ROLES)` |
| `/learning` | `CANDIDATE_ROLES` | Candidate sidebar link `Learning Centre` uses `end` matching |

`AppShell` `NavItem` supports `end?: boolean`, set on `/dashboard`, `/learning`, `/learning/practice`, `/admin`, and `SuperShell` sets `end` on `/super` so parent links are not highlighted on child routes. Every sidebar link has a distinct pathname.

## 5. Browser storage keys and answer-key boundary

| Key | Writer | Contents | Contains answer keys / question text? |
| --- | --- | --- | --- |
| `cbt_demo_attempts` (existing shape, unchanged) | `Exam.tsx` `submitDemo` | `{ id, examId, title, category, subject, score, total, answered, completedAt, wrongQuestionIds[] }` (wrong + skipped question IDs) | IDs only — no question text, no chosen option text, no answer keys |
| `cbt_study_bookmarks` (existing shape, unchanged) | `Exam.tsx` review & `LearningPractice.tsx` | `{ key, examId, questionId, text, options, correctOption, category, subject, savedAt }` for **free `DEMO_EXAMS` questions only** | Yes — **only free demo answers**, which are already public to students during demo review; UI still hides the answer until Reveal |
| `cbt_learning_sessions_v1` (**new, additive**) | `studyStore.recordLearningSession` | `{ id, mode, subject, category, startedAt, completedAt, durationSeconds, score, total, answered, questionKeys[], wrongKeys[], skippedKeys[] }` (max 80 records, dedupe by `id`, `questionKey = "${examId}:${questionId}"`) | **No.** Only question keys and outcome key arrays. Never question text, chosen option text, or `correctOption` |
| `cbt_qbank_paper_cache_v1_<userId>` (existing) | `questionBankStore` | Device-cached paper copies previously saved on this browser (needed because non-`SUPER_ADMIN` staff cannot re-`SELECT` `session_id IS NULL` papers under `exams_read`) | Staff-side cache only, never exposed to candidate routes |
| `cbt_qbank_activity_v1_<userId>` (existing) | `questionBankStore` | Per-browser, per-user Question Bank action log | Labelled "This browser" — never presented as platform audit |

Additional hard rules preserved:
- Official simulations and paid practice tests never write `correctOption` or answer text into `localStorage`.
- Paid/official questions never appear in Learning Mode instant feedback or bookmarks. `DEMO_EXAMS` is the only source of instant feedback answers, and it is already shipped in the client bundle for the free demo experience.
- Never render raw `audit_logs.before_data` / `after_data` (which contain legacy `sessions.form_prefix = 'LAR'`). Audit queries in `SuperAdmin.tsx` and `Audit.tsx` explicitly `.select('id, actor_role, action, entity, entity_id, created_at')`.
- Zero "Lariken" strings in `src/`.

## 6. Missed-question mastery and partial-attempt guard

`collectMissedQuestionStats` in `src/lib/learningEngine.ts` combines demo attempts and Learning Mode sessions keyed by `examId:questionId`:
- Demo attempts mark a question non-correct when its question ID is in `wrongQuestionIds` (which includes skipped questions from `submitDemo`).
- **Partial-attempt guard (`nonCorrectCovered`):** legacy demo attempts may only list a subset of missed IDs in `wrongQuestionIds`. Non-wrong IDs are counted as correct **only when** `a.answered === a.total || wrongSet.size >= Math.max(0, totalQuestions - a.score)`. This prevents legacy partial attempts from falsely marking unseen questions as mastered.
- Learning Mode sessions mark `questionKeys` answered-right as correct, and `wrongKeys` and `skippedKeys` as non-correct. A skipped question therefore stays in the unresolved retry pool until answered correctly later.

## 7. Verification

- `npx tsc --noEmit` — 0 errors.
- `npm test` — **10 test files, 101 tests passing**, including:
  - `learningEngine.test.ts` (19 tests: shuffle mapping, retry/bookmark/subject/custom/random builders, partial-attempt guard, streaks, analytics, governance-independent logic).
  - `controlCentreStats.test.ts` (9 tests: paper question stats, missing provenance, licence split, RLS attempt/profile stats, and every `MODULE_CATALOG` link checked against real `App.tsx` `RequireRole` roles and `canAccess` for all 8 user roles).
  - `learningPractice.test.tsx` (4 tests: no feedback before answering, lock + highlight after wrong pick, key-only `localStorage` verification, skip reveals nothing and records `skippedKeys`, retry deep link preselection, bookmark answer hidden until Reveal, PIN-gated paid links).
  - `controlCentre.test.tsx` (6 tests: `/super` real 18-paper/216-question KPIs + 216 missing provenance, 4 `Not exposed by DB` cards with no `0` headline, no `STAFF_ROLES`-only links for `SUPER_ADMIN`, safe-column audit select and `LAR` never rendered, `/admin` links and scope labels for `EXAM_OFFICER` / `FINANCE` / `ADMIN`, `Audit` RLS banner behaviour).
  - `questionBankAdmin.test.tsx` (4 tests including `?tab=import` deep link and URL sync).
- `npx eslint` on all touched source and test files — **0 errors, 0 warnings**.
- `npm run build` — succeeds.
