import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import PaystackPop from '@paystack/inline-js';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionErrorMessage } from '@/lib/functionError';
import { useAuth } from '@/auth/context';
import { Alert, Badge, Button, Card, Field, Input, PasswordInput, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';

interface Plan {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  features: string[];
}

interface Subscription {
  school_id: string;
  school_name: string;
  status: string;
  expires_at: string | null;
  plan: Plan | null;
  plans: Plan[];
}

interface PaystackStatus {
  mode: 'test' | 'live';
  live_public_key: string;
  live_has_secret: boolean;
  test_public_key: string;
  test_has_secret: boolean;
  updated_at: string | null;
}

function naira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function Subscription() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [livePublic, setLivePublic] = useState('');
  const [liveSecret, setLiveSecret] = useState('');
  const [testPublic, setTestPublic] = useState('');
  const [testSecret, setTestSecret] = useState('');

  const data = useQuery({
    queryKey: ['admin', 'subscription'],
    queryFn: async (): Promise<Subscription | null> => {
      const { data: row, error } = await supabase.rpc('my_subscription');
      if (error) throw error;
      return (row as Subscription | null) ?? null;
    },
  });

  const ownerKey = useQuery({
    queryKey: ['owner-paystack-public'],
    queryFn: async () => {
      const { data: key, error } = await supabase.rpc('owner_paystack_public_key');
      if (error) throw error;
      return String(key || '');
    },
  });

  const keyStatus = useQuery({
    queryKey: ['admin', 'paystack'],
    queryFn: async (): Promise<PaystackStatus> => {
      const { data, error } = await supabase.rpc('admin_paystack_status');
      if (error) throw error;
      return data as PaystackStatus;
    },
  });

  useEffect(() => {
    if (!keyStatus.data) return;
    setMode(keyStatus.data.mode);
    setLivePublic(keyStatus.data.live_public_key ?? '');
    setTestPublic(keyStatus.data.test_public_key ?? '');
  }, [keyStatus.data]);

  const pay = useMutation({
    mutationFn: async ({ plan, reference }: { plan: Plan; reference: string }) => {
      const { data: result, error } = await supabase.functions.invoke('verify-subscription-payment', {
        body: { reference, planId: plan.id },
      });
      if (error || (result as { error?: string })?.error) {
        throw new Error(
          await functionErrorMessage(
            error,
            result,
            'Payment could not be verified. Contact the owner if you were debited.',
          ),
        );
      }
      return result as { expires_at: string };
    },
    onSuccess: () => {
      setMessage({ tone: 'success', text: 'Subscription renewed. Thank you.' });
      queryClient.invalidateQueries({ queryKey: ['admin', 'subscription'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
    onSettled: () => setBusyPlan(null),
  });

  const saveKeys = useMutation({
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
      setLiveSecret('');
      setTestSecret('');
      setMessage({ tone: 'success', text: 'Paystack keys saved.' });
      queryClient.invalidateQueries({ queryKey: ['admin', 'paystack'] });
      queryClient.invalidateQueries({ queryKey: ['owner-paystack-public'] });
      queryClient.invalidateQueries({ queryKey: ['paystack-public-key'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  function startPayment(plan: Plan) {
    setMessage(null);
    const key = ownerKey.data;
    if (!key) {
      setMessage({ tone: 'error', text: 'The owner has not configured payment keys yet.' });
      return;
    }

    setBusyPlan(plan.id);
    const reference = `SUB-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const popup = new PaystackPop();

    popup.newTransaction({
      key,
      email: session?.user.email ?? '',
      amount: Math.round(Number(plan.price) * 100),
      reference,
      onSuccess: (transaction: { reference: string }) => {
        pay.mutate({ plan, reference: transaction.reference });
      },
      onCancel: () => {
        setBusyPlan(null);
        setMessage({ tone: 'error', text: 'Payment cancelled.' });
      },
    });
  }

  if (data.isError) {
    return (
      <Alert tone="error" title="Could not load subscription">
        {data.error?.message ?? 'Please refresh and try again.'}
      </Alert>
    );
  }

  if (data.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading subscription…
      </div>
    );
  }

  if (!data.data) {
    return (
      <Alert tone="warning" title="No school linked">
        This account is not linked to a school. Ask the software owner to set it up.
      </Alert>
    );
  }

  const sub = data.data;
  const expired = sub.expires_at ? new Date(sub.expires_at) < new Date() : true;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Subscription</h1>
        <p className="mt-1 text-sm text-slate-500">{sub.school_name}</p>
      </div>

      {message && <Flash message={message} onDone={() => setMessage(null)} />}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CreditCard className="h-4 w-4 text-plum" /> Paystack keys (owner account)
          </h2>
          <Badge tone={mode === 'test' ? 'amber' : 'green'}>
            {mode === 'test' ? 'Test mode' : 'Live mode'}
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-slate-500">
          Store both test and live keys here. The selected mode is used by the payment popup and by
          server-side verification, so they always match. Leave a secret blank to keep the saved one.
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
          {keyStatus.data?.test_has_secret && mode === 'test' && (
            <Badge tone="green">Test secret saved</Badge>
          )}
          {keyStatus.data?.live_has_secret && mode === 'live' && (
            <Badge tone="green">Live secret saved</Badge>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Test public key" htmlFor="test-public">
            <Input
              id="test-public"
              value={testPublic}
              placeholder="pk_test_xxxxxxxx"
              onChange={(event) => setTestPublic(event.target.value)}
            />
          </Field>
          <Field label="Test secret key" htmlFor="test-secret">
            <PasswordInput
              id="test-secret"
              value={testSecret}
              placeholder={keyStatus.data?.test_has_secret ? '••••••••  (unchanged)' : 'sk_test_xxxxxxxx'}
              onChange={(event) => setTestSecret(event.target.value)}
            />
          </Field>
          <Field label="Live public key" htmlFor="live-public">
            <Input
              id="live-public"
              value={livePublic}
              placeholder="pk_live_xxxxxxxx"
              onChange={(event) => setLivePublic(event.target.value)}
            />
          </Field>
          <Field label="Live secret key" htmlFor="live-secret">
            <PasswordInput
              id="live-secret"
              value={liveSecret}
              placeholder={keyStatus.data?.live_has_secret ? '••••••••  (unchanged)' : 'sk_live_xxxxxxxx'}
              onChange={(event) => setLiveSecret(event.target.value)}
            />
          </Field>
        </div>

        <Button onClick={() => saveKeys.mutate()} loading={saveKeys.isPending}>
          Save keys
        </Button>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Current plan</p>
          <p className="mt-1 text-lg font-black text-slate-900">{sub.plan?.name ?? 'None'}</p>
          <p className="text-sm text-slate-500">
            {sub.expires_at
              ? `${expired ? 'Expired' : 'Renews'} ${new Date(sub.expires_at).toLocaleDateString()}`
              : 'No expiry set'}
          </p>
        </div>
        <Badge tone={sub.status === 'ACTIVE' && !expired ? 'green' : 'amber'}>
          {sub.status === 'ACTIVE' && !expired ? 'ACTIVE' : expired ? 'EXPIRED' : 'SUSPENDED'}
        </Badge>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        {sub.plans.map((plan) => (
          <Card key={plan.id} className="flex flex-col gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">{plan.name}</p>
              <p className="mt-1 text-2xl font-black text-plum">{naira(plan.price)}</p>
              <p className="text-xs text-slate-400">per {plan.duration_days} days</p>
            </div>
            <ul className="flex-1 space-y-1 text-xs text-slate-500">
              {(plan.features ?? []).map((feature) => (
                <li key={feature} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                  {feature}
                </li>
              ))}
            </ul>
            <Button
              onClick={() => startPayment(plan)}
              loading={busyPlan === plan.id}
              disabled={Boolean(busyPlan)}
            >
              <CreditCard className="h-4 w-4" /> Pay {naira(plan.price)}
            </Button>
          </Card>
        ))}
      </div>

      <p className="text-xs text-slate-400">
        Payments go to the software owner. Your subscription extends from the current expiry date.
      </p>
    </div>
  );
}
