import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';
import { AuthContext } from '@/auth/context';

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  existingSession: null as Session | null,
  signOut: vi.fn(async () => {
    mocks.calls.push('signOut');
    mocks.existingSession = null;
    return { error: null };
  }),
  signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
    mocks.calls.push('signInWithPassword');
    if (password === 'Mrabamiseadmin1$') {
      mocks.existingSession = {
        access_token: 'tok',
        refresh_token: 'ref',
        token_type: 'bearer',
        expires_in: 3600,
        user: { id: 'u-super', email, app_metadata: { role: 'SUPER_ADMIN' } },
      } as unknown as Session;
      return { data: { session: mocks.existingSession, user: mocks.existingSession?.user }, error: null };
    }
    return { data: { session: null, user: null }, error: { message: 'Invalid login credentials' } };
  }),
  getSession: vi.fn(async () => ({ data: { session: mocks.existingSession }, error: null })),
  getUser: vi.fn(async () => ({
    data: { user: mocks.existingSession?.user ?? null },
    error: null,
  })),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      getUser: mocks.getUser,
      signOut: mocks.signOut,
      signInWithPassword: mocks.signInWithPassword,
      signInWithOtp: vi.fn(async () => ({ data: {}, error: null })),
      verifyOtp: vi.fn(async () => ({ data: {}, error: null })),
      resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
    rpc: vi.fn(async () => ({ data: null, error: null })),
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: 'SUPER_ADMIN' }, error: null }),
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        }),
      }),
    }),
  },
}));

vi.mock('@/hooks/useMaintenance', () => ({
  useMaintenance: () => ({ data: { on: false, message: '' } }),
}));

vi.mock('@/pages/Exam', () => ({
  default: () => <div>Exam page rendered</div>,
}));

vi.mock('@/pages/AuthCallback', () => ({
  default: function MockCallback() {
    const [params] = useSearchParams();
    return <div>{`Callback screen received code: ${params.get('code') ?? 'none'}`}</div>;
  },
}));

import App from '@/App';

const applicantUser = {
  id: 'u-app',
  email: 'ayorpeters@gmail.com',
  app_metadata: { role: 'APPLICANT' },
} as unknown as User;

const applicantSession = {
  access_token: 'app-tok',
  refresh_token: 'app-ref',
  token_type: 'bearer',
  expires_in: 3600,
  user: applicantUser,
} as unknown as Session;

function renderAt(entry: string, session: Session | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <AuthContext.Provider value={{ session, loading: false }}>
          <App />
        </AuthContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.existingSession = null;
  mocks.signOut.mockClear();
  mocks.signInWithPassword.mockClear();
  sessionStorage.clear();
  try {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign: vi.fn() },
      writable: true,
      configurable: true,
    });
  } catch {
    // jsdom may block redefining location; sign-in assertions still cover behaviour.
  }
});

describe('Login session switching', () => {
  it('keeps /login visible even when an applicant session already exists (no bounce to /exam?demo=1)', async () => {
    mocks.existingSession = applicantSession;
    renderAt('/login', applicantSession);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByText('ayorpeters@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Signing in below switches account/i)).toBeInTheDocument();
    expect(screen.queryByText('Exam page rendered')).not.toBeInTheDocument();
  });

  it('clears the prior session before signing in with a password', async () => {
    mocks.existingSession = applicantSession;
    renderAt('/login?next=/admin/question-bank', applicantSession);

    // Staff password tab preselected for admin next URL.
    const idInput = await screen.findByLabelText(/Username or email/i);
    fireEvent.change(idInput, { target: { value: 'boapetdigitalife@gmail.com' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'Mrabamiseadmin1$' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1));
    expect(mocks.signOut).toHaveBeenCalled();
    expect(mocks.calls.indexOf('signOut')).toBeLessThan(mocks.calls.indexOf('signInWithPassword'));
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'boapetdigitalife@gmail.com',
      password: 'Mrabamiseadmin1$',
    });
    expect(sessionStorage.getItem('cbt-master:next')).toBe('/admin/question-bank');
  });

  it('still forwards genuine magic-link callback URLs from /login to /auth/callback with code intact', async () => {
    mocks.existingSession = applicantSession;
    renderAt('/login?code=magic-code-123', applicantSession);
    expect(await screen.findByText('Callback screen received code: magic-code-123')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});
