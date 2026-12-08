# CBT Master Panel — Computer Based Test Practice Portal

CBT practice platform for JAMB, NECO, WAEC, Common Entrance, and Jobs Recruitment. Built on **React + Vite + TypeScript + Tailwind** with **Supabase** (Postgres, Auth, Storage, Edge Functions).

> This is a new, independent project. It does **not** share code, configuration or
> credentials with the Lariken Admission application.

---

## Status

**Phase 1 — foundation.** Auth, roles, RLS, settings and the app shell are in place.
CBT examinations, practice sessions and results follow in Phases 2–4.

## Stack

| Layer | Choice |
|---|---|
| UI | React 18, Vite 6, TypeScript (strict), Tailwind 3 |
| Routing | React Router 7 with role guards |
| Data | Supabase JS + TanStack Query |
| Auth | Supabase Auth — magic link + email OTP, **no passwords** |
| DB | Postgres 15 with row level security |
| Hosting | Vercel |

## Local setup

```bash
npm install
cp .env.example .env.local     # then fill in the Supabase URL + anon key
npm run dev
```

`.env.local` holds only the **public** URL and anon key. The service-role key must never
appear in this repo or in the browser.

## Database

Migrations live in `supabase/migrations/` and are applied in order:

| File | Contents |
|---|---|
| `…0001_enums.sql` | Role, session, status, payment and outcome enums |
| `…0002_tables.sql` | 22 tables, keys, constraints, indexes |
| `…0003_functions.sql` | Role helpers, session lock, numbering, audit triggers |
| `…0004_rls.sql` | RLS policies and column-level grants |
| `…0005_seed.sql` | Institution profile, 2026/2027 session, exam subjects |
| `…0006_storage.sql` | Private buckets and storage policies |

### Applying them

The Supabase CLI needs either a database password or a personal access token:

```bash
supabase login
supabase link --project-ref jopfjgtcyszqsczorfca
supabase db push
```

If you do not have those yet, open **Supabase → SQL Editor**, paste
`supabase/combined.sql` (generated from the six migrations) and run it once.

## Supabase auth configuration

The app uses magic links **and** a 6-digit fallback code, so two dashboard settings matter:

1. **Authentication → URL Configuration**
   - Site URL: `http://localhost:5173` in development, the production domain in production.
   - Additional redirect URLs: `http://localhost:5173/auth/callback` and
     `https://<domain>/auth/callback`.
2. **Authentication → Email Templates → Magic Link**
   Include both the link and the token, otherwise the OTP field cannot work:

   ```html
   <h2>Sign in to CBT Master Panel</h2>
   <p><a href="{{ .ConfirmationURL }}">Open the portal</a></p>
   <p>Or enter this code: <strong>{{ .Token }}</strong></p>
   ```

3. **Authentication → SMTP** — the built-in sender is rate-limited to a handful of messages
   per hour. Configure Resend/SendGrid before inviting real applicants.

### First administrator

1. Sign in once with the owner's email so the account exists.
2. Run `supabase/seed/00_admin_bootstrap.sql` in the SQL Editor with that email.

Until a role is set, every account is `APPLICANT`.

## Sign-in

| Audience | Method |
|---|---|
| Applicants, parents, students | Email magic link, or the 6-digit code from the same email |
| Staff (admin, registrar, exam officer, finance) | Password, using **email or username** |

Staff usernames are stored on `profiles.username` and resolved by the
`resolve_login_email()` RPC, which only accepts active staff roles. The seeded
super administrator is username `cbt-master`; its password is held outside this repo.