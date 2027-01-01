import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

type JobRow = {
  id: string;
  school_id: string;
  title: string;
  department: string | null;
  employment_type: string;
  description: string | null;
  requirements: string | null;
  invitation_message: string | null;
  closes_at: string | null;
  status: string;
  created_at: string;
};
type ApplicantRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: string;
  cv_path: string | null;
  interview_at: string | null;
  interview_location: string | null;
  interview_notes: string | null;
  created_at: string;
  exam_attempts: Array<{ score: number | null; total: number | null; status: string; submitted_at: string | null }>;
};

const state = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; payload?: unknown }>,
  jobs: [
    {
      id: 'job-1',
      school_id: 'school-1',
      title: 'Math Teacher',
      department: 'Academics',
      employment_type: 'Teaching',
      description: null,
      requirements: null,
      invitation_message: null,
      closes_at: '2027-02-01',
      status: 'Open',
      created_at: '2027-01-01T00:00:00Z',
    },
  ] as JobRow[],
  applicants: [
    {
      id: 'app-1',
      full_name: 'Jane Applicant',
      email: 'jane@example.test',
      phone: '0800',
      status: 'INVITED',
      cv_path: null,
      interview_at: null,
      interview_location: null,
      interview_notes: null,
      created_at: '2027-01-02T00:00:00Z',
      exam_attempts: [{ score: 8, total: 10, status: 'SUBMITTED', submitted_at: '2027-01-03T00:00:00Z' }],
    },
  ] as ApplicantRow[],
}));

vi.mock('@/lib/supabase', () => {
  function from(table: string) {
    const q: {
      select: () => typeof q;
      eq: () => typeof q;
      order: () => typeof q;
      then: (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) => Promise<unknown>;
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
      then(resolve, reject) {
        try {
          let data: unknown = [];
          if (table === 'job_openings') data = state.jobs;
          if (table === 'job_applications') data = state.applicants;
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
      functions: { invoke: async () => ({ data: null, error: null }) },
      storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
    },
  };
});

import Recruitment from '@/pages/admin/Recruitment';

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <Recruitment />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.rpcCalls = [];
});

describe('Phase 13 recruitment card grid', () => {
  it('renders vacancies and candidates as card grids and keeps key actions', async () => {
    const { container } = renderPage();
    const toggle = await screen.findByRole('button', { name: /Vacancies \(1\)/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('table')).toBeNull();

    fireEvent.click(toggle);
    const grid = screen.getByTestId('recruitment-jobs-card-grid');
    expect(within(grid).getByText('Math Teacher')).toBeInTheDocument();
    expect(within(grid).getByText('Academics')).toBeInTheDocument();
    expect(within(grid).getByText('Teaching')).toBeInTheDocument();

    fireEvent.click(within(grid).getByRole('button', { name: 'Math Teacher' }));
    expect(await screen.findByRole('combobox', { name: 'Vacancy' })).toHaveValue('job-1');

    fireEvent.click(within(grid).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: /Save vacancy/i })).toBeInTheDocument();

    const candGrid = await screen.findByTestId('recruitment-candidates-card-grid');
    expect(within(candGrid).getByText('Jane Applicant')).toBeInTheDocument();
    expect(within(candGrid).getByText('jane@example.test')).toBeInTheDocument();
    expect(within(candGrid).getByText(/8 \/ 10/)).toBeInTheDocument();

    fireEvent.click(within(candGrid).getByRole('button', { name: /Schedule/i }));
    expect(await screen.findByLabelText('Date and time')).toBeInTheDocument();
  });
});
