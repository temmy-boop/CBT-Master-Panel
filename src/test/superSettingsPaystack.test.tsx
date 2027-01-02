import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(async (fn: string) => {
    if (fn === 'super_paystack_status') {
      return {
        data: {
          public_key: 'pk_live_existing',
          has_secret: true,
          mode: 'test',
          test_public_key: 'pk_test_existing',
          test_has_secret: true,
          updated_at: '2026-12-20T16:03:16Z',
        },
        error: null,
      };
    }
    if (fn === 'public_maintenance_mode') return { data: { on: false, message: '' }, error: null };
    return { data: null, error: null };
  }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));

import Settings from '@/pages/super/Settings';

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Settings />
    </QueryClientProvider>,
  );
}

beforeEach(() => mocks.rpc.mockClear());

describe('Super Admin Paystack settings (test/live)', () => {
  it('shows Test/Live mode and all four key fields with saved-secret hints', async () => {
    renderPage();

    expect(await screen.findByText('Paystack API (owner account)')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Test public key')).toHaveValue('pk_test_existing'));
    expect(screen.getByRole('button', { name: 'Test' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Live' })).toBeInTheDocument();
    expect(screen.getByLabelText('Test public key')).toHaveValue('pk_test_existing');
    expect(screen.getByLabelText('Live public key')).toHaveValue('pk_live_existing');
    expect(screen.getByLabelText('Test secret key')).toHaveAttribute('placeholder', '••••••••  (unchanged)');
    expect(screen.getByLabelText('Live secret key')).toHaveAttribute('placeholder', '••••••••  (unchanged)');
    expect(screen.getByText('Test secret saved')).toBeInTheDocument();
  });

  it('saves both test and live keys with the selected mode via server-checked RPC', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Test public key')).toHaveValue('pk_test_existing'));

    fireEvent.click(screen.getByRole('button', { name: 'Live' }));
    fireEvent.change(screen.getByLabelText('Live public key'), { target: { value: 'pk_live_new' } });
    fireEvent.change(screen.getByLabelText('Live secret key'), { target: { value: 'sk_live_new' } });
    fireEvent.change(screen.getByLabelText('Test public key'), { target: { value: 'pk_test_new' } });
    fireEvent.change(screen.getByLabelText('Test secret key'), { target: { value: 'sk_test_new' } });
    fireEvent.click(screen.getByRole('button', { name: /Save keys/i }));

    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith('admin_save_paystack_keys', {
        p_mode: 'live',
        p_live_public: 'pk_live_new',
        p_live_secret: 'sk_live_new',
        p_test_public: 'pk_test_new',
        p_test_secret: 'sk_test_new',
      }),
    );
    expect(await screen.findByText('Payment keys updated.')).toBeInTheDocument();
    expect(screen.getByLabelText('Live secret key')).toHaveValue('');
    expect(screen.getByLabelText('Test secret key')).toHaveValue('');
  });
});
