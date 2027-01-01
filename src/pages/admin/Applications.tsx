import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { Download, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useCurrentSession } from '@/hooks/usePortal';
import { Alert, Badge, Button, Collapsible, Input, Spinner } from '@/components/ui';

interface Row {
  id: string;
  application_no: string;
  exam_no: string | null;
  surname: string;
  first_name: string;
  email: string;
  proposed_class: string;
  status: string;
  outcome: string;
  submitted_at: string;
}

const STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'ADMITTED', 'NOT_ADMITTED'];

const tone: Record<string, 'slate' | 'green' | 'amber' | 'blue'> = {
  SUBMITTED: 'blue',
  UNDER_REVIEW: 'amber',
  APPROVED: 'green',
  ADMITTED: 'green',
  REJECTED: 'amber',
  NOT_ADMITTED: 'amber',
};

export default function Applications() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? 'all');
  const [page, setPage] = useState(1);
  const perPage = 15;
  const { session } = useCurrentSession();

  const subjects = useQuery({
    queryKey: ['exam-subjects', session.data?.id],
    enabled: Boolean(session.data?.id),
    queryFn: async (): Promise<{ id: string; name: string }[]> => {
      const { data, error } = await supabase
        .from('exam_subjects')
        .select('id, name')
        .eq('session_id', session.data!.id)
        .order('sort_order');
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const [error, setError] = useState<string | null>(null);

  const apps = useQuery({
    queryKey: ['admin', 'applications'],
    queryFn: async (): Promise<Row[]> => {
      const { data, error: queryError } = await supabase
        .from('applications')
        .select(
          'id, application_no, exam_no, surname, first_name, email, proposed_class, status, outcome, submitted_at',
        )
        .order('submitted_at', { ascending: false })
        .limit(500);
      if (queryError) throw queryError;
      return (data ?? []) as Row[];
    },
  });

  const setApplicationStatus = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: string }) => {
      const { error: rpcError } = await supabase.rpc('admin_set_application_status', {
        p_id: id,
        p_status: next,
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'applications'] }),
    onError: (err: Error) => setError(err.message),
  });

  useEffect(() => {
    if (apps.isError) setError((apps.error as Error).message);
  }, [apps.isError, apps.error]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (apps.data ?? []).filter((row) => {
      const matchesStatus = status === 'all' || row.status === status;
      const matchesTerm =
        !term ||
        `${row.surname} ${row.first_name}`.toLowerCase().includes(term) ||
        row.application_no.toLowerCase().includes(term) ||
        row.email.toLowerCase().includes(term);
      return matchesStatus && matchesTerm;
    });
  }, [apps.data, search, status]);

  useEffect(() => {
    setPage(1);
  }, [search, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
  const visible = filtered.slice((page - 1) * perPage, page * perPage);

  function downloadScoreSheet() {
    const columns = subjects.data ?? [];
    const rows = filtered.map((row) => {
      const record: Record<string, string> = {
        'Application No': row.application_no,
        Candidate: `${row.surname} ${row.first_name}`,
        'Exam No': row.exam_no ?? '',
        Class: row.proposed_class,
      };
      for (const subject of columns) record[subject.name] = '';
      return record;
    });

    if (rows.length === 0) {
      setError('There are no applications to export yet.');
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(rows, {
      header: ['Application No', 'Candidate', 'Exam No', 'Class', ...columns.map((s) => s.name)],
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Scores');
    XLSX.writeFile(workbook, `cbt-master-score-sheet-${Date.now()}.xlsx`);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Applications</h1>
        <p className="mt-1 text-sm text-slate-500">
          {apps.data?.length ?? 0} total · review, filter and move candidates through the process.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search name, application number or email"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select
          className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="all">All statuses</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {value.replace('_', ' ')}
            </option>
          ))}
        </select>
        <Button variant="secondary" onClick={downloadScoreSheet}>
          <Download className="h-4 w-4" /> Score sheet
        </Button>
      </div>

      <Collapsible
        title={`Application list (${filtered.length})`}
        subtitle="Card view · expand to review candidates, change status, or open slips"
        defaultOpen={false}
      >
        {apps.isLoading ? (
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <Spinner /> Loading applications…
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-slate-500">No applications match.</p>
        ) : (
          <div className="space-y-4">
            <div data-testid="applications-card-grid" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((row) => (
                <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-slate-900">
                        {row.surname} {row.first_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">{row.email}</p>
                    </div>
                    <Badge tone={tone[row.status] ?? 'slate'}>{row.status.replace('_', ' ')}</Badge>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="font-semibold text-slate-400">Application</dt>
                      <dd className="mt-0.5 font-mono text-slate-700">{row.application_no}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-400">Exam no.</dt>
                      <dd className="mt-0.5 font-mono text-slate-700">{row.exam_no ?? '—'}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="font-semibold text-slate-400">Class</dt>
                      <dd className="mt-0.5 text-slate-700">{row.proposed_class}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      Status
                      <select
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
                        value={row.status}
                        onChange={(event) =>
                          setApplicationStatus.mutate({ id: row.id, next: event.target.value })
                        }
                      >
                        {STATUSES.map((value) => (
                          <option key={value} value={value}>
                            {value.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <Link
                        to={`/admin/applications/${row.id}`}
                        className="text-xs font-bold text-plum hover:underline"
                      >
                        View
                      </Link>
                      <Link
                        to={`/slip/${encodeURIComponent(row.application_no)}`}
                        className="text-xs font-bold text-plum hover:underline"
                      >
                        Slip
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
                <span>
                  Page {page} of {pageCount} · {filtered.length} applications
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
