import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Badge, Button, Card, Field, Input, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';

interface Plan {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  is_active: boolean;
}

export default function Plans() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [days, setDays] = useState('365');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const plans = useQuery({
    queryKey: ['super', 'plans-full'],
    queryFn: async (): Promise<Plan[]> => {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('id, name, price, duration_days, is_active')
        .order('sort_order');
      if (error) throw error;
      return (data ?? []) as Plan[];
    },
  });

  const save = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { error } = await supabase.rpc('super_save_plan', { p: payload });
      if (error) throw error;
    },
    onSuccess: () => {
      setMessage({ tone: 'success', text: 'Plan saved.' });
      setName('');
      setPrice('');
      setDays('365');
      queryClient.invalidateQueries({ queryKey: ['super', 'plans-full'] });
      queryClient.invalidateQueries({ queryKey: ['super', 'plans'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  function add() {
    setMessage(null);
    if (!name.trim() || !price) {
      setMessage({ tone: 'error', text: 'Name and price are required.' });
      return;
    }
    save.mutate({ name: name.trim(), price: Number(price), duration_days: Number(days) || 365 });
  }

  if (plans.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading plans…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Plans</h1>
        <p className="mt-1 text-sm text-slate-500">
          What schools can subscribe to. Prices are charged to your Paystack account.
        </p>
      </div>

      {message && <Flash message={message} onDone={() => setMessage(null)} />}

      <Card className="max-w-4xl space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Add a plan</h2>
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
          <Field label="Name" htmlFor="plan-name">
            <Input id="plan-name" value={name} placeholder="Standard" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Price (₦)" htmlFor="plan-price">
            <Input id="plan-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Duration (days)" htmlFor="plan-days">
            <Input id="plan-days" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
          <Button onClick={add} loading={save.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </Card>

      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
          Configured plans ({plans.data?.length ?? 0})
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="plan-card-grid">
          {(plans.data ?? []).map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              saving={save.isPending}
              onSave={(patch) => save.mutate({ id: plan.id, ...patch })}
              onToggle={() => save.mutate({ id: plan.id, is_active: !plan.is_active })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  saving,
  onSave,
  onToggle,
}: {
  plan: Plan;
  saving: boolean;
  onSave: (patch: Record<string, unknown>) => void;
  onToggle: () => void;
}) {
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(String(plan.price));
  const [days, setDays] = useState(String(plan.duration_days));

  return (
    <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={plan.is_active ? 'green' : 'slate'}>
          {plan.is_active ? 'ACTIVE' : 'HIDDEN'}
        </Badge>
        <span className="text-[11px] font-semibold text-slate-400">School subscription</span>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Plan name" htmlFor={`plan-name-${plan.id}`}>
          <Input id={`plan-name-${plan.id}`} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Price (₦)" htmlFor={`plan-price-${plan.id}`}>
          <Input
            id={`plan-price-${plan.id}`}
            type="number"
            min={0}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
        <Field label="Days" htmlFor={`plan-days-${plan.id}`}>
          <Input
            id={`plan-days-${plan.id}`}
            type="number"
            min={1}
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3">
        <button
          type="button"
          disabled={saving}
          onClick={() =>
            onSave({
              name: name.trim(),
              price: Number(price) || 0,
              duration_days: Number(days) || 365,
            })
          }
          className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" /> Save
        </button>
        <button
          type="button"
          disabled={saving}
          className="text-xs font-bold text-slate-500 hover:underline disabled:opacity-60"
          onClick={onToggle}
        >
          {plan.is_active ? 'Hide' : 'Show'}
        </button>
      </div>
    </article>
  );
}
