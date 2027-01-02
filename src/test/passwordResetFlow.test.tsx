import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  session: null as { access_token: string } | null,
  resetPasswordForEmail: vi.fn(async () => ({ error: null })),
  updateUser: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => ({ error: null })),
}));

vi.mock('@/auth/context', () => ({
  useAuth: () => ({ session: null }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: mocks.session } })),
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
    },
  },
}));

import Login from '@/pages/Login';
import ResetPassword from '@/pages/ResetPassword';

function ShowState() {
  const location = useLocation();
  return <p data-testid="route-state">{JSON.stringify(location.state ?? null)}</p>;
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/login" element={<><Login /><ShowState /></>} />
        <Route path="/reset-password" element={<ResetPassword />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Email-confirmed password reset for all roles', () => {
  it('offers Forgot password from the default applicant sign-in mode and sends an email confirmation link', async () => {
    mocks.resetPasswordForEmail.mockClear();
    renderAt('/login');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'schooladmin@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

    await waitFor(() =>
      expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith(
        'schooladmin@example.test',
        expect.objectContaining({ redirectTo: expect.stringMatching(/\/reset-password$/) }),
      ),
    );
    expect(await screen.findByText(/password reset link is on its way/i)).toBeInTheDocument();
  });

  it('after a confirmed reset, clears the recovery session and sends the user to sign in with a notice', async () => {
    mocks.session = { access_token: 'recovery-token' };
    mocks.updateUser.mockClear();
    mocks.signOut.mockClear();
    renderAt('/reset-password');

    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewStrongPass!23' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'NewStrongPass!23' } });
    fireEvent.click(screen.getByRole('button', { name: /Save password/i }));

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'NewStrongPass!23' }));
    expect(mocks.signOut).toHaveBeenCalled();
    expect(await screen.findByText(/Taking you to sign in/i)).toBeInTheDocument();
    await waitFor(
      () =>
        expect(screen.getByTestId('route-state').textContent).toContain('Password updated'),
      { timeout: 3500 },
    );
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Username or email/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Forgot password\?/i })).toBeInTheDocument();
    mocks.session = null;
  });
});
