import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/auth/context', () => ({
  useAuth: () => ({ session: { user: { id: 'user-super-1', email: 'owner@example.test' } }, loading: false }),
}));

vi.mock('@/auth/useProfile', () => ({
  useProfile: () => ({
    isLoading: false,
    data: { id: 'user-super-1', full_name: 'Owner', role: 'SUPER_ADMIN', is_active: true },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: [], error: null })),
    from: () => ({
      select: () => ({
        order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
      }),
    }),
    auth: { signOut: vi.fn(async () => ({ error: null })) },
  },
}));

vi.mock('@/hooks/usePortal', () => ({
  useSettings: () => ({ data: { school_name: 'CBT Master Panel' } }),
  useCurrentSession: () => ({ portal: { data: null }, session: { data: null } }),
  useSchoolContext: () => ({ data: null }),
}));

import { STAGE0_APPROVED } from '@/lib/stage0Gate';
import { SuperShell } from '@/components/layout/SuperShell';
import { AppShell } from '@/components/layout/AppShell';
import { buildModuleLauncher } from '@/lib/controlCentreStats';

describe('Stage 0 no-go hides Stage 1 readiness from Super Admin', () => {
  it('keeps the single gate flag off while Stage 0 is blocked', () => {
    expect(STAGE0_APPROVED).toBe(false);
  });

  it('has no Stage 1 readiness link in the SuperShell sidebar', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/super']}>
        <Routes>
          <Route element={<SuperShell />}>
            <Route path="/super" element={<p>Control Centre</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Control Centre', { selector: 'p' })).toBeInTheDocument();
    expect(container.querySelector('a[href="/admin/migration"]')).toBeNull();
    expect(screen.queryByRole('link', { name: /Stage 1 readiness/i })).toBeNull();
    expect(container.querySelector('a[href="/super/schools"]')).not.toBeNull();
  });

  it('omits the Stage 1 readiness tool from the Control Centre launcher', () => {
    const tos = buildModuleLauncher('SUPER_ADMIN').map((m) => m.to);
    expect(tos).not.toContain('/admin/migration');
  });

  it('has no Migration status link in the staff AppShell sidebar', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/admin" element={<p>Staff page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText('Staff page', { selector: 'p' })).toBeInTheDocument();
    expect(container.querySelector('a[href="/admin/migration"]')).toBeNull();
    expect(screen.queryByRole('link', { name: /Migration status/i })).toBeNull();
  });
});
