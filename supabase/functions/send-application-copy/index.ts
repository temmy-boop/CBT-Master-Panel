// send-application-copy
// Emails the applicant a readable copy of the application they submitted.
// JWT verification is ON; the caller must own the application (staff may resend).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  logMessage,
  sendEmail,
  sendWhatsApp,
  sendWhatsAppTemplate,
  templateFor,
  whatsappConfigured,
} from '../_shared/notify.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const GMAIL_USER = Deno.env.get('GMAIL_USER') ?? '';
const GMAIL_PASSWORD = Deno.env.get('GMAIL_APP_PASSWORD') ?? '';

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

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type Row = [string, unknown];

function section(title: string, rows: Row[]): string {
  const body = rows
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '')
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:7px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;width:42%;color:#334155;">${esc(label)}</td>
        <td style="padding:7px 12px;border:1px solid #e2e8f0;color:#0f172a;">${esc(value)}</td>
      </tr>`,
    )
    .join('');

  if (!body) return '';
  return `
    <h2 style="margin:22px 0 8px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:#3C0830;">${esc(title)}</h2>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">${body}</table>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    if (!GMAIL_USER || !GMAIL_PASSWORD) {
      return json({ error: 'Email is not configured.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: auth } = await userClient.auth.getUser();
    if (!auth?.user) return json({ error: 'Please sign in first.' }, 401);

    const { application_id } = await req.json().catch(() => ({ application_id: '' }));
    if (!application_id) return json({ error: 'application_id is required.' }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: app, error: appError } = await admin
      .from('applications')
      .select('*')
      .eq('id', application_id)
      .maybeSingle();

    if (appError || !app) return json({ error: 'Application not found.' }, 404);

    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', auth.user.id)
      .maybeSingle();

    const staff = ['SUPER_ADMIN', 'ADMIN', 'REGISTRAR', 'EXAM_OFFICER'].includes(
      String(profile?.role ?? ''),
    );

    if (app.profile_id !== auth.user.id && !staff) {
      return json({ error: 'You cannot request a copy of this application.' }, 403);
    }

    if (app.copy_sent_at) {
      return json({ sent: false, reason: 'A copy was already emailed.' });
    }

    const { data: settings } = await admin.from('settings').select('*').eq('id', 1).maybeSingle();
    const { data: session } = await admin
      .from('sessions')
      .select('name')
      .eq('id', app.session_id)
      .maybeSingle();

    const school = settings?.school_name ?? 'CBT Master Panel';
    const fullName = [app.surname, app.first_name, app.middle_name].filter(Boolean).join(' ');

    const languages = Array.isArray(app.languages)
      ? app.languages
          .map((l: { language?: string; fluent?: string }) => `${l.language}${l.fluent === 'no' ? ' (not fluent)' : ''}`)
          .filter(Boolean)
          .join(', ')
      : '';

    const schools = Array.isArray(app.previous_schools)
      ? app.previous_schools
          .map((s: { school?: string; start?: string; end?: string }) => {
            if (!s.school) return '';
            const years = s.start || s.end ? ` (${s.start ?? ''}–${s.end ?? ''})` : '';
            return `${s.school}${years}`;
          })
          .filter(Boolean)
          .join('; ')
      : '';

    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;background:#f4edf3;padding:24px 12px;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5dfe4;border-radius:16px;overflow:hidden;">
    <div style="background:#3C0830;padding:24px 30px;">
      <p style="margin:0;color:#FCC410;font-size:12px;letter-spacing:2px;text-transform:uppercase;">${esc(school)}</p>
      <h1 style="margin:6px 0 0;color:#ffffff;font-size:21px;">Application received</h1>
      <p style="margin:8px 0 0;color:#ffffff;opacity:.85;font-size:13px;">${esc(session?.name ?? '')} admission</p>
    </div>

    <div style="padding:24px 30px;color:#1f2937;font-size:14px;line-height:1.7;">
      <p style="margin:0 0 8px;">Dear ${esc(fullName)},</p>
      <p style="margin:0 0 4px;">Thank you. Your application has been received and is being processed.</p>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">
        <tr>
          <td style="padding:9px 12px;background:#3C0830;color:#FCC410;font-weight:bold;width:42%;border:1px solid #3C0830;">Application number</td>
          <td style="padding:9px 12px;border:1px solid #e2e8f0;font-family:monospace;font-weight:bold;font-size:15px;">${esc(app.application_no)}</td>
        </tr>
        <tr>
          <td style="padding:9px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;">Examination number</td>
          <td style="padding:9px 12px;border:1px solid #e2e8f0;font-family:monospace;font-weight:bold;">${esc(app.exam_no ?? '—')}</td>
        </tr>
        <tr>
          <td style="padding:9px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;">Status</td>
          <td style="padding:9px 12px;border:1px solid #e2e8f0;color:#047857;font-weight:bold;">${esc(app.status)}</td>
        </tr>
      </table>

      ${section('Candidate', [
        ['Full name', fullName],
        ['Date of birth', app.date_of_birth],
        ['Gender', app.gender],
        ['Place of birth', app.place_of_birth],
        ['Nationality', app.nationality],
        ['Religion', app.religion],
        ['State of origin', app.state_of_origin],
        ['Local government', app.lga],
        ['Address', app.address],
        ['Phone', app.phone],
        ['Email', app.email],
        ['Sibling in college', app.sibling_in_college],
        ['Languages', languages],
      ])}

      ${section('Admission', [
        ['Class applied for', app.proposed_class],
        ['Examination centre', app.exam_centre],
        ['Previous schools', schools],
        ['Head teacher contact', app.principal_contact],
        ['Awards', app.awards],
        ['Favourite subject', app.favourite_subject],
        ['Academic rating', app.academic_rating],
        ['Suspension history', app.suspension_details],
      ])}

      ${section('Mother', [
        ['Title', app.mother_title],
        ['Name', app.mother_name],
        ['Phone', app.mother_phone],
        ['Email', app.mother_email],
        ['Occupation', app.mother_occupation],
        ['Employer', app.mother_employer],
      ])}

      ${section('Father', [
        ['Title', app.father_title],
        ['Name', app.father_name],
        ['Phone', app.father_phone],
        ['Email', app.father_email],
        ['Occupation', app.father_occupation],
        ['Employer', app.father_employer],
      ])}

      ${section('Sponsor & declaration', [
        ['Sponsored by', app.sponsor],
        ['Other sponsor', app.sponsor_other],
        ['Signed by', app.declaration_name],
      ])}

      <div style="margin-top:24px;padding:14px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;">
        <p style="margin:0;font-size:13px;color:#1d4ed8;font-weight:bold;">Keep this email</p>
        <p style="margin:6px 0 0;font-size:12px;color:#334155;">
          Bring your examination slip and a recent passport photograph to the examination hall.
          Sign in at the portal with this email address — no password is required.
        </p>
      </div>

      <p style="margin:18px 0 0;font-size:12px;color:#64748b;">
        Need help? Reply to this email or contact ${esc(settings?.email ?? 'the admissions office')}.
      </p>
    </div>
  </div>
</div>`;

    const subject = `Application ${app.application_no} received — ${school}`;
    const emailResult = await sendEmail(app.email, subject, html, school);
    await logMessage(admin, {
      channel: 'EMAIL',
      recipient: app.email,
      template: 'application_copy',
      status: emailResult.ok ? 'SENT' : 'FAILED',
      error: emailResult.error ?? null,
    });

    let whatsapp: { ok: boolean; skipped?: boolean; error?: string } = {
      ok: false,
      skipped: true,
    };

    if (whatsappConfigured && app.phone) {
      const template = templateFor('application');

      const body =
        `Hello ${fullName}, your application to ${school} was received.\n` +
        `Application: ${app.application_no}\n` +
        `Exam number: ${app.exam_no ?? 'pending'}\n` +
        `Keep this message — you will need it on examination day.`;

      whatsapp = template
        ? await sendWhatsAppTemplate(app.phone, template, [
            fullName,
            app.application_no,
            app.exam_no ?? 'pending',
          ])
        : await sendWhatsApp(app.phone, body);

      await logMessage(admin, {
        channel: 'WHATSAPP',
        recipient: app.phone,
        template: template ?? 'application_copy',
        status: whatsapp.ok ? 'SENT' : whatsapp.skipped ? 'SKIPPED' : 'FAILED',
        error: whatsapp.error ?? null,
      });
    }

    await admin
      .from('applications')
      .update({ copy_sent_at: new Date().toISOString() })
      .eq('id', app.id);

    return json({ sent: emailResult.ok, whatsapp: whatsapp.ok, to: app.email });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
