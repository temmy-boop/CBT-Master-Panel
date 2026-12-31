import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Badge, Button, Collapsible, Input, Spinner } from '@/components/ui';

interface LogRow {
  id: string;
  channel: string;
  recipient: string;
  template: string;
  status: string;
  error: string | null;
  created_at: string;
}

const tone: Record<string, 'green' | 'amber' | 'slate'> = {
  SENT: 'green',
  FAILED: 'amber',
  SKIPPED: 'slate',
  QUEUED: 'slate',
};

const PAGE_SIZE = 9;

export default function Notifications() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const logs = useQuery({
    queryKey: ['admin', 'message-log'],
    queryFn: async (): Promise<LogRow[]> => {
      const { data, error } = await supabase
        .from('message_log')
        .select('id, channel, recipient, template, status, error, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as LogRow[];
    },
  });

  const filtered = useMemo(() => {
    const all = logs.data ?? [];
    const needle = search.trim().toLowerCase();
    return all.filter((row) => {
      if (status !== 'all' && row.status !== status) return false;
      if (!needle) return true;
      return (
        (row.recipient ?? '').toLowerCase().includes(needle) ||
        (row.template ?? '').toLowerCase().includes(needle) ||
        (row.channel ?? '').toLowerCase().includes(needle)
      );
    });
  }, [logs.data, search, status]);
  const visible = filtered.slice(0, visibleCount);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Notifications</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every email and WhatsApp attempt, including skipped sends.
        </p>
      </div>

      {logs.isError && <Alert tone="error">{(logs.error as Error).message}</Alert>}

      <Collapsible
        title={`Notification history (${(logs.data ?? []).length})`}
        subtitle="Card grid · expand to browse or collapse to keep the page short"
        defaultOpen={false}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="Search recipient, channel or template…"
                aria-label="Search notifications"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE_SIZE); }}
              />
            </div>
            <select
              className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setVisibleCount(PAGE_SIZE); }}
              aria-label="Filter notifications by status"
            >
              <option value="all">All statuses</option>
              <option value="SENT">SENT</option>
              <option value="FAILED">FAILED</option>
              <option value="SKIPPED">SKIPPED</option>
              <option value="QUEUED">QUEUED</option>
            </select>
            <span className="text-xs font-semibold text-slate-500">
              Showing {visible.length} of {filtered.length}
            </span>
          </div>

          {logs.isLoading ? (
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-6 text-sm text-slate-500">
              <Spinner /> Loading…
            </div>
          ) : filtered.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
              {(logs.data ?? []).length === 0
                ? 'No notification entries visible to your role.'
                : 'No notification entries match this filter.'}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="notification-card-grid">
                {visible.map((row) => (
                  <article
                    key={row.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-plum/40 hover:shadow-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge tone={tone[row.status] ?? 'slate'}>{row.status}</Badge>
                      <span className="text-[11px] font-semibold text-slate-400">{row.channel}</span>
                    </div>
                    <h2 className="mt-3 truncate text-sm font-black text-slate-900" title={row.recipient}>
                      {row.recipient}
                    </h2>
                    <p className="mt-1 font-mono text-xs text-slate-500">{row.template}</p>
                    {row.error && <p className="mt-2 text-[11px] leading-relaxed text-rose-600">{row.error}</p>}
                    <div className="mt-auto border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                      {new Date(row.created_at).toLocaleString()}
                    </div>
                  </article>
                ))}
              </div>
              {filtered.length > visible.length && (
                <div className="text-center">
                  <Button variant="secondary" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                    Show {Math.min(PAGE_SIZE, filtered.length - visible.length)} more ({visible.length} of {filtered.length})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Collapsible>
    </div>
  );
}
