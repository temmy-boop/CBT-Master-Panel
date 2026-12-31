import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { UserRole } from '@/types/database';

const authState = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  userId: 'user-admin-1',
  examsRows: [] as Record<string, unknown>[],
  catalogueRows: [] as Record<string, unknown>[],
}));

vi.mock('@/auth/context', () => ({
  useAuth: () => ({
    session: { user: { id: authState.userId, email: 'admin@example.test' } },
    loading: false,
  }),
}));

vi.mock('@/auth/useProfile', () => ({
  useProfile: () => ({
    isLoading: false,
    data: { id: authState.userId, full_name: 'Test Admin', role: authState.role, is_active: true },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        order: () => ({
          limit: async () =>
            table === 'exams' ? { data: authState.examsRows, error: null } : { data: [], error: null },
        }),
      }),
    }),
    rpc: async (fn: string) => {
      if (fn === 'practice_tests') return { data: authState.catalogueRows, error: null };
      return { data: null, error: null };
    },
  },
}));

import QuestionBankAdmin from '@/pages/admin/QuestionBankAdmin';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="router-search">{loc.search}</div>;
}

function renderPage(initialEntry = '/admin/question-bank') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <Routes>
          <Route path="/admin/question-bank" element={<QuestionBankAdmin />} />
          <Route path="/forbidden" element={<div>Forbidden screen</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  authState.role = 'ADMIN';
  authState.userId = 'user-admin-1';
  authState.examsRows = [
    {
      id: 'srv-1',
      title: 'Server readable JAMB paper',
      subject: 'Economics',
      purpose: 'JAMB',
      year: 2025,
      job_opening_id: null,
      class_level: 'SS 3',
      duration: 30,
      total_marks: 100,
      pass_mark: 50,
      questions: [
        { id: 'q1', text: 'What is demand?', options: ['Want', 'Scarcity'], correctOption: 0, sourceType: 'original_platform', verificationStatus: 'verified', reviewer: 'Mrs A', licenseStatus: 'not_required_original' },
      ],
      status: 'Draft',
      session_id: null,
    },
  ];
  authState.catalogueRows = [
    { id: 'cat-only-1', title: 'RLS hidden catalogue paper', subject: 'Mathematics', category: 'WAEC', year: 2024, class_level: null, duration: 45, questions: 40 },
  ];
});

describe('QuestionBankAdmin container', () => {
  it('redirects roles outside EXAM_MANAGER_ROLES to forbidden', async () => {
    authState.role = 'REGISTRAR';
    renderPage();
    expect(await screen.findByText('Forbidden screen')).toBeInTheDocument();
  });

  it('opens Import wizard directly for ?tab=import deep links and syncs tab clicks to the URL', async () => {
    renderPage('/admin/question-bank?tab=import');

    expect(await screen.findByText('1. Choose a question file')).toBeInTheDocument();
    expect(screen.queryByText(/^Question papers \(/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Import wizard' }).className).toContain('bg-plum');
    expect(screen.getByTestId('router-search').textContent).toBe('?tab=import');

    // Clicking Papers clears the tab query param.
    fireEvent.click(screen.getByRole('button', { name: 'Papers' }));
    expect(await screen.findByText(/^Question papers \(/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('router-search').textContent).not.toContain('tab=');
    });

    // Clicking activity tab sets ?tab=activity and renders device-local label.
    fireEvent.click(screen.getByRole('button', { name: /Recent activity \(this browser\)/ }));
    expect(await screen.findByText(/Recent activity in this browser \(/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('router-search').textContent).toBe('?tab=activity');
    });
  });

  it('merges server-readable, device-cached and catalogue-locked papers with honest editability', async () => {
    // Seed a device-only paper in localStorage for this user.
    window.localStorage.setItem(
      'cbt_qbank_paper_cache_v1_user-admin-1',
      JSON.stringify([
        {
          savedAt: new Date().toISOString(),
          paper: {
            id: 'dev-1',
            title: 'Device only NECO paper',
            subject: 'Biology',
            purpose: 'NECO',
            year: null,
            job_opening_id: null,
            class_level: '',
            duration: 30,
            total_marks: 100,
            pass_mark: 50,
            questions: [{ id: 'dq1', text: 'Cell organelle?', options: ['Nucleus', 'Rock'], correctOption: 0 }],
            status: 'Draft',
            session_id: null,
          },
        },
      ]),
    );

    renderPage();

    expect(await screen.findByText('Server readable JAMB paper')).toBeInTheDocument();
    expect(await screen.findByText('Device only NECO paper')).toBeInTheDocument();
    expect(await screen.findByText('RLS hidden catalogue paper')).toBeInTheDocument();

    expect(screen.getAllByText('Live server copy').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Saved on this device').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Catalogue-only · RLS locked').length).toBeGreaterThan(0);

    // Two editable bank papers have Open editor; catalogue-locked one does not.
    const openButtons = screen.getAllByRole('button', { name: /Open editor/i });
    expect(openButtons).toHaveLength(2);
    const viewButtons = screen.getAllByRole('button', { name: /View details/i });
    expect(viewButtons).toHaveLength(1);

    const grid = screen.getByTestId('paper-card-grid');
    expect(grid.querySelectorAll('article')).toHaveLength(3);
  });

  it('opens the 5-step Import Wizard without crashing', async () => {
    renderPage();
    await screen.findByText('Server readable JAMB paper');
    fireEvent.click(screen.getByRole('button', { name: /Import wizard/i }));

    await waitFor(() => {
      expect(screen.getByText('1. Choose a question file')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Excel template/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CSV template/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /JSON template/i })).toBeInTheDocument();
  });
});
