// create-practice-pin
// Instantly issues a Practice CBT PIN/token after a verified Paystack payment.
// This is deliberately separate from the admission route (verify-pin-payment):
//   * price comes from settings.practice_pin_price (not sessions.pin_price)
//   * codes are stored in public.practice_pins (not public.pins)
// JWT verification is ON: only a signed-in user can claim a PIN.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const PAYSTACK_SECRET = (Deno.env.get('PAYSTACK_SECRET_KEY') ?? '').trim();

async function paystackSecret(admin: ReturnType<typeof createClient>): Promise<string> {
  // The admin portal stores both test and live keys; verification must use the
  // same mode the payment popup used.
  const { data: platform } = await admin
    .from('platform_settings')
    .select('paystack_mode, paystack_secret_key, paystack_test_secret_key')
    .eq('id', 1)
    .maybeSingle();

  const mode = platform?.paystack_mode === 'live' ? 'live' : 'test';
  const configured = mode === 'live'
    ? platform?.paystack_secret_key
    : platform?.paystack_test_secret_key || platform?.paystack_secret_key;

  return String(configured || PAYSTACK_SECRET || '').trim();
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SALT = 'CBTPRACTICE_PIN_V1';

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

function randomCode(): string {
  let out = 'PRA';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length];
  return out;
}

async function hashCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(`${code}${SALT}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: auth, error: authError } = await userClient.auth.getUser();
    const user = auth?.user;
    if (authError || !user) return json({ error: 'Please sign in first.' }, 401);

    const body = await req.json().catch(() => ({} as { reference?: string }));
    const reference = typeof body?.reference === 'string' ? body.reference.trim() : '';
    if (!reference) return json({ error: 'A payment reference is required.' }, 400);

    const secret = await paystackSecret(admin);
    if (!secret) {
      return json({ error: 'Payments are not configured yet.' }, 500);
    }

    // Practice price lives on settings, completely separate from admission pricing.
    const { data: settings, error: settingsError } = await admin
      .from('settings')
      .select('practice_pin_price')
      .eq('id', 1)
      .maybeSingle();

    if (settingsError) {
      return json({ error: 'Could not load the practice PIN price.' }, 500);
    }

    const price = Number(settings?.practice_pin_price ?? 0);
    if (!price || price <= 0) {
      return json({ error: 'Practice PIN/token is not available right now.' }, 400);
    }

    // One PIN per payment reference.
    const { data: already } = await admin
      .from('practice_pins')
      .select('id')
      .eq('reference', reference)
      .maybeSingle();

    if (already) {
      return json({ error: 'That payment has already been used for a PIN.' }, 409);
    }

    // Verify with Paystack (the secret key never leaves the server).
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } },
    );

    const payload = await verifyRes.json().catch(() => null);
    const tx = payload?.data;

    if (!verifyRes.ok || !payload?.status || tx?.status !== 'success') {
      return json({ error: 'That payment could not be verified.' }, 400);
    }

    const paid = Number(tx.amount ?? 0) / 100;
    if (Math.abs(paid - price) > 0.5) {
      return json(
        { error: `Payment amount mismatch: expected NGN ${price}, received NGN ${paid}.` },
        400,
      );
    }

    // Issue the PIN instantly.
    const code = randomCode();
    const codeHash = await hashCode(code);

    const { data: pin, error: pinError } = await admin
      .from('practice_pins')
      .insert({
        reference,
        code_hash: codeHash,
        code_hint: code.slice(-4),
        assigned_to: user.id,
        amount: paid,
      })
      .select('id')
      .single();

    if (pinError || !pin) {
      return json({ error: pinError?.message ?? 'Could not issue your PIN.' }, 500);
    }

    const { error: orderError } = await admin.from('practice_pin_orders').insert({
      reference,
      email: user.email ?? null,
      amount: paid,
      status: 'PAID',
      pin_id: pin.id,
      paid_at: new Date().toISOString(),
    });

    if (orderError) console.error('practice_pin_orders insert failed:', orderError.message);

    return json({ code, amount: paid });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : 'Unexpected error' },
      500,
    );
  }
});
