import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useProfile } from '@/auth/useProfile';
import { Alert, Badge, Collapsible, Input, Spinner } from '@/components/ui';

interface AuditRow {
  id: number;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: string;
}

const PAGE_SIZE = 9;

function dayKey(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function dayLabel(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function Audit() {
  const profile = useProfile();
  const role = profile.data?.role ?? null;
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const logs = useQuery({
    queryKey: ['audit', 'recent'],
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('id, actor_role, action, entity, entity_id, created_at')
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (logs.data ?? []).filter((row) => {
      if (!needle) return true;
      return (
        row.action.toLowerCase().includes(needle) ||
        row.entity.toLowerCase().includes(needle) ||
        (row.actor_role ?? 'system').toLowerCase().includes(needle) ||
        String(row.id).includes(needle)
      );
    });
  }, [logs.data, search]);

  const groups = useMemo(() => {
    const map = new Map<string, AuditRow[]>();
    for (const row of filtered) {
      const key = dayKey(row.created_at);
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filtered]);

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div className="mb-3">
        <h1 className="text-2xl font-black tracking-tight text-plum">Audit log</h1>
        <p className="mt-1 text-sm text-slate-500">
          A record of changes made through the portal.
        </p>
      </div>

      {role && role !== 'SUPER_ADMIN' && (
        <Alert tone="info" title="Row-level security limits audit visibility to SUPER_ADMIN">
          Under the current live database policy (<code className="font-mono">audit_logs</code> SELECT is restricted to{' '}
          <code className="font-mono">SUPER_ADMIN</code>), an empty list below is a permission boundary — not proof that zero activity occurred.
          Question Bank edits are also not yet covered by server audit triggers; see “Recent activity (this browser)” inside Question Bank for local device logs.
        </Alert>
      )}

      {logs.isError && (
        <Alert tone="error" title="Could not load the audit log">
          {(logs.error as Error).message}
        </Alert>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
        <Input
          className="pl-9"
          placeholder="Search action, entity or actor…"
          aria-label="Search audit entries"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE_SIZE); }}
        />
      </div>

      {logs.isLoading ? (
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          <Spinner /> Loading…
        </div>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          {(logs.data ?? []).length === 0
            ? 'No audit entries visible to your role.'
            : 'No audit entries match this search.'}
        </p>
      ) : (
        groups.map(([day, rows], index) => {
          const shown = rows.slice(0, visibleCount);
          return (
            <Collapsible
              key={day}
              title={dayLabel(day)}
              subtitle={`${rows.length} change${rows.length === 1 ? '' : 's'}`}
              defaultOpen={index === 0}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="audit-card-grid">
                  {shown.map((row) => (
                    <article
                      key={row.id}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <Badge tone="blue">{row.action}</Badge>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {new Date(row.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-3 text-sm font-black text-slate-900">{row.entity}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Actor: <span className="font-semibold">{row.actor_role ?? 'system'}</span>
                        {row.entity_id ? (
                          <span className="ml-2 font-mono text-[11px] text-slate-400">
                            #{row.entity_id.slice(0, 8)}
                          </span>
                        ) : null}
                      </p>
                    </article>
                  ))}
                </div>
                {rows.length > shown.length && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                      className="text-xs font-bold text-plum hover:underline"
                    >
                      Show {Math.min(PAGE_SIZE, rows.length - shown.length)} more ({shown.length} of {rows.length})
                    </button>
                  </div>
                )}
              </div>
            </Collapsible>
          );
        })
      )}
    </div>
  );
}
