import { Link } from 'react-router-dom';
import { ArrowUpRight, LockKeyhole } from 'lucide-react';
import { buildModuleLauncher, RESTRICTED_METRICS } from '@/lib/controlCentreStats';
import { Badge, Card } from '@/components/ui';
import type { UserRole } from '@/types/database';

export function ModuleLauncherGrid({
  role,
  filterGroups,
}: {
  role: UserRole | null;
  filterGroups?: readonly string[];
}) {
  const modules = buildModuleLauncher(role).filter(
    (m) => !filterGroups || filterGroups.includes(m.group),
  );

  if (modules.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="module-launcher-grid">
      {modules.map((m) => {
        const Icon = m.icon;
        return (
          <Link
            key={m.to}
            to={m.to}
            className="group block rounded-2xl focus-visible:ring-2 focus-visible:ring-plum/40"
          >
            <Card className="flex h-full flex-col justify-between gap-3 border-slate-200 p-4 transition-all group-hover:-translate-y-0.5 group-hover:border-plum/30 group-hover:shadow-md">
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-plum/10 text-plum transition-colors group-hover:bg-plum group-hover:text-white">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    {m.group}
                  </span>
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900">{m.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{m.description}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-plum">
                Open module <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}

export function RestrictedMetricsGrid({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={compact ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4'}
      data-testid="restricted-metrics-grid"
    >
      {RESTRICTED_METRICS.map((m) => (
        <div
          key={m.key}
          className="flex flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4"
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200/80 text-slate-600">
                <LockKeyhole className="h-4 w-4" />
              </span>
              <Badge tone="amber">Not exposed by DB</Badge>
            </div>
            <p className="mt-3 text-xs font-bold leading-snug text-slate-800">{m.title}</p>
            {!compact && <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{m.reason}</p>}
          </div>
          <p className="mt-3 text-[11px] font-semibold leading-relaxed text-slate-600">
            To unlock: {m.unblockedBy}
          </p>
        </div>
      ))}
    </div>
  );
}
