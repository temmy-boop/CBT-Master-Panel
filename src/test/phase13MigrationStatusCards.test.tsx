import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  rpcErrors: {} as Record<string, Error | null>,
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (fn: string) => {
      const err = state.rpcErrors[fn];
      if (err) return { data: null, error: err };
      if (fn === 'stage1_readiness') {
        return {
          data: {
            stage1_reference_tenancy: false,
            stage1_entitlements: false,
            stage1_immutable_snapshots: false,
            exam_categories: 0,
            exam_years: 0,
            subjects: 0,
            question_banks: 0,
            questions: 0,
            institution_memberships: 0,
            entitlements: 0,
            migration_records: 0,
          },
          error: null,
        };
      }
      if (fn === 'stage1_admin_migration_status') {
        return { data: { reconciliations: [], recent_records: [] }, error: null };
      }
      if (fn === 'stage1_admin_feature_flags') return { data: [], error: null };
      if (fn === 'stage1_admin_entitlement_summary') return { data: [], error: null };
      if (fn === 'stage1_admin_security_status') return { data: {}, error: null };
      return { data: null, error: null };
    },
  },
}));

import MigrationStatus from '@/pages/admin/MigrationStatus';

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <MigrationStatus />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.rpcErrors = {};
});

describe('Phase 13 migration status cards', () => {
  it('shows explicit restricted/not-deployed state without fake table rows when Stage 1 RPCs are missing', async () => {
    state.rpcErrors = {
      stage1_readiness: new Error('Could not find the function public.stage1_readiness'),
      stage1_admin_migration_status: new Error('function stage1_admin_migration_status does not exist'),
    };
    const { container } = renderPage();

    const reconToggle = await screen.findByRole('button', { name: /Reconciliations \(—\)/i });
    expect(reconToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(reconToggle);
    expect(await screen.findByText(/Restricted \/ Not exposed by DB \(Stage 1 status RPC not deployed\)\./i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Entitlement summary/i }));
    expect(await screen.findByText(/Restricted \/ Not exposed by DB \(Stage 1 entitlement RPC not deployed\)\./i)).toBeInTheDocument();

    expect(container.querySelector('table')).toBeNull();
  });
});
