import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type AppRow = { id: string; application_no: string; exam_no: string | null; surname: string; first_name: string; email: string; proposed_class: string; status: string; outcome: string; submitted_at: string };
type CentreRow = { id: string; name: string; address: string | null; capacity: number | null; is_active: boolean };
type SubjectRow = { id: string; name: string; max_score: number; sort_order: number };
type CandidateRow = { id: string; application_no: string; exam_no: string | null; surname: string; first_name: string; total_score: number | null; outcome: string; result_published: boolean };
type ScoreRow = { application_id: string; subject_id: string; score: number };

const state = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; payload?: unknown }>,
  applications: [
    {
      id: 'app-1',
      application_no: 'APP-001',
      exam_no: 'EX-01',
      surname: 'Doe',
      first_name: 'Jane',
      email: 'jane@example.test',
      proposed_class: 'JSS1',
      status: 'SUBMITTED',
      outcome: 'PENDING',
      submitted_at: '2027-01-01T08:00:00Z',
    },
  ] as AppRow[],
  centres: [
    { id: 'c1', name: 'Iwo Road', address: 'Ibadan', capacity: 120, is_active: true },
  ] as CentreRow[],
  subjects: [{ id: 'sub-1', name: 'Maths', max_score: 100, sort_order: 1 }] as SubjectRow[],
  candidates: [
    {
      id: 'cand-1',
      application_no: 'APP-001',
      exam_no: 'EX-01',
      surname: 'Doe',
      first_name: 'Jane',
      total_score: 75,
      outcome: 'PENDING',
      result_published: false,
    },
  ] as CandidateRow[],
  scores: [{ application_id: 'cand-1', subject_id: 'sub-1', score: 75 }] as ScoreRow[],
}));

vi.mock('@/hooks/usePortal', () => ({
  useCurrentSession: () => ({
    portal: { data: { current_session_id: 'sess-1' } },
    session: { data: { id: 'sess-1', name: '2026/2027' } },
  }),
}));

vi.mock('@/lib/supabase', () => {
  function from(table: string) {
    const q: {
      _cols: string;
      select: (cols: string) => typeof q;
      eq: () => typeof q;
      not: () => typeof q;
      order: () => typeof q;
      limit: () => typeof q;
      maybeSingle: () => Promise<{ data: unknown; error: null }>;
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
    } = {
      _cols: '',
      select(cols: string) {
        q._cols = cols;
        return q;
      },
      eq: () => q,
      not: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => {
        if (table === 'portal_state') return { data: { current_session_id: 'sess-1' }, error: null };
        if (table === 'cutoffs') return { data: { total_min: 50, subject_min: { Maths: 20 } }, error: null };
        return { data: null, error: null };
      },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        try {
          let data: unknown = [];
          if (table === 'applications') {
            data = q._cols.includes('proposed_class') ? state.applications : state.candidates;
          } else if (table === 'exam_subjects') data = state.subjects;
          else if (table === 'exam_scores') data = state.scores;
          else if (table === 'exam_centres') data = state.centres;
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

import Applications from '@/pages/admin/Applications';
import ExamCentres from '@/pages/admin/ExamCentres';
import Exams from '@/pages/admin/Exams';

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

describe('Phase 13 admin list card grids', () => {
  it('applications list is collapsed by default and expands into a card grid with status action preserved', async () => {
    const { container } = renderPage(<Applications />);
    const toggle = await screen.findByRole('button', { name: /Application list \(1\)/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-testid="applications-card-grid"]')).toBeNull();
    expect(container.querySelector('table')).toBeNull();

    fireEvent.click(toggle);
    const grid = screen.getByTestId('applications-card-grid');
    expect(within(grid).getByText('Doe Jane')).toBeInTheDocument();
    expect(within(grid).getByText('APP-001')).toBeInTheDocument();
    expect(within(grid).getByText('jane@example.test')).toBeInTheDocument();
    const statusSelect = within(grid).getByDisplayValue('SUBMITTED');
    fireEvent.change(statusSelect, { target: { value: 'APPROVED' } });
    await waitFor(() =>
      expect(state.rpcCalls).toContainEqual({
        fn: 'admin_set_application_status',
        payload: { p_id: 'app-1', p_status: 'APPROVED' },
      }),
    );
    expect(within(grid).getByRole('link', { name: 'View' })).toHaveAttribute('href', '/admin/applications/app-1');
  });

  it('exam centres render as collapsible cards and keep hide action', async () => {
    const { container } = renderPage(<ExamCentres />);
    const toggle = await screen.findByRole('button', { name: /Exam centres \(1\)/i });
    fireEvent.click(toggle);
    const grid = screen.getByTestId('centres-card-grid');
    expect(container.querySelector('table')).toBeNull();
    expect(within(grid).getByText('Iwo Road')).toBeInTheDocument();
    fireEvent.click(within(grid).getByRole('button', { name: 'Hide' }));
    await waitFor(() =>
      expect(state.rpcCalls).toContainEqual({
        fn: 'admin_save_exam_centre',
        payload: { p: { id: 'c1', is_active: false } },
      }),
    );
  });

  it('exam score entry renders as collapsible candidate cards with save and publish preserved', async () => {
    const { container } = renderPage(<Exams />);
    const toggle = await screen.findByRole('button', { name: /Score entry \(1\)/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const grid = screen.getByTestId('exams-score-card-grid');
    expect(container.querySelector('table')).toBeNull();
    expect(within(grid).getByText('Doe Jane')).toBeInTheDocument();
    expect(within(grid).getByText('75')).toBeInTheDocument();

    const scoreInput = within(grid).getByRole('spinbutton');
    fireEvent.change(scoreInput, { target: { value: '80' } });
    fireEvent.click(within(grid).getByRole('button', { name: /Save/i }));
    await waitFor(() =>
      expect(state.rpcCalls).toContainEqual({
        fn: 'admin_save_scores',
        payload: { p_application: 'cand-1', p_scores: [{ subject_id: 'sub-1', score: 80 }] },
      }),
    );

    fireEvent.click(within(grid).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(state.rpcCalls).toContainEqual({
        fn: 'admin_publish_application',
        payload: { p_application: 'cand-1', p_publish: true },
      }),
    );
  });
});
