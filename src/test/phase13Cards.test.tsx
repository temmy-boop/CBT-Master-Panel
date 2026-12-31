import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  role: 'ADMIN' as string,
  messageLog: [] as Record<string, unknown>[],
  auditRows: [] as Record<string, unknown>[],
  plans: [] as Record<string, unknown>[],
  myResult: null as Record<string, unknown> | null,
  rpcCalls: [] as { fn: string; payload: unknown }[],
  selectCalls: [] as { table: string; columns: string }[],
}));

vi.mock('@/auth/context', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1', email: 'test@example.test' } }, loading: false }),
}));

vi.mock('@/auth/useProfile', () => ({
  useProfile: () => ({
    isLoading: false,
    data: { id: 'user-1', full_name: 'Test User', role: state.role, is_active: true },
  }),
}));

vi.mock('@/hooks/usePortal', () => ({
  useCurrentSession: () => ({ portal: { data: null }, session: { data: null } }),
}));

vi.mock('@/lib/supabase', () => {
  function chain(getResult: () => { data: unknown; error: null }) {
    const obj: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(getResult()).then(resolve, reject),
    };
    for (const method of ['select', 'order', 'limit', 'eq', 'neq', 'in', 'is', 'gte', 'lte']) obj[method] = () => obj;
    return obj;
  }

  return {
    supabase: {
      from: (table: string) => ({
        select: (columns: string) => {
          state.selectCalls.push({ table, columns });
          return chain(() => {
            if (table === 'message_log') return { data: state.messageLog, error: null };
            if (table === 'audit_logs') return { data: state.auditRows, error: null };
            if (table === 'subscription_plans') return { data: state.plans, error: null };
            if (table === 'applications') return { data: [], error: null };
            return { data: [], error: null };
          });
        },
      }),
      rpc: async (fn: string, payload?: unknown) => {
        state.rpcCalls.push({ fn, payload });
        if (fn === 'my_result') return { data: state.myResult, error: null };
        return { data: null, error: null };
      },
    },
  };
});

import Notifications from '@/pages/admin/Notifications';
import Audit from '@/pages/Audit';
import Plans from '@/pages/super/Plans';
import Dashboard from '@/pages/Dashboard';

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.role = 'ADMIN';
  state.messageLog = [];
  state.auditRows = [];
  state.plans = [];
  state.myResult = null;
  state.rpcCalls = [];
  state.selectCalls = [];
  window.localStorage.clear();
});

function seedNotifications(count: number) {
  state.messageLog = Array.from({ length: count }, (_, i) => ({
    id: `log-${i}`,
    channel: i % 2 === 0 ? 'EMAIL' : 'WHATSAPP',
    recipient: i === 0 ? 'candidate@example.test' : `person${i}@example.test`,
    template: i === 0 ? 'ADMISSION_NOTICE' : 'GENERIC_NOTICE',
    status: i === 0 ? 'FAILED' : 'SENT',
    error: i === 0 ? 'Provider timeout' : null,
    created_at: '2026-12-20T10:00:00.000Z',
  }));
}

describe('Phase 13 collapsible card-grid screens', () => {
  it('notifications start collapsed and expand into a paginated, filterable card grid with no table', async () => {
    seedNotifications(12);
    const { container } = renderPage(<Notifications />);

    const toggle = await screen.findByRole('button', { name: /Notification history \(12\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('table')).toBeNull();
    expect(screen.queryByTestId('notification-card-grid')).toBeNull();

    fireEvent.click(toggle);
    const grid = screen.getByTestId('notification-card-grid');
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');
    expect(within(grid).getAllByRole('article')).toHaveLength(9);
    expect(screen.getByText('Showing 9 of 12')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show 3 more \(9 of 12\)/ }));
    expect(within(grid).getAllByRole('article')).toHaveLength(12);

    fireEvent.change(screen.getByLabelText('Search notifications'), { target: { value: 'candidate@' } });
    expect(within(grid).getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('Provider timeout')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search notifications'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Filter notifications by status'), { target: { value: 'FAILED' } });
    expect(within(grid).getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('Showing 1 of 1')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByTestId('notification-card-grid')).toBeNull();
  });

  it('audit entries render as day-grouped cards using safe columns only, with search and RLS notice', async () => {
    state.role = 'ADMIN';
    state.auditRows = Array.from({ length: 11 }, (_, i) => ({
      id: i + 1,
      actor_role: i === 0 ? 'SUPER_ADMIN' : 'ADMIN',
      action: i === 0 ? 'PROMOTE_USER' : 'SAVE_EXAM',
      entity: i === 0 ? 'profiles' : 'exams',
      entity_id: `abc12345-${i}`,
      created_at: '2026-12-20T12:00:00.000Z',
    }));
    const { container } = renderPage(<Audit />);

    expect(await screen.findByText('Row-level security limits audit visibility to SUPER_ADMIN')).toBeInTheDocument();
    const grid = await screen.findByTestId('audit-card-grid');
    const auditSelects = state.selectCalls.filter((c) => c.table === 'audit_logs');
    expect(auditSelects.length).toBeGreaterThan(0);
    expect(auditSelects.every((c) => c.columns === 'id, actor_role, action, entity, entity_id, created_at')).toBe(true);
    expect(container.querySelector('table')).toBeNull();

    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');
    expect(within(grid).getAllByRole('article')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: /Show 2 more \(9 of 11\)/ }));
    expect(within(grid).getAllByRole('article')).toHaveLength(11);

    fireEvent.change(screen.getByLabelText('Search audit entries'), { target: { value: 'PROMOTE_USER' } });
    expect(within(grid).getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('profiles')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search audit entries'), { target: { value: 'no-such-action' } });
    expect(screen.getByText('No audit entries match this search.')).toBeInTheDocument();
  });

  it('subscription plans render as editable cards and preserve the existing super_save_plan RPC', async () => {
    state.plans = [
      { id: 'p1', name: 'Basic', price: 1000, duration_days: 365, is_active: true },
      { id: 'p2', name: 'Standard', price: 5000, duration_days: 365, is_active: true },
      { id: 'p3', name: 'Premium', price: 12000, duration_days: 365, is_active: false },
    ];
    const { container } = renderPage(<Plans />);

    const grid = await screen.findByTestId('plan-card-grid');
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');
    expect(within(grid).getAllByRole('article')).toHaveLength(3);
    expect(container.querySelector('table')).toBeNull();

    const firstCard = within(grid).getAllByRole('article')[0]!;
    fireEvent.change(within(firstCard).getByLabelText('Plan name'), { target: { value: 'Basic Plus' } });
    fireEvent.click(within(firstCard).getByRole('button', { name: /Save/ }));
    await waitFor(() =>
      expect(state.rpcCalls).toContainEqual({
        fn: 'super_save_plan',
        payload: { p: { id: 'p1', name: 'Basic Plus', price: 1000, duration_days: 365 } },
      }),
    );

    fireEvent.click(within(firstCard).getByRole('button', { name: 'Hide' }));
    await waitFor(() =>
      expect(
        state.rpcCalls.some(
          (c) =>
            c.fn === 'super_save_plan' &&
            ((c.payload as { p?: Record<string, unknown> })?.p?.is_active === false),
        ),
      ).toBe(true),
    );
  });

  it('candidate result subjects render as a card grid with total and cut-off preserved', async () => {
    state.role = 'APPLICANT';
    state.myResult = {
      application_no: 'APP-001',
      exam_no: 'EX-001',
      class: 'SSS 3',
      outcome: 'SUCCESSFUL',
      total: 85,
      cutoff: 50,
      scores: [
        { subject: 'Mathematics', score: 45, max: 50 },
        { subject: 'English', score: 40, max: 50 },
      ],
    };
    const { container } = renderPage(<Dashboard />);

    const grid = await screen.findByTestId('result-subject-cards');
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(within(grid).getAllByText('Mathematics').length).toBe(1);
    expect(within(grid).getAllByText('English').length).toBe(1);
    expect(within(grid).getByText('Total')).toBeInTheDocument();
    expect(within(grid).getByText(/cut-off 50/)).toBeInTheDocument();
    expect(container.querySelector('table')).toBeNull();
  });
});
