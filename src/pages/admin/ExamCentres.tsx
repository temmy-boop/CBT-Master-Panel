import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Badge, Button, Card, Collapsible, Field, Input, Spinner } from '@/components/ui';

interface Centre {
  id: string;
  name: string;
  address: string | null;
  capacity: number | null;
  is_active: boolean;
}

export default function ExamCentres() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [capacity, setCapacity] = useState('');
  const [error, setError] = useState<string | null>(null);

  const portal = useQuery({
    queryKey: ['admin', 'portal'],
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from('portal_state')
        .select('current_session_id')
        .eq('id', 1)
        .maybeSingle();
      if (queryError) throw queryError;
      return data as { current_session_id: string | null };
    },
  });

  const centres = useQuery({
    queryKey: ['admin', 'centres'],
    queryFn: async (): Promise<Centre[]> => {
      const { data, error: queryError } = await supabase
        .from('exam_centres')
        .select('id, name, address, capacity, is_active')
        .order('name');
      if (queryError) throw queryError;
      return (data ?? []) as Centre[];
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'centres'] });
    queryClient.invalidateQueries({ queryKey: ['exam-centres'] });
  };

  const save = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { error: rpcError } = await supabase.rpc('admin_save_exam_centre', { p: payload });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setName('');
      setAddress('');
      setCapacity('');
      invalidate();
    },
    onError: (err: Error) => setError(err.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: rpcError } = await supabase.rpc('admin_delete_exam_centre', { p_id: id });
      if (rpcError) throw rpcError;
    },
    onSuccess: invalidate,
    onError: (err: Error) => setError(err.message),
  });

  function add() {
    setError(null);
    if (!name.trim()) {
      setError('Enter a centre name.');
      return;
    }
    save.mutate({
      session_id: portal.data?.current_session_id,
      name: name.trim(),
      address: address.trim() || null,
      capacity: capacity ? Number(capacity) : null,
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Examination centres</h1>
        <p className="mt-1 text-sm text-slate-500">
          Only active centres appear in the applicant&apos;s preferred-centre dropdown.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Add a centre</h2>
        <div className="grid gap-4 sm:grid-cols-[1.2fr_1.4fr_120px_auto] sm:items-end">
          <Field label="Name" htmlFor="centre-name">
            <Input
              id="centre-name"
              value={name}
              placeholder="Iwo Road Centre"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Address" htmlFor="centre-address">
            <Input
              id="centre-address"
              value={address}
              placeholder="Iwo Road, Ibadan"
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
          <Field label="Capacity" htmlFor="centre-capacity">
            <Input
              id="centre-capacity"
              type="number"
              min={1}
              value={capacity}
              onChange={(event) => setCapacity(event.target.value)}
            />
          </Field>
          <Button onClick={add} loading={save.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </Card>

      <Collapsible
        title={`Exam centres (${(centres.data ?? []).length})`}
        subtitle="Card view · expand to manage active centres and capacity"
        defaultOpen={false}
      >
        {centres.isLoading ? (
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <Spinner /> Loading…
          </div>
        ) : (centres.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No centres yet. Add the first one above.</p>
        ) : (
          <div data-testid="centres-card-grid" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(centres.data ?? []).map((centre) => (
              <article key={centre.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-black text-slate-900">
                      <MapPin className="h-4 w-4 shrink-0 text-plum" />
                      <span className="truncate">{centre.name}</span>
                    </p>
                    {centre.address && <p className="mt-1 text-xs text-slate-400">{centre.address}</p>}
                  </div>
                  <Badge tone={centre.is_active ? 'green' : 'slate'}>
                    {centre.is_active ? 'ACTIVE' : 'HIDDEN'}
                  </Badge>
                </div>

                <dl className="mt-3 text-xs">
                  <dt className="font-semibold text-slate-400">Capacity</dt>
                  <dd className="mt-0.5 text-slate-700">{centre.capacity ?? '—'}</dd>
                </dl>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className="text-xs font-bold text-plum hover:underline"
                    onClick={() => save.mutate({ id: centre.id, is_active: !centre.is_active })}
                  >
                    {centre.is_active ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
                    onClick={() => {
                      if (confirm(`Delete ${centre.name}?`)) remove.mutate(centre.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Collapsible>
    </div>
  );
}
