import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useCurrentSession } from '@/hooks/usePortal';
import { Button, Card, Spinner } from '@/components/ui';

interface AppRow {
  application_no: string;
  surname: string;
  first_name: string;
  status: string;
  outcome: string;
  total_score: number | null;
  proposed_class: string;
}

interface PinRow {
  status: string;
  amount: number;
}

function Bar({ label, value, total, tone }: { label: string; value: number; total: number; tone: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-600">{label}</span>
        <span className="tabular-nums text-slate-400">
          {value} · {pct}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function Reports() {
  const { session } = useCurrentSession();
  const sessionId = session.data?.id;

  const apps = useQuery({
    queryKey: ['reports', 'apps', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async (): Promise<AppRow[]> => {
      const { data, error } = await supabase
        .from('applications')
        .select('application_no, surname, first_name, status, outcome, total_score, proposed_class')
        .eq('session_id', sessionId)
        .order('application_no');
      if (error) throw error;
      return (data ?? []) as AppRow[];
    },
  });

  const pins = useQuery({
    queryKey: ['reports', 'pins'],
    queryFn: async (): Promise<PinRow[]> => {
      const { data, error } = await supabase.from('pin_orders').select('status, amount');
      if (error) throw error;
      return (data ?? []) as PinRow[];
    },
  });

  const sittingRows = useQuery({
    queryKey: ['reports', 'sittings', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exam_sittings')
        .select('id, name')
        .eq('session_id', sessionId);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const attendance = useQuery({
    queryKey: ['reports', 'attendance'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exam_attendance')
        .select('sitting_id, present');
      if (error) throw error;
      return (data ?? []) as { sitting_id: string; present: boolean }[];
    },
  });

  const students = useQuery({
    queryKey: ['reports', 'students'],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('students')
        .select('*', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });

  const stats = useMemo(() => {
    const list = apps.data ?? [];
    const byStatus: Record<string, number> = {};
    const byOutcome: Record<string, number> = {};
    for (const row of list) {
      byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
      byOutcome[row.outcome] = (byOutcome[row.outcome] ?? 0) + 1;
    }

    const buckets = [
      { label: '0–49', min: 0, max: 49 },
      { label: '50–99', min: 50, max: 99 },
      { label: '100–149', min: 100, max: 149 },
      { label: '150–199', min: 150, max: 199 },
      { label: '200+', min: 200, max: 10000 },
    ].map((bucket) => ({
      ...bucket,
      count: list.filter(
        (row) =>
          row.total_score !== null &&
          row.total_score >= bucket.min &&
          row.total_score <= bucket.max,
      ).length,
    }));

    const paidPins = (pins.data ?? []).filter((row) => row.status === 'PAID');
    const revenue = paidPins.reduce((sum, row) => sum + Number(row.amount), 0);

    return { list, byStatus, byOutcome, buckets, paidPins, revenue };
  }, [apps.data, pins.data]);

  function exportCsv() {
    const header = 'Application No,Surname,First Name,Class,Status,Outcome,Total\n';
    const body = stats.list
      .map((row) =>
        [
          row.application_no,
          row.surname,
          row.first_name,
          row.proposed_class,
          row.status,
          row.outcome,
          row.total_score ?? '',
        ]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cbt-master-applications-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (apps.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Building report…
      </div>
    );
  }

  const total = stats.list.length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-plum">Reports</h1>
          <p className="mt-1 text-sm text-slate-500">{session.data?.name} admission cycle.</p>
        </div>
        <Button variant="secondary" onClick={exportCsv}>
          <Download className="h-4 w-4" /> Export applications (CSV)
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Applications', value: total },
          { label: 'PINs sold', value: stats.paidPins.length },
          {
            label: 'PIN revenue',
            value: new Intl.NumberFormat('en-NG', {
              style: 'currency',
              currency: 'NGN',
              maximumFractionDigits: 0,
            }).format(stats.revenue),
          },
          { label: 'Students', value: students.data ?? 0 },
        ].map((card) => (
          <Card key={card.label} className="p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">{card.label}</p>
            <p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{card.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Applications by status</h2>
          {Object.entries(stats.byStatus).length === 0 && (
            <p className="text-sm text-slate-500">No applications yet.</p>
          )}
          {Object.entries(stats.byStatus).map(([status, count]) => (
            <Bar
              key={status}
              label={status.replace('_', ' ')}
              value={count}
              total={total}
              tone="bg-plum"
            />
          ))}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Outcomes</h2>
          {Object.entries(stats.byOutcome).map(([outcome, count]) => (
            <Bar
              key={outcome}
              label={outcome.replace('_', ' ')}
              value={count}
              total={total}
              tone={outcome === 'SUCCESSFUL' ? 'bg-emerald-500' : outcome === 'PENDING' ? 'bg-slate-300' : 'bg-amber-500'}
            />
          ))}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Score distribution</h2>
          {stats.buckets.every((bucket) => bucket.count === 0) ? (
            <p className="text-sm text-slate-500">No scores entered yet.</p>
          ) : (
            stats.buckets.map((bucket) => (
              <Bar
                key={bucket.label}
                label={bucket.label}
                value={bucket.count}
                total={total}
                tone="bg-gold-dark"
              />
            ))
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Attendance</h2>
          {(sittingRows.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No sittings scheduled.</p>
          ) : (
            (sittingRows.data ?? []).map((sitting) => {
              const rows = (attendance.data ?? []).filter((row) => row.sitting_id === sitting.id);
              const present = rows.filter((row) => row.present).length;
              return (
                <Bar
                  key={sitting.id}
                  label={sitting.name}
                  value={present}
                  total={rows.length || 1}
                  tone="bg-blue-500"
                />
              );
            })
          )}
        </Card>
      </div>
    </div>
  );
}
