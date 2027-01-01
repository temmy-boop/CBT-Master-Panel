import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; payload?: unknown }>,
  sittings: [
    {
      id: 'sit-1',
      name: 'Paper 1',
      centre: 'Main Hall',
      starts_at: '2027-01-10T09:00:00Z',
      ends_at: null,
    },
  ] as Array<{ id: string; name: string; centre: string | null; starts_at: string | null; ends_at: string | null }>,
  candidates: [
    {
      id: 'cand-1',
      application_no: 'APP-001',
      exam_no: 'EX-01',
      surname: 'Doe',
      first_name: 'Jane',
    },
  ] as Array<{ id: string; application_no: string; exam_no: string | null; surname: string; first_name: string }>,
}));

vi.mock('@/hooks/usePortal', () => ({
  useCurrentSession: () => ({
    session: { data: { id: 'sess-1', name: '2026/2027' } },
  }),
}));

vi.mock('@/lib/supabase', () => {
  function from(table: string) {
    const q: {
      select: (cols?: string) => typeof q;
      eq: () => typeof q;
      order: () => typeof q;
      limit: () => typeof q;
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
    } = {
      select() {
        return q;
      },
      eq() {
        return q;
      },
      order() {
        return q;
      },
      limit() {
        return q;
      },
      then(resolve, reject) {
        try {
          let data: unknown = [];
          if (table === 'exam_sittings') data = state.sittings;
          else if (table === 'applications') data = state.candidates;
          else if (table === 'exam_attendance') data = [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).then(resolve, reject);
        }
      },
    };
    return q;
  }
  return {
    supabase: {
      from,
      rpc: async (fn: string, payload?: unknown) => {
        state.rpcCalls.push({ fn, payload });
        return { data: null, error: null };
      },
    },
  };
});

import Sittings from '@/pages/admin/Sittings';

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.rpcCalls = [];
});

describe('Phase 13 sittings card grid', () => {
  it('renders sittings as collapsible cards and opens attendance', async () => {
    const { container } = renderPage(<Sittings />);
    const toggle = await screen.findByRole('button', { name: /Sittings \(1\)/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('table')).toBeNull();

    fireEvent.click(toggle);
    const grid = screen.getByTestId('sittings-card-grid');
    expect(within(grid).getByText('Paper 1')).toBeInTheDocument();
    expect(within(grid).getByText('Main Hall')).toBeInTheDocument();

    fireEvent.click(within(grid).getByRole('button', { name: /Attendance/i }));
    expect(await screen.findByRole('button', { name: /Save attendance/i })).toBeInTheDocument();
  });
});
