import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { homeFor } from '@/auth/role';
import { FullPageLoader, Alert } from '@/components/ui';
import type { UserRole } from '@/types/database';

async function waitForSession(attempts = 10): Promise<boolean> {
  for (let i = 0; i < attempts; i += 1) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

export default function AuthCallback() {
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const ready = await waitForSession();
      if (cancelled) return;

      if (!ready) {
        setFailed(true);
        return;
      }

      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        setFailed(true);
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', auth.user.id)
        .maybeSingle();

      if (cancelled) return;

      const role = ((profile?.role as UserRole | undefined) ?? 'APPLICANT');

      let next: string | null = null;
      try {
        next = sessionStorage.getItem('cbt-master:next');
        sessionStorage.removeItem('cbt-master:next');
      } catch {
        next = null;
      }

      if (next && next.startsWith('/')) {
        navigate(next, { replace: true });
        return;
      }

      navigate(homeFor(role), { replace: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (failed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md space-y-4">
          <Alert tone="error" title="That link has expired">
            Sign-in links are single-use and short-lived. Request a new one and try again.
          </Alert>
          <Link
            to="/login"
            className="block w-full rounded-lg bg-plum px-4 py-3 text-center text-sm font-bold text-white"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return <FullPageLoader label="Signing you in…" />;
}
