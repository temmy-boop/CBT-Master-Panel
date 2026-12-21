# Recruitment Model Reconciliation (Stage 0)

**Project:** CBT Master Panel  
**Status:** **VERIFIED for naming/model reconciliation**  
**Rule:** Do not create duplicate recruitment tables without an approved functional requirement.

---

## 1) Original proposed model vs actual model

The earlier platform blueprint referenced separate conceptual tables such as:

- `recruitment_attempts`
- `interview_slots`
- `interview_bookings`

Those names are **not present** in production or in the local migration set. They should be treated as conceptual names from the blueprint, not as existing schema.

The actual implemented model is:

| Concern | Actual object |
|---|---|
| Vacancy / job opening | `public.job_openings` |
| Candidate application | `public.job_applications` |
| Interview scheduling | columns on `public.job_applications`: `interview_at`, `interview_location`, `interview_notes` |
| Custom invitation text | `public.job_openings.invitation_message` |
| Recruitment CBT paper | `public.exams` with `purpose = 'RECRUITMENT'` and `job_opening_id` |
| Recruitment attempt | `public.exam_attempts.job_application_id` |
| Candidate status transition | `submit_exam()` moves `job_applications.status` from `INVITED` to `TESTED` |

---

## 2) Evidence from local migrations

### `20261204000030_recruitment.sql`

- Creates `job_openings` and `job_applications`.
- Adds `exams.purpose` and `exams.job_opening_id`.
- Adds `exam_attempts.job_application_id`.
- Adds `exam_attempts_one_candidate` check so an attempt belongs to either an admission application or a job application, not both.
- Adds unique index `exam_attempts_job_idx` on `(exam_id, job_application_id)` where job application is present.
- Adds RLS policies for school-scoped vacancy/application visibility.

### `20261204000031_recruitment_tested.sql`

- Overrides `submit_exam(uuid, jsonb)` so a recruitment candidate is moved from `INVITED` to `TESTED` after submission.

### `20261204000032_recruitment_cv_interviews.sql`

- Adds `job_openings.invitation_message`.
- Adds `job_applications.interview_at`, `interview_location`, `interview_notes`.
- Adds `admin_bulk_update_job_applications` and `admin_schedule_job_interview`.

### `20261220000003_exam_years_and_categories.sql`

- Expands `exams.purpose` to include practice/category values while preserving `RECRUITMENT`.
- Keeps the rule that only `RECRUITMENT` exams may have a `job_opening_id`.

---

## 3) Evidence from application code

- `src/pages/admin/Recruitment.tsx` reads/writes `job_openings`, `job_applications`, and interview fields through existing RPCs.
- `src/pages/Dashboard.tsx` and `src/components/layout/AppShell.tsx` consume `my_job_applications()` and display interview details.
- `src/pages/admin/CbtBuilder.tsx` selects `job_openings` when attaching a recruitment paper.

---

## 4) Live production verification

Production contains:

- `job_openings`
- `job_applications`
- interview columns on `job_applications`
- `exam_attempts.job_application_id`
- `exams.purpose = 'RECRUITMENT'` constraint branch

Production does **not** contain:

- `recruitment_attempts`
- `interview_slots`
- `interview_bookings`

Current row counts are `job_openings = 0` and `job_applications = 0`, so there is no conflicting historical data pattern.

---

## 5) Future integration decision

Recommended reconciliation:

1. Keep `job_openings` as the source of truth for vacancies.
2. Keep `job_applications` as the source of truth for candidates and interview state.
3. Treat `exam_attempts.job_application_id` as the existing recruitment attempt link.
4. Do not add `recruitment_attempts` unless a new requirement explicitly needs a separate entity.
5. Do not add `interview_slots`/`interview_bookings` unless scheduling needs evolve beyond the current single interview timestamp/location/notes model.
6. If a future normalized interview model is approved, it must be additive and must backfill from `job_applications` with source IDs and reconciliation totals.

---

## 6) Stage 0 classification

| Requirement | Status |
|---|---|
| Actual recruitment architecture identified | **VERIFIED** |
| Difference from original proposed names documented | **VERIFIED** |
| Existing structures preserved | **VERIFIED** |
| No duplicate tables created | **VERIFIED** |
| Future integration approach documented | **VERIFIED** |
