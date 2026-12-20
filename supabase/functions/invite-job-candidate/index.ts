// invite-job-candidate
// HR creates a recruitment candidate and emails them a sign-in invitation.
// The candidate uses the normal magic-link login with the invited email.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { sendEmail, logMessage } from '../_shared/notify.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: auth } = await userClient.auth.getUser();
    if (!auth?.user) return json({ error: 'Please sign in first.' }, 401);

    const { data: profile } = await userClient
      .from('profiles')
      .select('role, school_id, full_name')
      .eq('id', auth.user.id)
      .maybeSingle();

    if (!profile || !['ADMIN', 'SUPER_ADMIN'].includes(profile.role)) {
      return json({ error: 'Only an administrator can invite candidates.' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const jobOpeningId = String(body.job_opening_id ?? '').trim();
    const fullName = String(body.full_name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();

    if (!jobOpeningId || !fullName || !email) {
      return json({ error: 'Vacancy, candidate name and email are required.' }, 400);
    }

    const { data: job } = await admin
      .from('job_openings')
      .select('id, title, department, school_id, invitation_message')
      .eq('id', jobOpeningId)
      .maybeSingle();

    if (!job) return json({ error: 'Vacancy not found.' }, 404);
    if (profile.role !== 'SUPER_ADMIN' && job.school_id !== profile.school_id) {
      return json({ error: 'That vacancy belongs to another school.' }, 403);
    }

    const { data: application, error: inviteError } = await userClient.rpc(
      'admin_invite_job_candidate',
      {
        p: {
          job_opening_id: jobOpeningId,
          full_name: fullName,
          email,
          phone,
        },
      },
    );

    if (inviteError || !application) {
      return json({ error: inviteError?.message ?? 'Could not save the candidate.' }, 400);
    }

    const { data: school } = await admin
      .from('schools')
      .select('name')
      .eq('id', job.school_id)
      .maybeSingle();

    const schoolName = school?.name ?? 'CBT Master Panel';
    const site = (req.headers.get('origin') ?? 'https://cbt-master-panel.vercel.app').replace(
      /\/+$/,
      '',
    );
    const loginUrl = `${site}/login`;
    const custom = String(job.invitation_message ?? '').trim();
    const customHtml = custom
      ? `<div style="margin:0 0 18px;padding:14px 16px;border-left:4px solid #4a1140;background:#f8f3f6;border-radius:6px;">
           ${escapeHtml(custom).replace(/\r?\n/g, '<br/>')}
         </div>`
      : '';

    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a;line-height:1.6;">
        <p>Dear ${escapeHtml(fullName)},</p>
        ${customHtml}
        <p>
          ${escapeHtml(schoolName)} has invited you to take a computer-based test for the
          <strong>${escapeHtml(job.title)}</strong>${job.department ? ` (${escapeHtml(job.department)})` : ''} role.
        </p>
        <p>To begin, sign in to the staff recruitment portal with this email address:</p>
        <p style="margin:24px 0;">
          <a href="${loginUrl}" style="background:#4a1140;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;">
            Sign in to the portal
          </a>
        </p>
        <p>
          Use <strong>${escapeHtml(email)}</strong> on the sign-in page. No password is required —
          we will email you a sign-in link and a six-digit code. Your test will appear on your
          dashboard once the school publishes it.
        </p>
        <p>If you were not expecting this invitation, you can ignore this email.</p>
        <p style="margin-top:28px;color:#64748b;font-size:13px;">
          ${escapeHtml(schoolName)} · Admissions &amp; Recruitment
        </p>
      </div>
    `;

    const sent = await sendEmail(
      email,
      `Test invitation: ${job.title} — ${schoolName}`,
      html,
      schoolName,
    );

    await logMessage(admin, {
      channel: 'EMAIL',
      recipient: email,
      template: 'JOB_INVITATION',
      status: sent.ok ? 'SENT' : 'FAILED',
      error: sent.error ?? null,
      payload: { job_opening_id: jobOpeningId, application_id: application.id },
    });

    return json({
      application,
      email_sent: sent.ok,
      email_error: sent.ok ? null : sent.error ?? 'Email could not be sent.',
    });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : 'Unexpected error.' },
      500,
    );
  }
});
