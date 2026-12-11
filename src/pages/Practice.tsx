import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ClipboardCheck, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import PaystackPop from '@paystack/inline-js';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { usePaystackPublicKey } from '@/hooks/usePaystack';
import { useAuth } from '@/auth/context';
import { useCurrentSession, useSchoolContext, useSettings } from '@/hooks/usePortal';
import { Alert, Button, Card, Field, Input } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

function formatNaira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Practice CBT entry point.
 *
 * Flow:
 *  1. Candidate enters their email and receives a sign-in link / 6-digit code.
 *  2. Once signed in, they buy a practice PIN with Paystack.
 *  3. The issued PIN unlocks the CBT practice area.
 */
export default function Practice() {
  const { session: authSession, loading: authLoading } = useAuth();
  const [search] = useSearchParams();
  const schoolSlug = search.get('school');
  const context = useSchoolContext(schoolSlug);
  const settings = useSettings();
  const { session } = useCurrentSession();
  const paystack = usePaystackPublicKey(schoolSlug);

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(authSession?.user.email ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issuedPin, setIssuedPin] = useState<string | null>(null);

  const schoolName = context.data?.name ?? settings.data?.school_name ?? 'CBT Master Panel';
  const logoUrl = context.data?.logo_url ?? '/brand/crest.png';
  const price = Number(session.data?.pin_price ?? 0);

  async function sendLink(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const { data: existing } = await supabase.auth.getSession();
    if (existing.session && existing.session.user.email !== email.trim()) {
      await supabase.auth.signOut();
    }

    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${env.siteUrl}/auth/callback`,
      },
    });

    setBusy(false);

    if (sendError) {
      setError(sendError.message);
      return;
    }

    setNotice(`We sent a sign-in link and a 6-digit code to ${email.trim()}.`);
    setStep('code');
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });

    setBusy(false);

    if (verifyError) {
      setError(verifyError.message);
      return;
    }

    // AuthProvider picks up the new session; no navigation required.
    setNotice('Signed in. You can now buy your practice PIN below.');
  }

  async function buyPin() {
    if (!authSession?.user.email || !session.data) return;
    setError(null);
    setBuying(true);

    const publicKey = paystack.data ?? '';
    if (!publicKey) {
      setError('Paystack is not configured for this build.');
      setBuying(false);
      return;
    }

    const reference = `PRA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const popup = new PaystackPop();

    popup.newTransaction({
      key: publicKey,
      email: authSession.user.email,
      amount: Math.round(price * 100),
      reference,
      onSuccess: async (transaction: { reference: string }) => {
        try {
          const { data, error: fnError } = await supabase.functions.invoke('verify-pin-payment', {
            body: { reference: transaction.reference, school_slug: schoolSlug || null },
          });

          if (fnError) {
            throw new Error('We could not verify that payment. Contact us if you were debited.');
          }

          const issued = (data as { code?: string } | null)?.code;
          if (!issued) throw new Error('Payment verified but no PIN was returned.');

          setIssuedPin(issued);
          setBuying(false);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not issue your PIN.');
          setBuying(false);
        }
      },
      onCancel: () => {
        setBuying(false);
        setError('Payment cancelled.');
      },
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-plum"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to home
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src={logoUrl} alt="" className="h-16 w-16 object-contain" />
            <h1 className="mt-4 text-2xl font-black tracking-tight text-plum">Practice CBT</h1>
            <p className="mt-1 text-sm text-slate-500">
              {schoolName} &middot; CBT Experience Success
            </p>
          </div>

          <Card className="space-y-5">
            {error && <Alert tone="error">{error}</Alert>}
            {notice && <Alert tone="success">{notice}</Alert>}

            {authLoading ? (
              <p className="py-6 text-center text-sm text-slate-500">Checking your session…</p>
            ) : issuedPin ? (
              <div className="space-y-4 text-center">
                <ShieldCheck className="mx-auto h-10 w-10 text-emerald-600" />
                <div>
                  <h2 className="text-lg font-black text-slate-900">Your practice PIN</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Keep this safe. Use it to unlock your CBT practice.
                  </p>
                </div>
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 font-mono text-2xl font-black tracking-[0.3em] text-emerald-700">
                  {issuedPin}
                </p>
                <Link
                  to="/exam"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-plum px-6 text-sm font-bold text-white hover:bg-plum-light"
                >
                  Start practising
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : !authSession ? (
              step === 'email' ? (
                <form onSubmit={sendLink} className="space-y-4">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Mail className="h-4 w-4 text-plum" /> Enter your email
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-500">
                      We&apos;ll send you a sign-in link and a 6-digit code. Then buy a PIN to
                      practise the CBT.
                    </p>
                  </div>
                  <Field label="Email address" htmlFor="practice-email">
                    <Input
                      id="practice-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </Field>
                  <Button type="submit" className="w-full" loading={busy}>
                    Get my sign-in link
                  </Button>
                </form>
              ) : (
                <form onSubmit={verifyCode} className="space-y-4">
                  <Field
                    label="6-digit code"
                    htmlFor="practice-code"
                    hint="Check your inbox (and spam). The same email also contains a sign-in link."
                  >
                    <Input
                      id="practice-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]*"
                      maxLength={8}
                      required
                      placeholder="123456"
                      className="text-center text-lg tracking-[0.4em]"
                      value={code}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                    />
                  </Field>
                  <Button type="submit" className="w-full" loading={busy} disabled={code.length < 6}>
                    Verify and continue
                  </Button>
                  <button
                    type="button"
                    className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                    onClick={() => {
                      setStep('email');
                      setCode('');
                      setNotice(null);
                      setError(null);
                    }}
                  >
                    Use a different email
                  </button>
                </form>
              )
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <KeyRound className="h-4 w-4 text-plum" />
                  Signed in as <span className="font-semibold text-slate-700">{authSession.user.email}</span>
                </div>

                {price > 0 ? (
                  <>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                        Practice PIN
                      </p>
                      <p className="mt-1 text-2xl font-black text-plum">{formatNaira(price)}</p>
                    </div>
                    <Button type="button" className="w-full" loading={buying} onClick={buyPin}>
                      <ClipboardCheck className="h-4 w-4" /> Buy PIN with Paystack
                    </Button>
                    <p className="text-center text-xs text-slate-400">
                      Payment is handled by Paystack. Your PIN is issued instantly.
                    </p>
                  </>
                ) : (
                  <Alert tone="info" title="PIN not required">
                    No PIN price is configured for the current session. You can head straight to
                    practice.
                  </Alert>
                )}

                <Link
                  to="/exam"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  Go to CBT practice
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <button
                  type="button"
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    setIssuedPin(null);
                    setStep('email');
                    setCode('');
                  }}
                >
                  Use a different email
                </button>
              </div>
            )}
          </Card>

          <p className="mt-6 text-center text-[11px] leading-relaxed text-slate-400">
            Need help? Call 09055705575, 08035233432, 08119991614.
          </p>
        </div>
      </main>
    </div>
  );
}
