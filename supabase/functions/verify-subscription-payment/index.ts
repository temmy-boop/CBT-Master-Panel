// verify-subscription-payment: a school pays the software owner for a plan.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const FALLBACK_SECRET = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';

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

    const { data: profile } = await admin
      .from('profiles')
      .select('role, school_id')
      .eq('id', auth.user.id)
      .maybeSingle();

    const { reference, planId, schoolId } = await req.json().catch(() => ({}));
    if (!reference || !planId) return json({ error: 'Reference and plan are required.' }, 400);

    const school = profile?.role === 'SUPER_ADMIN' ? schoolId : profile?.school_id;
    if (!school) return json({ error: 'No school is linked to this account.' }, 400);

    const { data: plan } = await admin
      .from('subscription_plans')
      .select('*')
      .eq('id', planId)
      .maybeSingle();
    if (!plan) return json({ error: 'Unknown plan.' }, 400);

    // Owner's collection keys: test/live are both stored in the admin portal.
    const { data: platform } = await admin
      .from('platform_settings')
      .select('paystack_mode, paystack_secret_key, paystack_test_secret_key')
      .eq('id', 1)
      .maybeSingle();
    const mode = platform?.paystack_mode === 'live' ? 'live' : 'test';
    const configured = mode === 'live'
      ? platform?.paystack_secret_key
      : platform?.paystack_test_secret_key || platform?.paystack_secret_key;
    const secret = String(configured || FALLBACK_SECRET || '').trim();
    if (!secret) return json({ error: 'Payments are not configured.' }, 500);

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } },
    );
    const payload = await verifyRes.json();
    if (!verifyRes.ok || !payload?.status || payload?.data?.status !== 'success') {
      return json({ error: 'That payment could not be verified.' }, 400);
    }

    const paid = Number(payload.data.amount || 0) / 100;
    const expected = Number(plan.price);

    if (Math.abs(paid - expected) > 0.01) {
      return json(
        { error: `Payment amount mismatch: expected ₦${expected}, received ₦${paid}.` },
        400,
      );
    }

    const { data: existing } = await admin
      .from('school_subscriptions')
      .select('id')
      .eq('reference', reference)
      .maybeSingle();
    if (existing) return json({ error: 'That payment has already been applied.' }, 409);

    const { data: schoolRow } = await admin
      .from('schools')
      .select('subscription_expires_at')
      .eq('id', school)
      .maybeSingle();

    const current = schoolRow?.subscription_expires_at
      ? new Date(schoolRow.subscription_expires_at)
      : new Date();
    const base = current.getTime() > Date.now() ? current : new Date();
    const expires = new Date(base.getTime() + Number(plan.duration_days) * 86400000);

    await admin.from('school_subscriptions').insert({
      school_id: school,
      plan_id: plan.id,
      amount: paid,
      reference,
      status: 'PAID',
      expires_at: expires.toISOString(),
    });

    await admin
      .from('schools')
      .update({
        plan_id: plan.id,
        subscription_expires_at: expires.toISOString(),
        status: 'ACTIVE',
      })
      .eq('id', school);

    return json({ plan: plan.name, expires_at: expires.toISOString(), amount: paid });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
