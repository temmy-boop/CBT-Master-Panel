import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { UserRole } from '@/types/database';

const state = vi.hoisted(() => ({
  role: 'SUPER_ADMIN' as UserRole,
  examRows: [] as Record<string, unknown>[],
  catalogueRows: [] as Record<string, unknown>[],
  attemptRows: [] as Record<string, unknown>[],
  profileRows: [] as Record<string, unknown>[],
  auditRows: [] as Record<string, unknown>[],
  planRows: [] as Record<string, unknown>[],
  adminCounts: {} as Record<string, number>,
  selectCalls: [] as { table: string; columns: string }[],
}));

vi.mock('@/auth/context', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-super-1', email: 'owner@example.test' } },
    loading: false,
  }),
}));

vi.mock('@/auth/useProfile', () => ({
  useProfile: () => ({
    isLoading: false,
    data: { id: 'user-1', full_name: 'Test User', role: state.role, is_active: true },
  }),
}));

vi.mock('@/lib/supabase', () => {
  function makeChain(getResult: () => { data: unknown; error: null; count?: number }) {
    const obj: Record<string, unknown> = {
      then: (
        resolve: (v: unknown) => unknown,
        reject?: (e: unknown) => unknown,
      ) => Promise.resolve(getResult()).then(resolve, reject),
    };
    for (const method of ['select', 'order', 'limit', 'eq', 'neq', 'in', 'is', 'not', 'gte', 'lte']) {
      obj[method] = () => obj;
    }
    return obj;
  }

  return {
    supabase: {
      from: (table: string) => ({
        select: (columns: string) => {
          state.selectCalls.push({ table, columns });
          return makeChain(() => {
            if (table === 'exams') return { data: state.examRows, error: null, count: state.examRows.length };
            if (table === 'exam_attempts')
              return { data: state.attemptRows, error: null, count: state.attemptRows.length };
            if (table === 'profiles') return { data: state.profileRows, error: null };
            if (table === 'audit_logs') return { data: state.auditRows, error: null };
            if (table === 'subscription_plans') return { data: state.planRows, error: null };
            return { data: null, error: null, count: state.adminCounts[table] ?? 0 };
          });
        },
      }),
      rpc: async (fn: string) => {
        if (fn === 'practice_tests') return { data: state.catalogueRows, error: null };
        if (fn === 'super_summary') {
          return {
            data: { applications: 12, admitted: 3, students: 4, pins_sold: 9, revenue: 45000 },
            error: null,
          };
        }
        if (fn === 'super_schools_overview') {
          return {
            data: { schools: 2, active: 2, expired: 0, revenue: 120000, applications: 12 },
            error: null,
          };
        }
        return { data: null, error: null };
      },
    },
  };
});

import SuperAdmin from '@/pages/super/SuperAdmin';
import Admin from '@/pages/Admin';
import Audit from '@/pages/Audit';

const PURPOSES = ['WAEC', 'NECO', 'JAMB', 'BECE', 'NABTEB', 'GCE', 'COMMON_ENTRANCE', 'POST_UTME', 'JOB'];

function seedLiveLikePapers() {
  state.examRows = [];
  state.catalogueRows = [];
  let n = 0;
  for (const purpose of PURPOSES) {
    for (let copy = 1; copy <= 2; copy += 1) {
      n += 1;
      const id = `paper-${n}`;
      const questions = Array.from({ length: 12 }, (_, i) => ({
        id: `q-${n}-${i}`,
        text: `${purpose} sample question ${i + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctOption: i % 4,
      }));
      state.examRows.push({
        id,
        title: `${purpose} Paper ${copy}`,
        subject: `${purpose} General`,
        purpose,
        year: 2025,
        job_opening_id: null,
        class_level: null,
        duration: 30,
        total_marks: 100,
        pass_mark: 50,
        questions,
        status: 'Published',
        session_id: null,
      });
      state.catalogueRows.push({
        id,
        title: `${purpose} Paper ${copy}`,
        subject: `${purpose} General`,
        category: purpose,
        year: 2025,
        class_level: null,
        duration: 30,
        questions: 12,
      });
    }
  }
}

function renderWithRouter(ui: React.ReactElement, route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  state.role = 'SUPER_ADMIN';
  state.attemptRows = [];
  state.profileRows = [
    { id: 'u1', role: 'APPLICANT', is_active: true },
    { id: 'u2', role: 'SUPER_ADMIN', is_active: true },
  ];
  state.auditRows = [];
  state.planRows = [
    { id: 'basic', is_active: true },
    { id: 'pro', is_active: true },
  ];
  state.adminCounts = { applications: 12, pin_orders: 9, students: 4 };
  state.selectCalls = [];
  seedLiveLikePapers();
});

describe('SuperAdmin Control Centre (/super)', () => {
  it('shows real 18-paper / 216-question totals, 216 missing provenance, safe audit select, and honest restricted cards', async () => {
    state.auditRows = [
      {
        id: 1,
        actor_role: 'ADMIN',
        action: 'UPDATE',
        entity: 'sessions',
        entity_id: 'sess-1',
        created_at: '2026-12-20T10:00:00Z',
        // Even if a server accidentally returned raw payloads, UI must never render them.
        before_data: { form_prefix: 'LAR' },
        after_data: { form_prefix: 'LAR' },
      },
    ];

    renderWithRouter(<SuperAdmin />, '/super');

    expect(await screen.findByRole('heading', { name: 'Control Centre' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('qbank-kpis').textContent).toContain('Missing provenance');
      expect(screen.getByTestId('qbank-kpis').textContent).not.toContain('…');
    });
    const kpis = screen.getByTestId('qbank-kpis').textContent ?? '';
    expect(kpis).toContain('18'); // published bank papers & directly readable
    expect(kpis).toContain('216'); // catalogue questions & missing provenance
    expect(kpis).toContain('0 classified awaiting review'); // legacy unclassified NOT mislabelled pending review

    // Restricted metrics show explanation & unlock condition, never numeric 0 or ₦0 headline.
    const restricted = screen.getByTestId('restricted-metrics-grid');
    expect(within(restricted).getAllByText('Not exposed by DB')).toHaveLength(4);
    for (const card of Array.from(restricted.children)) {
      expect(card.querySelector('.text-2xl, .text-3xl, .text-4xl, .text-xl')).toBeNull();
      expect(card.textContent).toContain('To unlock:');
      expect(within(card as HTMLElement).queryByText('0')).toBeNull();
    }

    // Launcher has no STAFF_ROLES-only destinations for SUPER_ADMIN.
    const launcher = screen.getByTestId('module-launcher-grid');
    const hrefs = Array.from(launcher.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    for (const bad of ['/admin', '/admin/subscription', '/admin/sittings', '/admin/reports', '/admin/exams']) {
      expect(hrefs).not.toContain(bad);
    }
    expect(hrefs).toContain('/admin/question-bank?tab=import');
    expect(hrefs).toContain('/super/schools');
    expect(hrefs).toContain('/admin/audit');
    // Stage 1 readiness is hidden everywhere until Stage 0 GO gates pass.
    expect(hrefs).not.toContain('/admin/migration');
    expect(document.querySelector('a[href="/admin/migration"]')).toBeNull();
    expect(screen.queryByRole('link', { name: /Stage 1 readiness/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Review Stage 1 gates/i })).toBeNull();

    // Admission vs practice revenue labels are explicit.
    expect(screen.getByText('Admission PINs sold')).toBeInTheDocument();
    expect(screen.getByText('Admission PIN revenue')).toBeInTheDocument();
    expect(screen.getByText('School subscription payments (school_subscriptions)')).toBeInTheDocument();

    // Mean score has no scored attempts -> em dash, never 0%.
    await screen.findByText('Mean score across submitted attempts');
    await waitFor(() => {
      const row = screen.getByText('Mean score across submitted attempts').parentElement;
      expect(row?.textContent).toContain('—');
    });

    // Audit query requested ONLY safe columns and raw before_data ('LAR') never rendered.
    await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'UPDATE on sessions');
    const auditSelects = state.selectCalls.filter((c) => c.table === 'audit_logs');
    expect(auditSelects.length).toBeGreaterThan(0);
    for (const call of auditSelects) {
      expect(call.columns).toBe('id, actor_role, action, entity, entity_id, created_at');
    }
    expect(document.body.textContent).not.toContain('LAR');
  });
});

describe('Admin staff dashboard (/admin) role-honest CBT section', () => {
  it('for EXAM_OFFICER explains school RLS boundary, links Question Bank/CBT builder, and keeps /admin/pins link away', async () => {
    state.role = 'EXAM_OFFICER';
    state.examRows = []; // school staff RLS cannot directly SELECT session_id NULL bank papers

    renderWithRouter(<Admin />, '/admin');

    const section = await screen.findByTestId('admin-cbt-overview');
    await waitFor(() => {
      expect(section.textContent).toContain('18'); // published bank papers via practice_tests()
    });
    expect(section.textContent).toContain('metadata-only in direct exam SELECT (school RLS)');
    expect(section.querySelector('a[href="/admin/question-bank"]')).not.toBeNull();
    expect(section.querySelector('a[href="/admin/cbt"]')).not.toBeNull();

    // /admin/pins is ADMIN_ROLES-only, so non-ADMIN staff must not get a link to it.
    expect(screen.queryByRole('link', { name: /Open PINs sold/i })).toBeNull();
    // Stage 1 readiness (/admin/migration) is ADMIN_ROLES-only too.
    expect(screen.queryByRole('link', { name: /Stage 1 readiness/i })).toBeNull();

    expect(screen.getByTestId('restricted-metrics-grid')).toBeInTheDocument();
  });

  it('for FINANCE hides bank builder links and labels attempt scope as own attempts only', async () => {
    state.role = 'FINANCE';
    const { container } = renderWithRouter(<Admin />, '/admin');

    await screen.findByTestId('admin-cbt-overview');
    expect(container.querySelector('a[href="/admin/question-bank"]')).toBeNull();
    expect(container.querySelector('a[href="/admin/cbt"]')).toBeNull();
    expect(container.querySelector('a[href="/admin/pins"]')).toBeNull();
    expect(container.querySelector('a[href="/admin/audit"]')).toBeNull();
    expect(container.querySelector('a[href="/admin/migration"]')).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId('admin-cbt-overview').textContent).toContain(
        'Your own official CBT attempts only',
      );
    });

    // Every link on the page targets a STAFF_ROLES-reachable pathname for FINANCE.
    const allowedForFinance = new Set([
      '/admin/applications',
      '/admin/reports',
      '/admin/question-bank',
      '/admin/cbt',
      '/admin/exams',
      '/admin',
      '/admin/migration',
    ]);
    for (const a of Array.from(container.querySelectorAll('a[href]'))) {
      const pathname = (a.getAttribute('href') ?? '').split('?')[0] ?? '';
      expect(allowedForFinance.has(pathname)).toBe(true);
      expect(pathname).not.toBe('/admin/question-bank');
      expect(pathname).not.toBe('/admin/cbt');
      expect(pathname).not.toBe('/admin/migration');
    }
  });

  it('for ADMIN shows /admin/pins but hides Stage 1 readiness while Stage 0 is NO-GO', async () => {
    state.role = 'ADMIN';
    renderWithRouter(<Admin />, '/admin');

    expect(await screen.findByRole('link', { name: /Open PINs sold/i })).toHaveAttribute('href', '/admin/pins');
    expect(screen.queryByRole('link', { name: /Stage 1 readiness/i })).toBeNull();
    expect(document.querySelector('a[href="/admin/migration"]')).toBeNull();
  });
});

describe('Audit log RLS notice', () => {
  it('explains SUPER_ADMIN-only RLS to ADMIN when the list is empty (never implying zero activity)', async () => {
    state.role = 'ADMIN';
    state.auditRows = [];
    renderWithRouter(<Audit />, '/admin/audit');

    expect(
      await screen.findByText('Row-level security limits audit visibility to SUPER_ADMIN'),
    ).toBeInTheDocument();
    expect(screen.getByText(/permission boundary/)).toBeInTheDocument();

    const auditSelects = state.selectCalls.filter((c) => c.table === 'audit_logs');
    expect(auditSelects.every((c) => c.columns === 'id, actor_role, action, entity, entity_id, created_at')).toBe(true);
  });

  it('does not show the restriction banner to SUPER_ADMIN and renders safe fields', async () => {
    state.role = 'SUPER_ADMIN';
    state.auditRows = [
      {
        id: 9,
        actor_role: 'SUPER_ADMIN',
        action: 'INSERT',
        entity: 'applications',
        entity_id: 'app-9',
        created_at: '2026-12-30T09:00:00Z',
      },
    ];
    renderWithRouter(<Audit />, '/admin/audit');

    expect(await screen.findByText('INSERT')).toBeInTheDocument();
    expect(screen.queryByText('Row-level security limits audit visibility to SUPER_ADMIN')).toBeNull();
  });
});
