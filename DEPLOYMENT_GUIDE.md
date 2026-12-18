# CBT Exam Panel - Vercel Deployment Guide

## 📋 Current Status

- **Project**: Built and ready at `G:\CBT Exam Panel\`
- **Build Output**: `dist/` directory exists with static assets
- **Vercel Project**: `cbt-master-panel` on account `temmy7`
- **Current State**: No production deployment yet

## 🚀 Quick Deployment Options

### Option 1: Vercel Dashboard (Drag & Drop)

1. Go to: <https://vercel.com/new>
2. Drag and drop the `G:\CBT Exam Panel` folder onto the page
3. Or click "Import Project" → "Upload"
4. Vercel will auto-detect it's a Vite project

### Option 2: Vercel CLI

```bash
# Install if not already
npm install -g vercel

# Login (first time only)
vercel login

# From the project directory
cd "G:\CBT Exam Panel"

# Initialize and deploy
vercel
# Follow prompts:
# - Set up and deploy? Yes
# - Which scope? temmy7
# - Link to existing project? No (new project)
# - Project name? cbt-master-panel
# - Framework? Vite (or skip)
# - Root directory? . (current)
# - Build command? npm run build
# - Output directory? dist
# - Install command? npm install
# - Preview command? npm run preview

# Deploy
vercel --prod
```

### Option 3: Git Integration

1. Push the code to a GitHub/GitLab repository
2. Connect the repo to Vercel at <https://vercel.com/new>
3. Vercel will auto-detect Vite framework

## ⚙️ Environment Variables Setup

After deployment, add these to **Vercel Project Settings → Environment Variables**:

### Required Variables

| **Variable** | **Value** | **Notes** |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://jopfjgtcyszqsczorfca.supabase.co` | Public - safe for browser |
| `VITE_SUPABASE_ANON_KEY` | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpvcGZqZ3RjeXN6cXNjem9yZmNhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2NDc2NjcsImV4cCI6MjExMjIyMzY2N30.-TPjOg6cREWrI8jRRFW4Vl0z-K2ZWaDtY-FkBC1KK1M` | Public - safe for browser |
| `VITE_PAYSTACK_PUBLIC_KEY` | `pk_test_baf1729e092969ad4d0a66dc206b63d62fddddca` | Public key for Paystack payments |
| `VITE_SITE_URL` | `https://cbt-master-panel.vercel.app` | **Must match your live URL** (change from localhost) |

### Secret Variables (NOT in .env.local - set in Vercel dashboard)

| **Variable** | **Set Via** | **Purpose** |
|---|---|---|
| `RESEND_API_KEY` | Supabase Dashboard → Settings → Secrets | Email delivery for magic links/OTP |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Dashboard → Settings → Secrets | Server-side only (never client) |
| `KUDISMS_PASSWORD` | Supabase Dashboard → Settings → Secrets | SMS gateway password |

### How to Set Secrets in Supabase:

1. Go to: <https://app.supabase.com/project/jopfjgtcyszqsczorfca>/settings/secrets
2. Click "Add Secret"
3. Add each key-value pair:
   - `RESEND_API_KEY` = `<your Resend API key from the keys file>`
   - `SUPABASE_SERVICE_ROLE_KEY` = *(from your desktop file or Supabase project)*
   - `KUDISMS_PASSWORD` = `<your KudiSMS password from the keys file>`

### How to Set Environment Variables in Vercel:

1. Go to: <https://vercel.com/temmy7/cbt-master-panel/settings> (or new project)
2. Navigate to "Environment Variables"
3. Add each variable listed above
4. For sensitive vars, mark as "Protected" (hides from build logs)

## 🔧 Vercel Configuration (`vercel.json`)

The project already has `vercel.json` at the root:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/index.html",
      "headers": [{ "key": "Cache-Control", "value": "no-cache" }]
    }
  ]
}
```

This configures:
- **Framework**: Vite
- **Build**: `npm run build` (creates `dist/`)
- **Rewrites**: SPA routing (all routes → index.html)
- **Caching**: Assets cached 1 year, index.html no-cache

## 📱 Post-Deployment Verification

After deployment, test these URLs:

| **Page** | **Expected URL** | **Purpose** |
|---|---|---|
| **App** | `https://cbt-master-panel.vercel.app` | Main CBT Exam Panel |
| **Login** | `/login` | Sign in with magic link |
| **Dashboard** | `/dashboard` | Applicant dashboard |
| **Admin** | `/admin` | Staff admin panel (password) |
| **Exam** | `/exam` | Take a computer-based test |

### Test Checklist

- [ ] Page loads without CORS errors
- [ ] Sign-in with magic link works
- [ ] Exam start/stop/timer works
- [ ] Answers submit and auto-grade
- [ ] Results appear after publish
- [ ] Admin can create/publish exams
- [ ] Paystack payment flow (if configured)

## 🛠️ Troubleshooting

### Common Issues

| **Problem** | **Solution** |
|---|---|
| Blank page / 404 on refresh | Ensure `vercel.json` rewrites are correct and env vars are set |
| Auth not working | Check `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` match Supabase project |
| Paystack payment fails | Verify `VITE_PAYSTACK_PUBLIC_KEY` is correct and secret key is in Supabase secrets |
| Email not received | Check `RESEND_API_KEY` is set in Supabase secrets and "From Address" is configured |
| API routes 404 | Ensure Supabase Edge Functions are deployed separately (if used) |

### Supabase Auth Configuration (Critical)

In Supabase Dashboard → Authentication → URL Configuration:

- **Site URL**: `https://cbt-master-panel.vercel.app` (production)
- **Additional redirect URLs**: `https://cbt-master-panel.vercel.app/auth/callback`

Also ensure email templates include both the confirmation link AND the 6-digit token (as documented in README).

## 📦 Build Locally First (Optional)

To verify build works before deploying:

```bash
cd "G:\CBT Exam Panel"
npm install
npm run build
# Check dist/ was created successfully
# Then deploy to Vercel
```

## 🆘 Need Help?

- **Vercel Support**: https://vercel.com/support
- **Supabase Support**: https://supabase.com/support
- **Project GitHub**: https://github.com/temmy-boop/CBT-Master-Panel

---
*Generated: 2026-12-08*