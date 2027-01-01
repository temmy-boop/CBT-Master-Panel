import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { Calculator, Save, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useCurrentSession } from '@/hooks/usePortal';
import { Badge, Button, Card, Collapsible, Field, Input, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';

interface Subject {
  id: string;
  name: string;
  max_score: number;
}

interface Candidate {
  id: string;
  application_no: string;
  exam_no: string | null;
  surname: string;
  first_name: string;
  total_score: number | null;
  outcome: string;
  result_published: boolean;
}

interface ScoreRow {
  application_id: string;
  subject_id: string;
  score: number;
}

export default function Exams() {
  const queryClient = useQueryClient();
  const { session } = useCurrentSession();
  const sessionId = session.data?.id;

  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [page, setPage] = useState(1);
  const perPage = 20;
  const [cutoff, setCutoff] = useState<string>('');
  const [subjectMins, setSubjectMins] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const subjects = useQuery({
    queryKey: ['subjects', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<Subject[]> => {
      const { data, error } = await supabase
        .from('exam_subjects')
        .select('id, name, max_score')
        .eq('session_id', sessionId)
        .order('sort_order');
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });

  const candidates = useQuery({
    queryKey: ['candidates', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<Candidate[]> => {
      const { data, error } = await supabase
        .from('applications')
        .select('id, application_no, exam_no, surname, first_name, total_score, outcome, result_published')
        .eq('session_id', sessionId)
        .not('status', 'in', '(REJECTED,NOT_ADMITTED)')
        .order('application_no');
      if (error) throw error;
      return (data ?? []) as Candidate[];
    },
  });

  const scores = useQuery({
    queryKey: ['scores', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<ScoreRow[]> => {
      const { data, error } = await supabase
        .from('exam_scores')
        .select('application_id, subject_id, score')
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as ScoreRow[];
    },
  });

  const cutoffRow = useQuery({
    queryKey: ['cutoff', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cutoffs')
        .select('total_min, subject_min')
        .eq('session_id', sessionId)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as { total_min: number; subject_min: Record<string, number> } | null;
    },
  });

  const scoreMap = useMemo(() => {    const map: Record<string, Record<string, number>> = {};
    for (const row of scores.data ?? []) {
      const entry = map[row.application_id] ?? {};
      entry[row.subject_id] = Number(row.score);
      map[row.application_id] = entry;
    }
    return map;
  }, [scores.data]);

  function valueFor(appId: string, subjectId: string): string {
    const edited = edits[appId]?.[subjectId];
    if (edited !== undefined) return edited;
    const existing = scoreMap[appId]?.[subjectId];
    return existing === undefined ? '' : String(existing);
  }

  function setScore(appId: string, subjectId: string, value: string) {
    setEdits((prev) => ({
      ...prev,
      [appId]: { ...(prev[appId] ?? {}), [subjectId]: value },
    }));
  }

  const saveRow = useMutation({
    mutationFn: async (appId: string) => {
      const row = edits[appId] ?? {};
      const payload = Object.entries(row)
        .filter(([, value]) => value !== '')
        .map(([subjectId, value]) => ({ subject_id: subjectId, score: Number(value) }));

      const { error } = await supabase.rpc('admin_save_scores', {
        p_application: appId,
        p_scores: payload,
      });
      if (error) throw error;
      return payload.length;
    },
    onSuccess: (count) => {
      setMessage({ tone: 'success', text: `Saved ${count} score(s).` });
      queryClient.invalidateQueries({ queryKey: ['scores'] });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const saveCutoff = useMutation({
    mutationFn: async () => {
      const mins: Record<string, number> = {};
      for (const [name, value] of Object.entries(subjectMins)) {
        if (value !== '') mins[name] = Number(value);
      }
      const { error } = await supabase.rpc('admin_save_cutoff', {
        p_session: sessionId,
        p_total: cutoff === '' ? 0 : Number(cutoff),
        p_subject_min: mins,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setMessage({ tone: 'success', text: 'Cut-off saved.' });
      queryClient.invalidateQueries({ queryKey: ['cutoff'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const compute = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('admin_compute_outcomes', { p_session: sessionId });
      if (error) throw error;
      return data as { successful: number; not_successful: number; cutoff: number };
    },
    onSuccess: (data) => {
      setMessage({
        tone: 'success',
        text: `Cut-off ${data.cutoff}: ${data.successful} successful, ${data.not_successful} not successful.`,
      });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const publish = useMutation({
    mutationFn: async (value: boolean) => {
      const { data, error } = await supabase.rpc('admin_publish_results', {
        p_session: sessionId,
        p_publish: value,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count, value) => {
      setMessage({
        tone: 'success',
        text: value
          ? `Results published for ${count} candidate(s).`
          : `Results unpublished (${count} candidate(s) had results).`,
      });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const publishOne = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase.rpc('admin_publish_application', {
        p_application: id,
        p_publish: value,
      });
      if (error) throw error;
      return value;
    },
    onSuccess: (value) => {
      setMessage({
        tone: 'success',
        text: value ? 'Result published.' : 'Result hidden from the candidate.',
      });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  const importRows = useMutation({
    mutationFn: async (rows: Record<string, unknown>[]) => {
      const payload = rows.map((row) => ({
        application_no: String(row['Application No'] ?? row['application_no'] ?? '').trim(),
        subject: String(row['Subject'] ?? row['subject'] ?? '').trim(),
        score: Number(row['Score'] ?? row['score'] ?? 0),
      }));

      const { data, error } = await supabase.rpc('admin_import_scores', {
        p_session: sessionId,
        p_rows: payload,
      });
      if (error) throw error;
      return data as { imported: number; errors: { row: unknown; error: string }[] };
    },
    onSuccess: (data) => {
      setMessage({
        tone: data.errors.length ? 'error' : 'success',
        text: `${data.imported} score(s) imported. ${data.errors.length} row(s) failed.`,
      });
      queryClient.invalidateQueries({ queryKey: ['scores'] });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err: Error) => setMessage({ tone: 'error', text: err.message }),
  });

  async function handleFile(file: File) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
    if (!sheet) {
      setMessage({ tone: 'error', text: 'That file has no sheets.' });
      return;
    }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    importRows.mutate(rows);
  }

  if (subjects.isLoading || candidates.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading examination data…
      </div>
    );
  }

  const allCandidates = candidates.data ?? [];
  const publishedCount = allCandidates.filter((candidate) => candidate.result_published).length;
  const pageCount = Math.max(1, Math.ceil(allCandidates.length / perPage));
  const visibleCandidates = allCandidates.slice((page - 1) * perPage, page * perPage);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Examinations</h1>
        <p className="mt-1 text-sm text-slate-500">
          {session.data?.name} · enter scores, import a spreadsheet, set the cut-off.
        </p>
      </div>

      {message && <Flash message={message} onDone={() => setMessage(null)} />}

      <Card className="space-y-4">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
          Cut-off
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
            {publishedCount} of {allCandidates.length} results published
          </span>
        </h2>
        <p className="text-xs leading-relaxed text-slate-500">
          CBT scores are saved automatically when a candidate submits a paper. Results stay
          hidden until you publish them — one candidate at a time, or all at once.
        </p>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Total cut-off" htmlFor="cutoff-total">
            <Input
              id="cutoff-total"
              type="number"
              min={0}
              placeholder={String(cutoffRow.data?.total_min ?? '')}
              value={cutoff}
              onChange={(event) => setCutoff(event.target.value)}
            />
          </Field>
          {(subjects.data ?? []).map((subject) => (
            <Field key={subject.id} label={`${subject.name} min`} htmlFor={`min-${subject.id}`}>
              <Input
                id={`min-${subject.id}`}
                type="number"
                min={0}
                max={subject.max_score}
                placeholder={String(cutoffRow.data?.subject_min?.[subject.name] ?? '')}
                value={subjectMins[subject.name] ?? ''}
                onChange={(event) =>
                  setSubjectMins((prev) => ({ ...prev, [subject.name]: event.target.value }))
                }
              />
            </Field>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => saveCutoff.mutate()} loading={saveCutoff.isPending}>
            <Save className="h-4 w-4" /> Save cut-off
          </Button>
          <Button onClick={() => compute.mutate()} loading={compute.isPending}>
            <Calculator className="h-4 w-4" /> Compute outcomes
          </Button>
          <Button
            variant="secondary"
            onClick={() => publish.mutate(true)}
            loading={publish.isPending && publish.variables === true}
          >
            Publish results
          </Button>
          <Button
            variant="ghost"
            onClick={() => publish.mutate(false)}
            loading={publish.isPending && publish.variables === false}
          >
            Unpublish all
          </Button>
        </div>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Import scores</h2>
        <p className="text-xs leading-relaxed text-slate-500">
          Spreadsheet columns: <code>Application No</code>, <code>Subject</code>, <code>Score</code>.
          Rows that fail are reported and skipped.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) handleFile(file);
            event.target.value = '';
          }}
        />
        <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={importRows.isPending}>
          <Upload className="h-4 w-4" /> Choose spreadsheet
        </Button>
      </Card>

      <Collapsible
        title={`Score entry (${allCandidates.length})`}
        subtitle="Card view · expand to enter scores, publish results, and save per candidate"
        defaultOpen={false}
      >
        {(candidates.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No applications for this session yet.</p>
        ) : (
          <div className="space-y-4">
            <div data-testid="exams-score-card-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleCandidates.map((candidate) => (
                <article key={candidate.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-slate-900">
                        {candidate.surname} {candidate.first_name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {candidate.exam_no ?? candidate.application_no}
                      </p>
                    </div>
                    {candidate.outcome === 'PENDING' ? (
                      <span className="text-xs text-slate-400">Pending</span>
                    ) : (
                      <Badge tone={candidate.outcome === 'SUCCESSFUL' ? 'green' : 'amber'}>
                        {candidate.outcome.replace('_', ' ')}
                      </Badge>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {(subjects.data ?? []).map((subject) => (
                      <label key={subject.id} className="block">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          {subject.name} <span className="font-normal normal-case text-slate-300">/{subject.max_score}</span>
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={subject.max_score}
                          value={valueFor(candidate.id, subject.id)}
                          onChange={(event) => setScore(candidate.id, subject.id, event.target.value)}
                          className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm tabular-nums"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-400">Total</p>
                      <p className="text-sm font-bold tabular-nums text-slate-800">{candidate.total_score ?? '—'}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          publishOne.mutate({
                            id: candidate.id,
                            value: !candidate.result_published,
                          })
                        }
                        disabled={publishOne.isPending}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                          candidate.result_published
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        {candidate.result_published ? 'Published' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => saveRow.mutate(candidate.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-plum px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Save className="h-3.5 w-3.5" /> Save
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
                <span>
                  Page {page} of {pageCount} · {allCandidates.length} candidates
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page === 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page === pageCount}
                    onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Collapsible>
    </div>
  );
}
