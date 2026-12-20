import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import PaystackPop from '@paystack/inline-js';
import { supabase } from '@/lib/supabase';
import { functionErrorMessage } from '@/lib/functionError';
import { readPracticeToken, savePracticeToken } from '@/lib/practiceToken';
import { env } from '@/lib/env';
import { usePaystackPublicKey } from '@/hooks/usePaystack';
import { useAuth } from '@/auth/context';
import { useSchoolContext, useSettings } from '@/hooks/usePortal';
import { Alert, Badge, Button, Card, Field, Input, Spinner } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

function formatNaira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function Practice() {
  const { session: authSession, loading: authLoading } = useAuth();
  const [search] = useSearchParams();
  const schoolSlug = search.get('school');
  const context = useSchoolContext(schoolSlug);
  const settings = useSettings();
  const paystack = usePaystackPublicKey(schoolSlug);

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(authSession?.user.email ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issuedPin, setIssuedPin] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState(readPracticeToken());
  const [savedToken, setSavedToken] = useState(readPracticeToken());
  const [unlocked, setUnlocked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasUnusedPin, setHasUnusedPin] = useState(false);

  const schoolName = context.data?.name ?? settings.data?.school_name ?? 'CBT Master Panel';
  const logoUrl = context.data?.logo_url ?? '/brand/crest.png';
  const price = Number(settings.data?.practice_pin_price ?? 0);

  useEffect(() => {
    if (authSession?.user.email) setEmail(authSession.user.email);
  }, [authSession?.user.email]);

  useEffect(() => {
    let cancelled = false;
    async function loadPinStatus() {
      if (!authSession) {
        setHasUnusedPin(false);
        return;
      }
      const { data } = await supabase.rpc('my_practice_pin_status');
      if (!cancelled) {
        const value = (data as { has_unused_pin?: boolean } | null)?.has_unused_pin;
        setHasUnusedPin(Boolean(value));
      }
    }
    loadPinStatus();
    return () => {
      cancelled = true;
    };
  }, [authSession, issuedPin]);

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

    setNotice('Signed in. You can now get your PIN/token below.');
  }

  async function verifyEnteredPin() {
    const value = pinInput.trim().toUpperCase();
    if (!value) {
      setError('Enter a PIN/token first.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const { data, error: rpcError } = await supabase.rpc('check_practice_pin', {
        p_code: value,
      });

      if (rpcError) throw rpcError;

      if (data === true) {
        savePracticeToken(value);
        setSavedToken(value);
        setUnlocked(true);
        setNotice('PIN/token verified. Real past-question practice is unlocked on this device.');
      } else {
        setError('Invalid, used or already-revoked PIN/token. Please check and try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify your PIN/token.');
    } finally {
      setBusy(false);
    }
  }

  async function buyPin() {
    if (!authSession?.user.email) return;

    setError(null);
    setNotice(null);

    if (price <= 0) {
      setError('Practice PIN/token is not available yet. Please try again later.');
      return;
    }

    const publicKey = paystack.data ?? '';
    if (!publicKey) {
      setError('Paystack is not configured for this build.');
      return;
    }

    setBuying(true);

    const reference = `PRA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const popup = new PaystackPop();

    popup.newTransaction({
      key: publicKey,
      email: authSession.user.email,
      amount: Math.round(price * 100),
      reference,
      onSuccess: async (transaction: { reference: string }) => {
        try {
          const { data, error: fnError } = await supabase.functions.invoke('create-practice-pin', {
            body: { reference: transaction.reference },
          });

          const issued = (data as { code?: string } | null)?.code;
          if (fnError || !issued) {
            throw new Error(
              await functionErrorMessage(
                fnError,
                data,
                'We could not verify that payment. Contact support if you were debited.',
              ),
            );
          }

          setIssuedPin(issued);
          setPinInput(issued);
          savePracticeToken(issued);
          setSavedToken(issued);
          setUnlocked(true);
          setNotice('PIN/token issued successfully. Keep it safe.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not issue your PIN.');
        } finally {
          setBuying(false);
        }
      },
      onCancel: () => {
        setBuying(false);
        setError('Payment cancelled.');
      },
    });
  }

  async function copyPin(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function saveEnteredPin() {
    const value = pinInput.trim().toUpperCase();
    if (!value) {
      setError('Enter a PIN/token first.');
      return;
    }
    savePracticeToken(value);
    setSavedToken(value);
    setError(null);
    setNotice('PIN/token saved on this device. Tap Verify to unlock real past-question practice.');
  }

  const signedInStep = authSession ? 2 : 1;
  const hasPinReady = Boolean(issuedPin || savedToken || hasUnusedPin || unlocked);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#eef4ff_0%,_#f8fafc_45%,_#f1f5f9_100%)] dark:bg-[radial-gradient(ellipse_at_top,_#0b1635_0%,_#020617_55%,_#020617_100%)]">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-plum"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to home
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/exam?demo=1"
              className="hidden text-sm font-semibold text-slate-500 hover:text-plum sm:inline"
            >
              Try demo
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-5 lg:col-span-2">
            <div className="animate-fade-rise">
              <div className="inline-flex items-center gap-2 rounded-full bg-plum/10 px-3 py-1 text-xs font-bold text-plum">
                <Sparkles className="h-3.5 w-3.5" /> Practice CBT PIN / token
              </div>
              <div className="mt-4 flex items-center gap-3">
                <img src={logoUrl} alt="" className="h-12 w-12 object-contain" />
                <div>
                  <h1 className="text-2xl font-black tracking-tight text-plum">Get your PIN / token</h1>
                  <p className="text-sm text-slate-500">{schoolName}</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Unlock real past-question CBT practice for WAEC, GCE, JAMB, Common Entrance,
                Post-UTME and job tests. Pay once, get your PIN/token instantly, and practise
                under real exam conditions.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  n: 1,
                  title: 'Sign in',
                  body: 'Use your email and a 6-digit code.',
                  done: Boolean(authSession),
                },
                {
                  n: 2,
                  title: 'Get PIN / token',
                  body: 'Pay securely with Paystack and receive your PIN instantly.',
                  done: hasPinReady,
                },
                {
                  n: 3,
                  title: 'Start practising',
                  body: 'Verify your PIN to unlock real past questions.',
                  done: unlocked,
                },
              ].map((s) => (
                <div
                  key={s.n}
                  className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-900/80"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      s.done
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : signedInStep === s.n
                          ? 'bg-plum text-white'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {s.done ? <CheckCircle2 className="h-4 w-4" /> : s.n}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{s.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{s.body}</p>
                  </div>
                </div>
              ))}
            </div>

            <Card className="border-slate-200/80 bg-white/80 p-4 dark:border-slate-800 dark:bg-slate-900/80">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">What you get</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-plum" />
                  Real past-question CBT experience (PIN/token access).
                </li>
                <li className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-plum" />
                  Practice for WAEC, GCE, JAMB, Common Entrance, Post-UTME &amp; job tests.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-plum" />
                  Instant PIN delivery after payment.
                </li>
              </ul>
            </Card>
          </div>

          <div className="lg:col-span-3">
            <Card className="card-lift space-y-5 border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              {error && <Alert tone="error">{error}</Alert>}
              {notice && <Alert tone="success">{notice}</Alert>}

              {authLoading ? (
                <div className="flex items-center gap-3 py-8 text-sm text-slate-500">
                  <Spinner /> Checking your session…
                </div>
              ) : issuedPin ? (
                <div className="space-y-5 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                    <ShieldCheck className="h-7 w-7" />
                  </div>
                  <div>
                    <Badge tone="green">PIN / token issued</Badge>
                    <h2 className="mt-3 text-xl font-black text-slate-900 dark:text-slate-100">
                      Your practice PIN/token
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Keep this safe. You&rsquo;ll use it to unlock real past-question practice.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-5 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                    <p className="font-mono text-2xl font-black tracking-[0.25em] text-emerald-800 dark:text-emerald-300 sm:text-3xl">
                      {issuedPin}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <Button variant="secondary" onClick={() => copyPin(issuedPin)}>
                      <Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy PIN'}
                    </Button>
                    <Link
                      to="/read-cbt-test"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum px-6 text-sm font-bold text-white hover:bg-plum-light"
                    >
                      Read CBT Test <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                  <Link
                    to="/exam?demo=1"
                    className="inline-block text-xs font-semibold text-slate-500 hover:text-plum"
                  >
                    Or try a free demo first
                  </Link>
                </div>
              ) : !authSession ? (
                step === 'email' ? (
                  <form onSubmit={sendLink} className="space-y-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Step 1</p>
                      <h2 className="mt-1 flex items-center gap-2 text-lg font-black text-slate-900 dark:text-slate-100">
                        <Mail className="h-5 w-5 text-plum" /> Sign in with your email
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                        We&rsquo;ll send a sign-in link and a 6-digit code. No password needed.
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
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <p className="text-center text-xs text-slate-400">
                      By continuing, you agree to sign in to {schoolName}.
                    </p>
                  </form>
                ) : (
                  <form onSubmit={verifyCode} className="space-y-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Step 1</p>
                      <h2 className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">
                        Enter the 6-digit code
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                        Check your inbox (and spam). The same email also contains a sign-in link.
                      </p>
                    </div>
                    <Field label="6-digit code" htmlFor="practice-code">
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
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Step 2</p>
                    <h2 className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">
                      Get your PIN / token
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Signed in as{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {authSession.user.email}
                      </span>
                    </p>
                  </div>

                  {hasUnusedPin && (
                    <Alert tone="success" title="You already have a PIN">
                      A practice PIN is already assigned to your account. Enter it below to unlock
                      real past-question practice.
                    </Alert>
                  )}

                  {price > 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                            Practice CBT PIN / token
                          </p>
                          <p className="mt-1 text-3xl font-black text-plum">{formatNaira(price)}</p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            One-time payment · instant PIN delivery
                          </p>
                        </div>
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-plum/10 text-plum dark:bg-plum/30">
                          <LockKeyhole className="h-6 w-6" />
                        </div>
                      </div>
                      <Button type="button" className="mt-4 w-full" loading={buying} onClick={buyPin}>
                        <ClipboardCheck className="h-4 w-4" /> Pay &amp; get PIN
                      </Button>
                      <p className="mt-2 text-center text-xs text-slate-400">
                        Secure payment by Paystack. Your PIN is issued instantly after verification.
                      </p>
                    </div>
                  ) : (
                    <Alert tone="info" title="PIN/token price not set yet">
                      The practice PIN/token price has not been configured. You can still practise
                      the demo CBT for free while real past-question access is being set up.
                    </Alert>
                  )}

                  <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                      <KeyRound className="h-4 w-4 text-plum" /> Already have a PIN / token?
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Enter it below, then tap Verify to unlock real past-question practice.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <Input
                        value={pinInput}
                        onChange={(event) => setPinInput(event.target.value.toUpperCase())}
                        placeholder="PRA-XXXXX"
                        className="font-mono tracking-wider"
                      />
                      <Button variant="secondary" onClick={saveEnteredPin} className="sm:shrink-0">
                        Save PIN
                      </Button>
                    </div>
                    {savedToken && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> PIN/token saved on this device.
                      </p>
                    )}

                    <Button
                      type="button"
                      onClick={verifyEnteredPin}
                      loading={busy}
                      className="mt-3 w-full"
                    >
                      <Unlock className="h-4 w-4" /> Verify PIN &amp; unlock
                    </Button>

                    {unlocked && (
                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                        <p className="flex items-center gap-2 font-semibold">
                          <ShieldCheck className="h-4 w-4" /> Real past-question practice unlocked.
                        </p>
                        <Link
                          to="/read-cbt-test"
                          className="mt-2 inline-flex items-center gap-1.5 font-bold underline underline-offset-2"
                        >
                          Read CBT Test <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    {(savedToken || unlocked) && (
                      <Link
                        to="/read-cbt-test"
                        className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-plum px-6 text-sm font-bold text-white hover:bg-plum-light"
                      >
                        Read CBT Test <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                    <Link
                      to="/exam?demo=1"
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Practice demo <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      to="/dashboard"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Dashboard
                    </Link>
                  </div>

                  <button
                    type="button"
                    className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                    onClick={async () => {
                      await supabase.auth.signOut();
                      setIssuedPin(null);
                      setUnlocked(false);
                      setStep('email');
                      setCode('');
                      setNotice(null);
                      setError(null);
                    }}
                  >
                    Use a different email
                  </button>
                </div>
              )}
            </Card>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-400">
              Need help? Call 09055705575, 08035233432, 08119991614.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
