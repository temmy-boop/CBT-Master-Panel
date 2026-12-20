// Shared email + WhatsApp delivery for Edge Functions.
// Secrets: GMAIL_USER, GMAIL_APP_PASSWORD, WHATSAPP_TOKEN, WHATSAPP_PHONE_ID

import nodemailer from 'npm:nodemailer@6.9.16';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const GMAIL_USER = Deno.env.get('GMAIL_USER') ?? '';
const GMAIL_PASSWORD = Deno.env.get('GMAIL_APP_PASSWORD') ?? '';
const WA_TOKEN = Deno.env.get('WHATSAPP_TOKEN') ?? '';
const WA_PHONE_ID = Deno.env.get('WHATSAPP_PHONE_ID') ?? '';
const WA_API_VERSION = Deno.env.get('WHATSAPP_API_VERSION') ?? 'v20.0';

export const emailConfigured = Boolean(GMAIL_USER && GMAIL_PASSWORD);
export const whatsappConfigured = Boolean(WA_TOKEN && WA_PHONE_ID);

const TEMPLATE_APPLICATION = Deno.env.get('WHATSAPP_TEMPLATE_APPLICATION') ?? '';
const TEMPLATE_ADMISSION = Deno.env.get('WHATSAPP_TEMPLATE_ADMISSION') ?? '';
const TEMPLATE_LANG = Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en_US';

export function templateFor(kind: 'application' | 'admission'): string | null {
  const name = kind === 'application' ? TEMPLATE_APPLICATION : TEMPLATE_ADMISSION;
  return name || null;
}

export const templateLanguage = TEMPLATE_LANG;

/** Nigerian numbers are stored locally (0803…); WhatsApp wants 234803… */
export function normalisePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = String(input).replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = `234${digits.slice(1)}`;
  if (digits.startsWith('2340')) digits = `234${digits.slice(4)}`;
  if (!digits.startsWith('234') && digits.length === 10) digits = `234${digits}`;
  return digits;
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  fromName = 'CBT Master Panel',
): Promise<{ ok: boolean; error?: string }> {
  if (!emailConfigured) return { ok: false, error: 'Email is not configured.' };

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: GMAIL_USER, pass: GMAIL_PASSWORD },
    });

    await transporter.sendMail({
      from: `"${fromName}" <${GMAIL_USER}>`,
      to,
      subject,
      html,
    });

    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Email failed' };
  }
}

export async function sendWhatsApp(
  to: string,
  body: string,
): Promise<{ ok: boolean; skipped?: boolean; error?: string; id?: string }> {
  if (!whatsappConfigured) {
    return { ok: false, skipped: true, error: 'WhatsApp is not configured.' };
  }

  const phone = normalisePhone(to);
  if (!phone) return { ok: false, error: 'No valid phone number.' };

  try {
    const response = await fetch(
      `https://graph.facebook.com/${WA_API_VERSION}/${WA_PHONE_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WA_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone,
          type: 'text',
          text: { preview_url: false, body },
        }),
      },
    );

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        ok: false,
        error: payload?.error?.message ?? `WhatsApp HTTP ${response.status}`,
      };
    }

    return { ok: true, id: payload?.messages?.[0]?.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'WhatsApp failed' };
  }
}

/** WhatsApp-approved template message (required for business-initiated sends). */
export async function sendWhatsAppTemplate(
  to: string,
  template: string,
  params: string[],
  lang = TEMPLATE_LANG,
): Promise<{ ok: boolean; skipped?: boolean; error?: string; id?: string }> {
  if (!whatsappConfigured) {
    return { ok: false, skipped: true, error: 'WhatsApp is not configured.' };
  }

  const phone = normalisePhone(to);
  if (!phone) return { ok: false, error: 'No valid phone number.' };

  try {
    const response = await fetch(
      `https://graph.facebook.com/${WA_API_VERSION}/${WA_PHONE_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WA_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
          template: {
            name: template,
            language: { code: lang },
            components: [
              {
                type: 'body',
                parameters: params.map((text) => ({ type: 'text', text })),
              },
            ],
          },
        }),
      },
    );

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      return { ok: false, error: payload?.error?.message ?? `WhatsApp HTTP ${response.status}` };
    }

    return { ok: true, id: payload?.messages?.[0]?.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'WhatsApp failed' };
  }
}

/** Records every attempt so the school can see what was delivered. */
export async function logMessage(
  admin: SupabaseClient,
  entry: {
    channel: 'EMAIL' | 'WHATSAPP';
    recipient: string;
    template: string;
    status: string;
    providerId?: string | null;
    error?: string | null;
    payload?: Record<string, unknown> | null;
  },
) {
  await admin.from('message_log').insert({
    channel: entry.channel,
    recipient: entry.recipient,
    template: entry.template,
    status: entry.status,
    provider_id: entry.providerId ?? null,
    error: entry.error ?? null,
    payload: entry.payload ?? null,
    sent_at: entry.status === 'SENT' ? new Date().toISOString() : null,
  });
}
