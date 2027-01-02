import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Save, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Badge, Button, Card, Field, Input, PasswordInput, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';

interface PaystackStatus {
  public_key: string;
  has_secret: boolean;
  mode: 'test' | 'live';
  test_public_key: string;
  test_has_secret: boolean;
  updated_at: string | null;
}

export default function Settings() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [testPublic, setTestPublic] = useState('');
  const [testSecret, setTestSecret] = useState('');
  const [livePublic, setLivePublic] = useState('');
  const [liveSecret, setLiveSecret] = useState('');
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const status = useQuery({
    queryKey: ['super', 'paystack'],
    queryFn: async (): Promise<PaystackStatus> => {
      const { data, error } = await supabase.rpc('super_paystack_status');
      if (error) throw error;
      return data as PaystackStatus;
    },
  });

  const maintenance = useQuery({
    queryKey: ['maintenance'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('public_maintenance_mode');
      if (error) throw error;
      return data as { on: boolean; message: string };
    },
  });

  useEffect(() => {
    if (!status.data) return;
    setMode(status.data.mode === 'live' ? 'live' : 'test');
    setTestPublic(status.data.test_public_key ?? '');
    setLivePublic(status.data.public_key ?? '');
  }, [status.data]);

  useEffect(() => {
    if (maintenance.data) setMaintenanceMsg(maintenance.data.message ?? '');
  }, [maintenance.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('admin_save_paystack_keys', {
        p_mode: mode,
        p_live_public: livePublic.trim(),
        p_live_secret: liveSecret.trim(),
        p_test_public: testPublic.trim(),
        p_test_secret: testSecret.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTestSecret('');
      setLiveSecret('');
      setMessage({ tone: 'success', text: 'Payment keys updated.' });
      queryClient.invalidateQueries({ queryKey: ['super', 'paystack'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'paystack'] });
      queryClient.invalidateQueries({ queryKey: ['owner-paystack-public'] });
      queryClient.invalidateQueries({ queryKey: ['paystack-public-key'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const toggleMaintenance = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.rpc('super_set_maintenance', {
        p_on: on,
        p_message: maintenanceMsg,
      });
      if (error) throw error;
    },
    onSuccess: (_, on) => {
      setMessage({
        tone: 'success',
        text: on
          ? 'Maintenance mode is ON — the portal is closed to everyone but you.'
          : 'Maintenance mode is OFF.',
      });
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Platform-wide payment collection and availability.
        </p>
      </div>

      {message && <Flash message={message} onDone={() => setMessage(null)} />}

      <Card className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CreditCard className="h-4 w-4 text-plum" /> Paystack API (owner account)
          </h2>
          {status.isLoading ? (
            <Spinner className="text-slate-400" />
          ) : (
            <Badge tone={mode === 'test' ? 'amber' : 'green'}>
              {mode === 'test' ? 'Test mode' : 'Live mode'}
            </Badge>
          )}
        </div>

        <p className="text-xs leading-relaxed text-slate-500">
          Store both test and live keys here. The selected mode is used by the payment popup and by
          server-side verification, so they always match. Leave a secret blank to keep the saved one.
          Secrets are stored server-side and never sent to the browser.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Mode</span>
          <Button
            size="sm"
            variant={mode === 'test' ? 'primary' : 'secondary'}
            onClick={() => setMode('test')}
          >
            Test
          </Button>
          <Button
            size="sm"
            variant={mode === 'live' ? 'primary' : 'secondary'}
            onClick={() => setMode('live')}
          >
            Live
          </Button>
          {status.data?.test_has_secret && mode === 'test' && (
            <Badge tone="green">Test secret saved</Badge>
          )}
          {status.data?.has_secret && mode === 'live' && (
            <Badge tone="green">Live secret saved</Badge>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Test public key" htmlFor="paystack-test-public">
            <Input
              id="paystack-test-public"
              value={testPublic}
              placeholder="pk_test_xxxxxxxx"
              onChange={(event) => setTestPublic(event.target.value)}
            />
          </Field>
          <Field
            label="Test secret key"
            htmlFor="paystack-test-secret"
            hint={status.data?.test_has_secret ? 'Leave blank to keep the current secret.' : undefined}
          >
            <PasswordInput
              id="paystack-test-secret"
              value={testSecret}
              placeholder={status.data?.test_has_secret ? '••••••••  (unchanged)' : 'sk_test_xxxxxxxx'}
              onChange={(event) => setTestSecret(event.target.value)}
            />
          </Field>
          <Field label="Live public key" htmlFor="paystack-live-public">
            <Input
              id="paystack-live-public"
              value={livePublic}
              placeholder="pk_live_xxxxxxxx"
              onChange={(event) => setLivePublic(event.target.value)}
            />
          </Field>
          <Field
            label="Live secret key"
            htmlFor="paystack-live-secret"
            hint={status.data?.has_secret ? 'Leave blank to keep the current secret.' : undefined}
          >
            <PasswordInput
              id="paystack-live-secret"
              value={liveSecret}
              placeholder={status.data?.has_secret ? '••••••••  (unchanged)' : 'sk_live_xxxxxxxx'}
              onChange={(event) => setLiveSecret(event.target.value)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            <Save className="h-4 w-4" /> Save keys
          </Button>
          {status.data?.updated_at && (
            <span className="text-xs text-slate-400">
              Last updated {new Date(status.data.updated_at).toLocaleString()}
            </span>
          )}
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-plum" /> Maintenance mode
          </h2>
          <Badge tone={maintenance.data?.on ? 'amber' : 'green'}>
            {maintenance.data?.on ? 'ON' : 'OFF'}
          </Badge>
        </div>

        <p className="text-xs leading-relaxed text-slate-500">
          While on, every page shows the notice except sign-in and this owner area. Admissions are
          paused server-side as well.
        </p>

        <Field label="Message shown to visitors" htmlFor="maintenance-message">
          <Input
            id="maintenance-message"
            value={maintenanceMsg}
            placeholder="The portal is being upgraded. Please check back shortly."
            onChange={(event) => setMaintenanceMsg(event.target.value)}
          />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button
            variant={maintenance.data?.on ? 'secondary' : 'danger'}
            loading={toggleMaintenance.isPending}
            onClick={() => toggleMaintenance.mutate(!maintenance.data?.on)}
          >
            {maintenance.data?.on ? 'Turn maintenance off' : 'Turn maintenance on'}
          </Button>
          <Button
            variant="ghost"
            loading={toggleMaintenance.isPending}
            onClick={() => toggleMaintenance.mutate(Boolean(maintenance.data?.on))}
          >
            Save message
          </Button>
        </div>
      </Card>
    </div>
  );
}
