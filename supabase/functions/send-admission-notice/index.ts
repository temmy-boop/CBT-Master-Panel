// send-admission-notice
// Emails and (when configured) WhatsApps an admitted candidate.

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: auth } = await userClient.auth.getUser();
    if (!auth?.user) return json({ error: 'Please sign in first.' }, 401);

    const { application_id } = await req.json().catch(() => ({ application_id: '' }));
    if (!application_id) return json({ error: 'application_id is required.' }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: app } = await admin.from('applications').select('*').eq('id', application_id).maybeSingle();
    if (!app) return json({ error: 'Application not found.' }, 404);

    const { data: profile } = await admin
      .from('profiles')
      .select('role')
      .eq('id', auth.user.id)
      .maybeSingle();

    const staff = ['SUPER_ADMIN', 'ADMIN', 'REGISTRAR', 'EXAM_OFFICER'].includes(
      String(profile?.role ?? ''),
    );
    if (app.profile_id !== auth.user.id && !staff) {
      return json({ error: 'Not allowed.' }, 403);
    }
    if (app.status !== 'ADMITTED') return json({ error: 'Candidate is not admitted.' }, 400);
    if (app.admission_notice_sent_at) return json({ sent: false, reason: 'Already notified.' });

    const { data: student } = await admin
      .from('students')
      .select('admission_no')
      .eq('application_id', app.id)
      .maybeSingle();

    const { data: settings } = await admin.from('settings').select('*').eq('id', 1).maybeSingle();
    const { data: session } = await admin
      .from('sessions')
      .select('name')
      .eq('id', app.session_id)
      .maybeSingle();

    const school = settings?.school_name ?? 'CBT Master Panel';
    const fullName = [app.surname, app.first_name].filter(Boolean).join(' ');
    const klass = app.class_admitted ?? app.proposed_class;

    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;background:#f4edf3;padding:24px 12px;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e5dfe4;border-radius:16px;overflow:hidden;">
    <div style="background:#3C0830;padding:24px 30px;">
      <p style="margin:0;color:#FCC410;font-size:12px;letter-spacing:2px;text-transform:uppercase;">${esc(school)}</p>
      <h1 style="margin:6px 0 0;color:#fff;font-size:21px;">You have been admitted</h1>
    </div>
    <div style="padding:24px 30px;color:#1f2937;font-size:14px;line-height:1.7;">
      <p style="margin:0 0 12px;">Dear ${esc(fullName)},</p>
      <p style="margin:0 0 16px;">Congratulations. You have been offered admission into <strong>${esc(klass)}</strong> for the <strong>${esc(session?.name ?? '')}</strong> session.</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 18px;">
        <tr><td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;width:45%;">Admission number</td><td style="padding:8px 12px;border:1px solid #e2e8f0;font-family:monospace;font-weight:bold;">${esc(student?.admission_no ?? '—')}</td></tr>
        <tr><td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;">Application number</td><td style="padding:8px 12px;border:1px solid #e2e8f0;font-family:monospace;">${esc(app.application_no)}</td></tr>
        <tr><td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:bold;">Resumption</td><td style="padding:8px 12px;border:1px solid #e2e8f0;">${esc(app.resumption_date ?? 'To be announced')}</td></tr>
      </table>
      <p style="margin:0 0 16px;">Sign in to the portal with this email address to download your provisional admission letter. No password is required — we will email you a sign-in code.</p>
      <p style="margin:0;font-size:12px;color:#64748b;">This offer is provisional until the acceptance fee is paid and documents are verified.</p>
    </div>
  </div>
</div>`;

    const emailResult = await sendEmail(
      app.email,
      `Admission offered — ${school}`,
      html,
      school,
    );
    await logMessage(admin, {
      channel: 'EMAIL',
      recipient: app.email,
      template: 'admission_notice',
      status: emailResult.ok ? 'SENT' : 'FAILED',
      error: emailResult.error ?? null,
    });

    let whatsapp: { ok: boolean; skipped?: boolean; error?: string } = { ok: false, skipped: true };
    if (whatsappConfigured && app.phone) {
      const template = templateFor('admission');

      const body =
        `Congratulations ${fullName}! You have been admitted to ${school} (${klass}).\n` +
        `Admission number: ${student?.admission_no ?? 'pending'}\n` +
        `Sign in with your email to download the letter.`;

      whatsapp = template
        ? await sendWhatsAppTemplate(app.phone, template, [
            fullName,
            klass,
            student?.admission_no ?? 'pending',
          ])
        : await sendWhatsApp(app.phone, body);

      await logMessage(admin, {
        channel: 'WHATSAPP',
        recipient: app.phone,
        template: template ?? 'admission_notice',
        status: whatsapp.ok ? 'SENT' : whatsapp.skipped ? 'SKIPPED' : 'FAILED',
        error: whatsapp.error ?? null,
      });
    }

    await admin
      .from('applications')
      .update({ admission_notice_sent_at: new Date().toISOString() })
      .eq('id', app.id);

    return json({ sent: emailResult.ok, whatsapp: whatsapp.ok });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
