import { useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Mail, User } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { useAuth } from '@/auth/context';
import { Alert, Button, Field, Input, PasswordInput } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cn } from '@/lib/cn';

type Mode = 'code' | 'password' | 'reset';
type Step = 'email' | 'code';

async function clearExistingSession(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    // Refresh token may already be expired/revoked; clear local storage anyway
    // so an old session cannot mask the account being signed in.
    await supabase.auth.signOut({ scope: 'local' });
  }
}

export default function Login() {
  const { session } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const next = params.get('next');
  const resetNotice = (location.state as { notice?: string } | null)?.notice ?? null;
  const [mode, setMode] = useState<Mode>(() =>
    resetNotice || (next && (next.startsWith('/admin') || next.startsWith('/super')))
      ? 'password'
      : 'code',
  );

  // magic link / OTP
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');

  // staff password
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(resetNotice);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function sendLink(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    // Signing in as a different email must not keep an existing (e.g. admin)
    // session alive, otherwise the old session masks the new sign-in.
    await clearExistingSession();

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

    try {
      if (next && next.startsWith('/')) {
        sessionStorage.setItem('cbt-master:next', next);
      } else {
        sessionStorage.removeItem('cbt-master:next');
      }
    } catch {
      /* storage unavailable */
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

    if (verifyError) {
      setBusy(false);
      setError(verifyError.message);
      return;
    }

    window.location.assign('/auth/callback');
  }

  async function sendReset(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${env.siteUrl}/reset-password`,
    });

    setBusy(false);

    if (resetError) {
      setError(resetError.message);
      return;
    }

    setNotice(
      `If ${email.trim()} belongs to an account, a password reset link is on its way. Check the inbox and spam folder.`,
    );
  }

  async function signInWithPassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    await clearExistingSession();

    let resolvedEmail = identifier.trim();

    if (!resolvedEmail.includes('@')) {
      const { data, error: lookupError } = await supabase.rpc('resolve_login_email', {
        p_identifier: resolvedEmail,
      });

      if (lookupError) {
        setBusy(false);
        setError('Could not check that username. Please try again.');
        return;
      }

      if (!data) {
        setBusy(false);
        setError('Incorrect username or password.');
        return;
      }

      resolvedEmail = String(data);
    }

    const { error: authError } = await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

    if (authError) {
      setBusy(false);
      setError('Incorrect username or password.');
      return;
    }

    try {
      if (next && next.startsWith('/') && !next.startsWith('//')) {
        sessionStorage.setItem('cbt-master:next', next);
      } else {
        sessionStorage.removeItem('cbt-master:next');
      }
    } catch {
      /* storage unavailable */
    }

    window.location.assign('/auth/callback');
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-plum"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to portal
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src="/brand/cbt-logo.png" alt="CBT Master Panel logo" className="h-16 w-16 object-contain" />
            <h1 className="mt-4 text-2xl font-black tracking-tight text-plum">Sign in</h1>
            <p className="mt-1 text-sm text-slate-500">
              Applicants use an email code. Staff may use a password.
            </p>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => switchMode('code')}
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-bold transition-colors',
                mode === 'code' ? 'bg-white text-plum shadow-sm' : 'text-slate-500',
              )}
            >
              Email code
            </button>
            <button
              type="button"
              onClick={() => switchMode('password')}
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-bold transition-colors',
                mode === 'password' ? 'bg-white text-plum shadow-sm' : 'text-slate-500',
              )}
            >
              Staff password
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            {session?.user?.email && mode !== 'reset' && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-900">
                <span>
                  Currently signed in as <strong>{session.user.email}</strong>. Signing in below switches account.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void clearExistingSession();
                  }}
                  className="shrink-0 font-bold text-plum hover:underline"
                >
                  Sign out
                </button>
              </div>
            )}

            {error && (
              <div className="mb-4">
                <Alert tone="error">{error}</Alert>
              </div>
            )}

            {notice && (
              <div className="mb-4">
                <Alert tone="success">{notice}</Alert>
              </div>
            )}

            {mode === 'code' && step === 'email' && (
              <form onSubmit={sendLink} className="space-y-4">
                <Field label="Email address" htmlFor="email">
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      className="pl-9"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </div>
                </Field>

                <Button type="submit" className="w-full" loading={busy}>
                  Send sign-in link
                </Button>

                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                >
                  Forgot password?
                </button>

                <p className="text-center text-xs leading-relaxed text-slate-400">
                  Opening an account is free. The registration PIN is purchased separately
                  when you start an application.
                </p>
              </form>
            )}

            {mode === 'code' && step === 'code' && (
              <form onSubmit={verifyCode} className="space-y-4">
                <Field
                  label="6-digit code"
                  htmlFor="code"
                  hint="Check your inbox (and spam). The same email also contains a sign-in link."
                >
                  <Input
                    id="code"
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

                <Button
                  type="submit"
                  className="w-full"
                  loading={busy}
                  disabled={code.length < 6}
                >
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
            )}

            {mode === 'password' && (
              <form onSubmit={signInWithPassword} className="space-y-4">
                <Field label="Username or email" htmlFor="identifier">
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="identifier"
                      required
                      autoComplete="username"
                      placeholder="cbt"
                      className="pl-9"
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                    />
                  </div>
                </Field>

                <Field label="Password" htmlFor="password">
                  <PasswordInput
                    id="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>

                <Button type="submit" className="w-full" loading={busy}>
                  Sign in
                </Button>

                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                >
                  Forgot password?
                </button>

                <p className="text-center text-xs leading-relaxed text-slate-400">
                  Staff accounts are created by the school administrator.
                </p>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={sendReset} className="space-y-4">
                <Field
                  label="Email address"
                  htmlFor="reset-email"
                  hint="We will email a confirmation link to set a new password. Available for applicants, school admins and superadmins."
                >
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </Field>

                <Button type="submit" className="w-full" loading={busy}>
                  Send reset link
                </Button>

                <button
                  type="button"
                  onClick={() => switchMode('password')}
                  className="w-full text-center text-xs font-semibold text-slate-500 hover:text-plum"
                >
                  Back to sign in
                </button>
              </form>
            )}
          </div>

          <p className="mt-6 text-center text-[11px] leading-relaxed text-slate-400">
            By signing in you agree to the school&apos;s admission terms and data policy.
          </p>
        </div>
      </main>
    </div>
  );
}
