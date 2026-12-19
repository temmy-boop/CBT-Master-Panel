import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Unlock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Button, Collapsible, Field, Input, Spinner } from '@/components/ui';
import type { AdmissionSession } from '@/types/database';

export default function Sessions() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const sessions = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: async (): Promise<AdmissionSession[]> => {
      const { data, error: queryError } = await supabase
        .from('sessions')
        .select('*')
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      return (data ?? []) as AdmissionSession[];
    },
  });

  const portal = useQuery({
    queryKey: ['admin', 'portal'],
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from('portal_state')
        .select('current_session_id, admissions_open')
        .eq('id', 1)
        .maybeSingle();
      if (queryError) throw queryError;
      return data as { current_session_id: string | null; admissions_open: boolean };
    },
  });

  const save = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { error: rpcError } = await supabase.rpc('admin_save_session', { p: payload });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'sessions'] });
      queryClient.invalidateQueries({ queryKey: ['portal-state'] });
      queryClient.invalidateQueries({ queryKey: ['session'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const setCurrent = useMutation({
    mutationFn: async (id: string) => {
      const { error: rpcError } = await supabase.rpc('admin_set_current_session', { p_session: id });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'portal'] });
      queryClient.invalidateQueries({ queryKey: ['portal-state'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const toggleAdmissions = useMutation({
    mutationFn: async (open: boolean) => {
      const { error: rpcError } = await supabase.rpc('admin_set_admissions_open', { p_open: open });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'portal'] });
      queryClient.invalidateQueries({ queryKey: ['portal-state'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  function update(id: string, patch: Partial<AdmissionSession>) {
    save.mutate({ id, ...patch });
  }

  if (sessions.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading sessions…
      </div>
    );
  }

  const open = portal.data?.admissions_open ?? false;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-plum">Admission sessions</h1>
          <p className="mt-1 text-sm text-slate-500">
            Each session has its own numbering, PINs, cut-off and results.
          </p>
        </div>
        <Button
          variant={open ? 'danger' : 'primary'}
          onClick={() => toggleAdmissions.mutate(!open)}
          loading={toggleAdmissions.isPending}
        >
          {open ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
          {open ? 'Close admissions' : 'Open admissions'}
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {sessions.data?.map((item) => {
        const isCurrent = portal.data?.current_session_id === item.id;
        return (
          <Collapsible
            key={item.id}
            title={item.name}
            subtitle={`${item.status}${isCurrent ? ' · current session' : ''}${
              item.exam_date ? ` · exam ${item.exam_date}` : ''
            }`}
            defaultOpen={isCurrent}
          >
            <div className="space-y-4">
              {!isCurrent && (
                <div className="flex justify-end">
                  <Button variant="secondary" size="sm" onClick={() => setCurrent.mutate(item.id)}>
                    Make current
                  </Button>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Status" htmlFor={`status-${item.id}`}>
                  <select
                    id={`status-${item.id}`}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                    value={item.status}
                    onChange={(event) =>
                      update(item.id, { status: event.target.value as AdmissionSession['status'] })
                    }
                  >
                    {['DRAFT', 'OPEN', 'CLOSED', 'LOCKED'].map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </Field>

                                <Field label="PIN / token price (₦)" htmlFor={`pin-${item.id}`} hint="Used for Practice CBT real past-question access.">
                  <Input
                    id={`pin-${item.id}`}
                    type="number"
                    min={0}
                    defaultValue={item.pin_price}
                    onBlur={(event) => update(item.id, { pin_price: Number(event.target.value) })}
                  />
                </Field>

                <Field label="Application fee (₦)" htmlFor={`fee-${item.id}`}>
                  <Input
                    id={`fee-${item.id}`}
                    type="number"
                    defaultValue={item.application_fee}
                    onBlur={(event) =>
                      update(item.id, { application_fee: Number(event.target.value) })
                    }
                  />
                </Field>

                <Field label="Exam date" htmlFor={`exam-${item.id}`}>
                  <Input
                    id={`exam-${item.id}`}
                    type="date"
                    defaultValue={item.exam_date ?? ''}
                    onBlur={(event) => update(item.id, { exam_date: event.target.value || null })}
                  />
                </Field>
              </div>
            </div>
          </Collapsible>
        );
      })}
    </div>
  );
}
