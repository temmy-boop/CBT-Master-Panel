import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GraduationCap, KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Button, Card, Field, FullPageLoader, PasswordInput } from '@/components/ui';

type State = 'checking' | 'ready' | 'expired' | 'saved';

async function waitForRecoverySession(attempts = 12): Promise<boolean> {
  for (let i = 0; i < attempts; i += 1) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

export default function ResetPassword() {
  const navigate = useNavigate();
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const ready = await waitForRecoverySession();
      if (!cancelled) setState(ready ? 'ready' : 'expired');
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }

    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    // Clear the recovery session so the next screen genuinely verifies the new
    // password instead of silently staying signed in with the reset token.
    await supabase.auth.signOut();
    setState('saved');
    setTimeout(
      () =>
        navigate('/login', {
          replace: true,
          state: { notice: 'Password updated. Sign in with your email and new password.' },
        }),
      1200,
    );
  }

  if (state === 'checking') return <FullPageLoader label="Checking your reset link…" />;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-4">
          <Link to="/login" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-plum">
            <KeyRound className="h-4 w-4" /> Back to sign in
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex flex-col items-center text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-plum text-white">
              <GraduationCap className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-2xl font-black tracking-tight text-plum">Set a new password</h1>
          </div>

          <Card>
            {state === 'expired' && (
              <div className="space-y-4">
                <Alert tone="error" title="That link has expired">
                  Reset links are single-use and short-lived. Request a fresh one and try again.
                </Alert>
                <Link
                  to="/login"
                  className="block w-full rounded-lg bg-plum px-4 py-3 text-center text-sm font-bold text-white"
                >
                  Request a new link
                </Link>
              </div>
            )}

            {state === 'saved' && (
              <Alert tone="success" title="Password updated">
                Taking you to sign in so you can confirm your new password…
              </Alert>
            )}

            {state === 'ready' && (
              <form onSubmit={submit} className="space-y-4">
                {error && <Alert tone="error">{error}</Alert>}

                <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
                  <PasswordInput
                    id="new-password"
                    required
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>

                <Field label="Confirm password" htmlFor="confirm-password">
                  <PasswordInput
                    id="confirm-password"
                    required
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </Field>

                <Button type="submit" className="w-full" loading={busy}>
                  Save password
                </Button>
              </form>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
