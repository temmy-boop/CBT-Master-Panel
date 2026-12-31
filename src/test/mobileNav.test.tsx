import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { UserRole } from '@/types/database';

const state = vi.hoisted(() => ({
  role: 'APPLICANT' as UserRole | null,
  jobApps: [] as unknown[],
}));

vi.mock('@/auth/context', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1', email: 'learner@example.test' } }, loading: false }),
}));

vi.mock('@/auth/useProfile', () => ({
  useProfile: () => ({
    isLoading: state.role === null,
    data: state.role
      ? { id: 'user-1', full_name: 'Test Learner', role: state.role, is_active: true }
      : null,
  }),
}));

vi.mock('@/hooks/usePortal', () => ({
  useSettings: () => ({ data: { school_name: 'CBT Master Panel' } }),
  useCurrentSession: () => ({ portal: { data: null }, session: { data: null } }),
  useSchoolContext: () => ({ data: null }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (fn: string) => {
      if (fn === 'my_job_applications') return { data: state.jobApps, error: null };
      if (fn === 'practice_tests') return { data: [], error: null };
      return { data: null, error: null };
    },
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () => Promise.resolve({ data: [], error: null }),
        }),
      }),
    }),
    auth: { signOut: vi.fn(async () => ({ error: null })) },
  },
}));

import { AppShell } from '@/components/layout/AppShell';
import { SuperShell } from '@/components/layout/SuperShell';
import Landing from '@/pages/Landing';
import Plans from '@/pages/Plans';
import Resources from '@/pages/Resources';
import ExamCatalogPage from '@/pages/ExamCatalogPage';

function renderShell(ui: React.ReactElement, path = '/dashboard') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route element={ui}>
            <Route path="*" element={<p>Page body</p>} />
          </Route>
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function renderPublic(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.role = 'APPLICANT';
  state.jobApps = [];
  window.localStorage.clear();
});

describe('Mobile navigation', () => {
  it('gives candidates a touch-friendly bottom nav with More opening the full drawer', async () => {
    renderShell(<AppShell />, '/exam?demo=1');
    const nav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(nav.getAttribute('data-testid')).toBe('mobile-bottom-nav');
    expect(nav.className).toContain('lg:hidden');
    expect(nav.className).toContain('bottom-0');

    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard',
      '/learning',
      '/exam?demo=1',
      '/read-cbt-test',
    ]);
    expect(within(nav).getByRole('link', { name: /Practice CBT/i }).getAttribute('aria-current')).toBe('page');

    fireEvent.click(within(nav).getByRole('button', { name: 'More navigation' }));
    const drawer = screen.getAllByRole('navigation')[0]!;
    expect(within(drawer).getByRole('link', { name: 'Learning centre' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Close menu' }).length).toBeGreaterThan(0);
  });

  it('does not flash candidate tabs before the profile role resolves', () => {
    state.role = null;
    renderShell(<AppShell />, '/admin');
    expect(screen.queryByTestId('mobile-bottom-nav')).toBeNull();
  });

  it('adapts AppShell bottom tabs to staff and super-admin roles', async () => {
    state.role = 'EXAM_OFFICER';
    const { unmount } = renderShell(<AppShell />, '/admin');
    let nav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/admin',
      '/admin/applications',
      '/admin/exams',
      '/admin/question-bank',
    ]);
    unmount();

    state.role = 'FINANCE';
    const staff = renderShell(<AppShell />, '/admin');
    nav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/admin',
      '/admin/applications',
      '/admin/exams',
      '/admin/reports',
    ]);
    staff.unmount();

    state.role = 'SUPER_ADMIN';
    renderShell(<AppShell />, '/super');
    nav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/super',
      '/admin/question-bank',
      '/admin/cbt',
      '/admin/audit',
    ]);
  });

  it('gives SuperShell its own mobile bottom nav and responsive header', async () => {
    state.role = 'SUPER_ADMIN';
    renderShell(<SuperShell />, '/super');
    const nav = await screen.findByRole('navigation', { name: 'Mobile navigation' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/super',
      '/super/schools',
      '/admin/question-bank',
      '/admin/cbt',
    ]);
    expect(within(nav).getByRole('link', { name: 'Control Centre' })).toBeInTheDocument();
  });

  it('adds a mobile menu to the public landing header and closes it when a link is chosen', () => {
    renderPublic(<Landing />);
    const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(screen.queryByTestId('mobile-site-nav')).toBeNull();
    fireEvent.click(toggle);
    const menu = screen.getByTestId('mobile-site-nav');
    expect(within(menu).getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams');
    expect(within(menu).getByRole('link', { name: 'Staff sign in' })).toHaveAttribute('href', '/login');
    expect(within(menu).getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '#how-it-works');
    fireEvent.click(within(menu).getByRole('link', { name: 'Exams' }));
    expect(screen.queryByTestId('mobile-site-nav')).toBeNull();
  });

  it('lets public pages use the full laptop width instead of a 1152px cap', () => {
    const { container, unmount } = renderPublic(<Landing />);
    expect(container.innerHTML).not.toContain('max-w-6xl');
    expect(container.innerHTML).toContain('xl:px-14');
    unmount();

    for (const page of [<Plans />, <Resources />, <ExamCatalogPage />]) {
      const view = renderPublic(page);
      expect(view.container.innerHTML).not.toContain('max-w-6xl');
      expect(view.container.innerHTML).toContain('xl:px-14');
      view.unmount();
    }
  });
});
