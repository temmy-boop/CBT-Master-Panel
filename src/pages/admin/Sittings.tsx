import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Plus, Save, Trash2, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useCurrentSession } from '@/hooks/usePortal';
import { Badge, Button, Card, Collapsible, Field, Input, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';

interface Sitting {
  id: string;
  name: string;
  centre: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

interface Candidate {
  id: string;
  application_no: string;
  exam_no: string | null;
  surname: string;
  first_name: string;
}

export default function Sittings() {
  const queryClient = useQueryClient();
  const { session } = useCurrentSession();
  const sessionId = session.data?.id;

  const [name, setName] = useState('');
  const [centre, setCentre] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const sittings = useQuery({
    queryKey: ['sittings', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<Sitting[]> => {
      const { data, error } = await supabase
        .from('exam_sittings')
        .select('id, name, centre, starts_at, ends_at')
        .eq('session_id', sessionId)
        .order('starts_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as Sitting[];
    },
  });

  const candidates = useQuery({
    queryKey: ['candidates-min', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<Candidate[]> => {
      const { data, error } = await supabase
        .from('applications')
        .select('id, application_no, exam_no, surname, first_name')
        .eq('session_id', sessionId)
        .not('status', 'in', '(REJECTED,NOT_ADMITTED)')
        .order('application_no');
      if (error) throw error;
      return (data ?? []) as Candidate[];
    },
  });

  const existing = useQuery({
    queryKey: ['attendance', selected],
    enabled: Boolean(selected),
    queryFn: async (): Promise<{ application_id: string; present: boolean }[]> => {
      const { data, error } = await supabase
        .from('exam_attendance')
        .select('application_id, present')
        .eq('sitting_id', selected);
      if (error) throw error;
      return (data ?? []) as { application_id: string; present: boolean }[];
    },
  });

  useEffect(() => {
    if (!existing.data) return;
    const map: Record<string, boolean> = {};
    for (const row of existing.data) map[row.application_id] = row.present;
    setAttendance(map);
  }, [existing.data]);

  const saveSitting = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('admin_save_sitting', {
        p: {
          session_id: sessionId,
          name: name.trim(),
          centre: centre.trim() || null,
          starts_at: startsAt || null,
        },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName('');
      setCentre('');
      setStartsAt('');
      setMessage({ tone: 'success', text: 'Sitting saved.' });
      queryClient.invalidateQueries({ queryKey: ['sittings'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('admin_delete_sitting', { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sittings'] }),
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const saveAttendance = useMutation({
    mutationFn: async () => {
      const rows = (candidates.data ?? []).map((candidate) => ({
        application_id: candidate.id,
        present: attendance[candidate.id] ?? false,
      }));
      const { error } = await supabase.rpc('admin_set_attendance', {
        p_sitting: selected,
        p_rows: rows,
      });
      if (error) throw error;
      return rows.filter((row) => row.present).length;
    },
    onSuccess: (present) => {
      setMessage({ tone: 'success', text: `Attendance saved — ${present} present.` });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  if (sittings.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading sittings…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Exam sittings</h1>
        <p className="mt-1 text-sm text-slate-500">
          {session.data?.name} · schedule papers and mark attendance.
        </p>
      </div>

      {message && <Flash message={message} onDone={() => setMessage(null)} />}

      <Card className="space-y-4">
        <h2 className="text-sm font-bold text-slate-900">New sitting</h2>
        <div className="grid gap-4 sm:grid-cols-4 sm:items-end">
          <Field label="Paper" htmlFor="sitting-name">
            <Input
              id="sitting-name"
              value={name}
              placeholder="Morning Paper 1"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Centre" htmlFor="sitting-centre">
            <Input
              id="sitting-centre"
              value={centre}
              placeholder="Iwo Road"
              onChange={(event) => setCentre(event.target.value)}
            />
          </Field>
          <Field label="Starts" htmlFor="sitting-start">
            <Input
              id="sitting-start"
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </Field>
          <Button onClick={() => saveSitting.mutate()} loading={saveSitting.isPending}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </Card>

      <Collapsible
        title={`Sittings (${(sittings.data ?? []).length})`}
        subtitle="Card view · expand to manage sittings and open attendance"
        defaultOpen={false}
      >
        {(sittings.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No sittings scheduled yet.</p>
        ) : (
          <div data-testid="sittings-card-grid" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(sittings.data ?? []).map((sitting) => (
              <article key={sitting.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-900">{sitting.name}</p>
                    <p className="mt-1 text-xs text-slate-500">{sitting.centre ?? 'No centre set'}</p>
                  </div>
                  <Badge tone={selected === sitting.id ? 'blue' : 'slate'}>
                    {selected === sitting.id ? 'Selected' : 'Sitting'}
                  </Badge>
                </div>

                <dl className="mt-3 text-xs">
                  <dt className="font-semibold text-slate-400">Starts</dt>
                  <dd className="mt-0.5 text-slate-700">
                    {sitting.starts_at ? new Date(sitting.starts_at).toLocaleString() : '—'}
                  </dd>
                </dl>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelected(sitting.id)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline"
                  >
                    <Users className="h-3.5 w-3.5" /> Attendance
                  </button>
                  <button
                    type="button"
                    onClick={() => confirm(`Delete ${sitting.name}?`) && remove.mutate(sitting.id)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Collapsible>

      {selected && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarDays className="h-4 w-4 text-plum" /> Attendance
            </h2>
            <Badge tone="blue">{(candidates.data ?? []).length} candidates</Badge>
          </div>

          {existing.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner /> Loading…
            </div>
          ) : (
            <div className="max-h-96 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
              {(candidates.data ?? []).map((candidate) => (
                <label
                  key={candidate.id}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50"
                >
                  <span>
                    <span className="font-semibold text-slate-800">
                      {candidate.surname} {candidate.first_name}
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-slate-400">
                      {candidate.exam_no ?? candidate.application_no}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={attendance[candidate.id] ?? false}
                    onChange={(event) =>
                      setAttendance((prev) => ({ ...prev, [candidate.id]: event.target.checked }))
                    }
                  />
                </label>
              ))}
            </div>
          )}

          <Button onClick={() => saveAttendance.mutate()} loading={saveAttendance.isPending}>
            <Save className="h-4 w-4" /> Save attendance
          </Button>
        </Card>
      )}
    </div>
  );
}
