import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useProfile } from '@/auth/useProfile';
import { Alert, Collapsible, Spinner } from '@/components/ui';

interface AuditRow {
  id: number;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: string;
}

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

  const groups = useMemo(() => {
    const map = new Map<string, AuditRow[]>();
    for (const row of logs.data ?? []) {
      const key = dayKey(row.created_at);
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [logs.data]);

  return (
    <div className="mx-auto max-w-5xl space-y-3">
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

      {logs.isLoading ? (
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          <Spinner /> Loading…
        </div>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No audit entries yet.
        </p>
      ) : (
        groups.map(([day, rows], index) => (
          <Collapsible
            key={day}
            title={dayLabel(day)}
            subtitle={`${rows.length} change${rows.length === 1 ? '' : 's'}`}
            defaultOpen={index === 0}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-bold">Time</th>
                    <th className="py-2 pr-4 font-bold">Actor</th>
                    <th className="py-2 pr-4 font-bold">Action</th>
                    <th className="py-2 font-bold">Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap py-2 pr-4 text-slate-500">
                        {new Date(row.created_at).toLocaleTimeString()}
                      </td>
                      <td className="py-2 pr-4 font-medium text-slate-700">
                        {row.actor_role ?? 'system'}
                      </td>
                      <td className="py-2 pr-4 font-mono text-xs uppercase text-slate-600">
                        {row.action}
                      </td>
                      <td className="py-2 text-slate-600">
                        {row.entity}
                        {row.entity_id ? (
                          <span className="ml-2 font-mono text-xs text-slate-400">
                            {row.entity_id.slice(0, 8)}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Collapsible>
        ))
      )}
    </div>
  );
}
