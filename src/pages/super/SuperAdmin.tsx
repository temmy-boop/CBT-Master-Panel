import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileSearch,
  History,
  Layers,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/context';
import { Alert, Badge, Button, Card, Spinner } from '@/components/ui';
import {
  parseCataloguePaper,
  parsePaperRow,
  loadActivityLog,
  type CataloguePaper,
  type PaperRecord,
} from '@/lib/questionBankStore';
import {
  computeAttemptStats,
  computePaperQuestionStats,
  computeProfileStats,
  type ExamAttemptRowLite,
  type ProfileRowLite,
} from '@/lib/controlCentreStats';
import {
  ModuleLauncherGrid,
  RestrictedMetricsGrid,
} from '@/components/control-centre/ControlCentreParts';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';

interface Summary {
  applications: number;
  admitted: number;
  students: number;
  pins_sold: number;
  revenue: number;
}

interface SchoolsOverview {
  schools: number;
  active: number;
  expired: number;
  revenue: number;
  applications: number;
}

interface AuditLiteRow {
  id: number;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: string;
}

function naira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value);
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function SuperAdmin() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? '';
  const [localTick, setLocalTick] = useState(0);

  const summary = useQuery({
    queryKey: ['super-cc', 'summary'],
    queryFn: async (): Promise<Summary> => {
      const { data, error } = await supabase.rpc('super_summary');
      if (error) throw error;
      return data as Summary;
    },
  });

  const schoolsOverview = useQuery({
    queryKey: ['super-cc', 'schools-overview'],
    queryFn: async (): Promise<SchoolsOverview> => {
      const { data, error } = await supabase.rpc('super_schools_overview');
      if (error) throw error;
      return data as SchoolsOverview;
    },
  });

  const plansQuery = useQuery({
    queryKey: ['super-cc', 'plans'],
    queryFn: async (): Promise<{ id: string; is_active: boolean }[]> => {
      const { data, error } = await supabase.from('subscription_plans').select('id, is_active');
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; is_active: boolean }[];
    },
  });

  const directQuery = useQuery({
    queryKey: ['super-cc', 'direct-exams'],
    queryFn: async (): Promise<PaperRecord[]> => {
      const { data, error } = await supabase
        .from('exams')
        .select(
          'id, title, subject, purpose, year, job_opening_id, class_level, duration, total_marks, pass_mark, questions, status, session_id, created_at, updated_at',
        )
        .order('created_at', { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);
      const out: PaperRecord[] = [];
      for (const row of (data ?? []) as unknown[]) {
        const parsed = parsePaperRow(row);
        if (parsed) out.push(parsed);
      }
      return out;
    },
  });

  const catalogueQuery = useQuery({
    queryKey: ['super-cc', 'catalogue'],
    queryFn: async (): Promise<CataloguePaper[]> => {
      const { data, error } = await supabase.rpc('practice_tests');
      if (error) throw new Error(error.message);
      const out: CataloguePaper[] = [];
      for (const row of (data ?? []) as unknown[]) {
        const parsed = parseCataloguePaper(row);
        if (parsed) out.push(parsed);
      }
      return out;
    },
  });

  const attemptsQuery = useQuery({
    queryKey: ['super-cc', 'exam-attempts'],
    queryFn: async (): Promise<{ rows: ExamAttemptRowLite[]; exactCount: number }> => {
      const { data, error, count } = await supabase
        .from('exam_attempts')
        .select('id, exam_id, profile_id, status, score, total, started_at, submitted_at', { count: 'exact' })
        .order('started_at', { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as ExamAttemptRowLite[];
      return { rows, exactCount: count ?? rows.length };
    },
  });

  const profilesQuery = useQuery({
    queryKey: ['super-cc', 'profiles'],
    queryFn: async (): Promise<ProfileRowLite[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, role, is_active')
        .limit(5000);
      if (error) throw new Error(error.message);
      return (data ?? []) as ProfileRowLite[];
    },
  });

  const auditQuery = useQuery({
    queryKey: ['super-cc', 'audit-safe'],
    queryFn: async (): Promise<AuditLiteRow[]> => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('id, actor_role, action, entity, entity_id, created_at')
        .order('created_at', { ascending: false })
        .limit(8);
      if (error) throw new Error(error.message);
      return (data ?? []) as AuditLiteRow[];
    },
  });

  const paperStats = useMemo(
    () => computePaperQuestionStats(directQuery.data ?? [], catalogueQuery.data ?? []),
    [directQuery.data, catalogueQuery.data],
  );
  const attemptStats = useMemo(
    () => computeAttemptStats(attemptsQuery.data?.rows ?? []),
    [attemptsQuery.data],
  );
  const profileStats = useMemo(
    () => computeProfileStats(profilesQuery.data ?? []),
    [profilesQuery.data],
  );

  const localActivity = useMemo(
    () => (userId ? loadActivityLog(userId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, localTick],
  );
  const deviceImports = useMemo(
    () => localActivity.filter((a) => a.kind === 'import'),
    [localActivity],
  );

  const isRefreshing =
    directQuery.isFetching ||
    catalogueQuery.isFetching ||
    attemptsQuery.isFetching ||
    profilesQuery.isFetching ||
    summary.isFetching ||
    schoolsOverview.isFetching ||
    auditQuery.isFetching;

  function refreshAll() {
    void queryClient.refetchQueries({ queryKey: ['super-cc'] });
    setLocalTick((t) => t + 1);
  }

  const loadError =
    directQuery.error ??
    catalogueQuery.error ??
    attemptsQuery.error ??
    profilesQuery.error ??
    summary.error ??
    schoolsOverview.error;

  return (
    <div className="mx-auto max-w-7xl space-y-7">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
            <ShieldCheck className="h-4 w-4 text-plum" /> Software owner · Super Admin
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-plum sm:text-3xl">Control Centre</h1>
          <p className="mt-1 text-sm text-slate-500">
            Live examination, question-bank, user and governance telemetry from every source this database exposes — and clear flags where RLS blocks a metric.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {STAGE0_APPROVED && (
            <Link
              to="/admin/migration"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <Layers className="h-4 w-4" /> Stage 1 readiness
            </Link>
          )}
          <Button type="button" variant="secondary" onClick={refreshAll} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} /> Refresh all
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert tone="warning" title="Some Control Centre sources could not be loaded">
          {(loadError as Error).message}. Cards for failed sources show “—” rather than a fabricated zero.
        </Alert>
      )}

      {/* Module launcher — primary navigation hub */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-slate-900">Management modules</h2>
            <p className="text-xs text-slate-500">
              Every shortcut below is verified reachable by your SUPER_ADMIN role — deep links open the exact tab.
            </p>
          </div>
        </div>
        <ModuleLauncherGrid role="SUPER_ADMIN" />
      </section>

      {/* Examination & Question Bank overview */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Phase 11 · Examination &amp; question bank</p>
            <h2 className="text-lg font-black text-slate-900">Question bank health &amp; governance</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin/question-bank"
              className="inline-flex items-center gap-1 rounded-lg bg-plum/5 px-3 py-2 text-xs font-bold text-plum hover:bg-plum/10"
            >
              <Database className="h-3.5 w-3.5" /> Open Question Bank
            </Link>
            <Link
              to="/admin/question-bank?tab=import"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Import wizard
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" data-testid="qbank-kpis">
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Published bank papers</p>
            <p className="mt-1 text-2xl font-black text-plum">
              {catalogueQuery.isLoading ? '…' : catalogueQuery.isError ? '—' : paperStats.cataloguePapers}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">From live <code className="font-mono">practice_tests()</code></p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Published catalogue questions</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {catalogueQuery.isLoading ? '…' : catalogueQuery.isError ? '—' : paperStats.catalogueQuestions}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Across published papers</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Directly readable papers</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {directQuery.isLoading ? '…' : directQuery.isError ? '—' : paperStats.readablePapers}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{paperStats.readablePublished} published · {paperStats.readableNotPublished} draft/other</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Bank questions (readable)</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {directQuery.isLoading ? '…' : directQuery.isError ? '—' : paperStats.bankQuestions}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Full question payloads visible to you</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Human-verified questions</p>
            <p className="mt-1 text-2xl font-black text-emerald-700">
              {directQuery.isLoading ? '…' : directQuery.isError ? '—' : paperStats.governance.verified}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{paperStats.governance.pendingApproval} classified awaiting review</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Missing provenance</p>
            <p className="mt-1 text-2xl font-black text-amber-700">
              {directQuery.isLoading ? '…' : directQuery.isError ? '—' : paperStats.missingSourceType}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Legacy / unclassified sourceType</p>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Questions by examination body */}
          <Card className="space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Examination bodies</p>
                <h3 className="text-sm font-black text-slate-900">Readable bank papers by category</h3>
              </div>
              <Badge tone="slate">Dynamic from data</Badge>
            </div>
            {directQuery.isLoading ? (
              <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading…</p>
            ) : paperStats.byCategory.length === 0 ? (
              <p className="text-xs text-slate-500">No directly readable bank papers returned.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2" data-testid="body-breakdown">
                {paperStats.byCategory.map((row) => (
                  <div key={row.code} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <p className="truncate text-xs font-bold text-slate-800" title={row.label}>{row.label}</p>
                    <p className="mt-1 text-lg font-black text-plum">{row.papers} <span className="text-xs font-semibold text-slate-500">papers</span></p>
                    <p className="text-[11px] text-slate-500">{row.questions} questions</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Questions by subject */}
          <Card className="space-y-3 p-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Subject spread</p>
              <h3 className="text-sm font-black text-slate-900">Bank questions by paper subject</h3>
            </div>
            {directQuery.isLoading ? (
              <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading…</p>
            ) : paperStats.bySubject.length === 0 ? (
              <p className="text-xs text-slate-500">No subject data available.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {paperStats.bySubject.map((row) => (
                  <div key={row.subject} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800" title={row.subject}>{row.subject}</p>
                      <p className="text-[11px] text-slate-400">{row.papers} paper{row.papers === 1 ? '' : 's'}</p>
                    </div>
                    <span className="shrink-0 font-black text-plum">{row.questions} q</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Provenance / review / licensing / topic coverage */}
          <Card className="space-y-3 p-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Governance gates</p>
              <h3 className="text-sm font-black text-slate-900">Review, licence &amp; metadata</h3>
            </div>
            <div className="space-y-2 text-xs">
              {[
                { label: 'Classified sourceType', value: paperStats.withSourceType, tone: 'blue' as const },
                { label: 'Legacy / unclassified provenance', value: paperStats.missingSourceType, tone: 'amber' as const },
                { label: 'AI-assisted drafts flagged', value: paperStats.governance.aiDrafts, tone: paperStats.governance.aiDrafts > 0 ? ('red' as const) : ('slate' as const) },
                { label: 'Licence gate cleared (incl. legacy)', value: paperStats.licenseCleared, tone: 'green' as const },
                { label: 'Blocked by licence gate', value: paperStats.licenseNotCleared, tone: paperStats.licenseNotCleared > 0 ? ('red' as const) : ('slate' as const) },
                { label: 'Has written explanation', value: paperStats.withExplanation, tone: 'slate' as const },
                { label: 'Missing topic tag', value: paperStats.governance.missingTopic, tone: 'amber' as const },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">{row.label}</span>
                  <Badge tone={row.tone}>{directQuery.isLoading ? '…' : row.value}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      {/* Attempts, accounts & institutions */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Admission/recruitment attempts */}
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Official CBT attempts</p>
              <h3 className="text-sm font-black text-slate-900">Admission / recruitment sittings</h3>
            </div>
            <ClipboardCheck className="h-5 w-5 text-plum" />
          </div>
          {attemptsQuery.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading…</p>
          ) : attemptsQuery.isError ? (
            <p className="text-xs text-rose-600">Unavailable: {(attemptsQuery.error as Error).message}</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-slate-900">{attemptStats.visibleTotal}</p>
                  <p className="text-[10px] font-semibold text-slate-500">Visible attempts</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-emerald-700">{attemptStats.submitted}</p>
                  <p className="text-[10px] font-semibold text-slate-500">Submitted</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-amber-700">{attemptStats.inProgress}</p>
                  <p className="text-[10px] font-semibold text-slate-500">In progress</p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-plum/5 px-3 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">Mean score across submitted attempts</span>
                <span className="font-black text-plum">{attemptStats.meanScorePct === null ? '—' : `${attemptStats.meanScorePct}%`}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                {attemptStats.distinctCandidates} distinct candidate{attemptStats.distinctCandidates === 1 ? '' : 's'} in visible <code className="font-mono">exam_attempts</code> rows (SUPER_ADMIN RLS scope). Practice CBT attempts are stored separately in <code className="font-mono">practice_attempts</code> and are restricted below.
              </p>
            </>
          )}
        </Card>

        {/* Users */}
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">User accounts</p>
              <h3 className="text-sm font-black text-slate-900">Profiles visible to SUPER_ADMIN</h3>
            </div>
            <Users className="h-5 w-5 text-plum" />
          </div>
          {profilesQuery.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading…</p>
          ) : profilesQuery.isError ? (
            <p className="text-xs text-rose-600">Unavailable: {(profilesQuery.error as Error).message}</p>
          ) : (
            <>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
                <span className="text-slate-600">Total profiles / active</span>
                <span className="font-black text-slate-900">{profileStats.visibleTotal} / <span className="text-emerald-700">{profileStats.activeCount}</span></span>
              </div>
              <div className="space-y-2">
                {profileStats.byRole.map((r) => (
                  <div key={r.role} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs">
                    <span className="font-medium text-slate-700">{r.label}</span>
                    <Badge tone="slate">{r.count}</Badge>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        {/* Institutions & subscriptions */}
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Multi-tenant SaaS</p>
              <h3 className="text-sm font-black text-slate-900">Institutions &amp; plans</h3>
            </div>
            <Building2 className="h-5 w-5 text-plum" />
          </div>
          {schoolsOverview.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading…</p>
          ) : schoolsOverview.isError ? (
            <p className="text-xs text-rose-600">Unavailable: {(schoolsOverview.error as Error).message}</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-slate-900">{schoolsOverview.data?.schools ?? 0}</p>
                  <p className="text-[10px] font-semibold text-slate-500">Schools</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-emerald-700">{schoolsOverview.data?.active ?? 0}</p>
                  <p className="text-[10px] font-semibold text-slate-500">Active</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xl font-black text-amber-700">{schoolsOverview.data?.expired ?? 0}</p>
                  <p className="text-[10px] font-semibold text-slate-500">Expired sub.</p>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">Active subscription plans</span>
                  <span className="font-black text-slate-900">
                    {plansQuery.isLoading ? '…' : plansQuery.data?.filter((p) => p.is_active).length ?? '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">School subscription payments (school_subscriptions)</span>
                  <span className="font-black text-emerald-700">{naira(schoolsOverview.data?.revenue ?? 0)}</span>
                </div>
              </div>
            </>
          )}
        </Card>
      </section>

      {/* Revenue & admissions summary — existing super_summary preserved and clearly labelled */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-slate-900">Admissions &amp; admission-PIN summary</h2>
            <p className="text-xs text-slate-500">From <code className="font-mono">super_summary()</code> — admission PIN orders only, excluding practice PIN orders.</p>
          </div>
          <Badge tone="blue">Live RPC</Badge>
        </div>
        {summary.isLoading ? (
          <div className="flex items-center gap-3 text-sm text-slate-500"><Spinner /> Loading summary…</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Applications', value: summary.data?.applications ?? 0 },
              { label: 'Admitted', value: summary.data?.admitted ?? 0 },
              { label: 'Students', value: summary.data?.students ?? 0 },
              { label: 'Admission PINs sold', value: summary.data?.pins_sold ?? 0 },
              { label: 'Admission PIN revenue', value: naira(summary.data?.revenue ?? 0) },
            ].map((card) => (
              <Card key={card.label} className="min-w-0 p-3.5">
                <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-400" title={card.label}>
                  {card.label}
                </p>
                <p className="mt-1 truncate text-xl font-black tabular-nums text-slate-900">{card.value}</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Restricted metrics — honest Stage 1 / RLS notices, never fake zeros */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LockKeyhole className="h-4 w-4 text-amber-600" />
            <h2 className="text-lg font-black text-slate-900">Metrics restricted by the current database</h2>
          </div>
          {STAGE0_APPROVED && (
            <Link to="/admin/migration" className="text-xs font-bold text-plum hover:underline">
              Review Stage 1 gates →
            </Link>
          )}
        </div>
        <p className="text-xs text-slate-500">
          These figures are intentionally <strong>not</strong> displayed as 0 or ₦0. Current RLS policies hide their tables or audit triggers from clients; each card states the exact additive change that unlocks it.
        </p>
        <RestrictedMetricsGrid />
      </section>

      {/* Audit & device-local import activity */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Server audit trail (safe columns only)</p>
              <h3 className="text-sm font-black text-slate-900">Latest audit events</h3>
            </div>
            <Link to="/admin/audit" className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline">
              Full audit log <FileSearch className="h-3.5 w-3.5" />
            </Link>
          </div>
          {auditQuery.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500"><Spinner /> Loading audit…</p>
          ) : auditQuery.isError ? (
            <Alert tone="warning">{(auditQuery.error as Error).message}</Alert>
          ) : (auditQuery.data ?? []).length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600">No audit rows returned. Audit triggers currently cover applications, students, payments, sessions, pins and letters.</p>
          ) : (
            <div className="space-y-2">
              {(auditQuery.data ?? []).map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800">
                      {row.action} <span className="text-slate-400">on</span> {row.entity}
                    </p>
                    <p className="text-[11px] text-slate-400">Role: {row.actor_role ?? '—'} · {fmtDate(row.created_at)}</p>
                  </div>
                  <Badge tone="slate">{row.entity}</Badge>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-slate-400">Raw before/after payloads are deliberately not loaded into this dashboard.</p>
        </Card>

        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">This browser only · not a server log</p>
              <h3 className="text-sm font-black text-slate-900">Question Bank activity on this device</h3>
            </div>
            <History className="h-5 w-5 text-slate-400" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-black text-slate-900">{localActivity.length}</p>
              <p className="text-[11px] text-slate-500">Recent local actions</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-black text-plum">{deviceImports.length}</p>
              <p className="text-[11px] text-slate-500">Import batches (this browser)</p>
            </div>
          </div>
          {localActivity.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              No Question Bank actions recorded by this browser yet.
            </p>
          ) : (
            <div className="space-y-2">
              {localActivity.slice(0, 5).map((entry) => (
                <div key={entry.id} className="rounded-xl border border-slate-100 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={entry.kind === 'import' ? 'blue' : 'slate'}>{entry.kind}</Badge>
                    <span className="text-[11px] text-slate-400">{fmtDate(entry.at)}</span>
                  </div>
                  <p className="mt-1 text-slate-700">{entry.summary}</p>
                </div>
              ))}
            </div>
          )}
          <Link
            to="/admin/question-bank?tab=activity"
            className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline"
          >
            Open Question Bank activity tab →
          </Link>
        </Card>
      </section>

      {/* Quick health strip */}
      <Card className="flex flex-col gap-3 bg-plum/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 text-xs text-slate-600">
          {paperStats.licenseNotCleared === 0 && paperStats.governance.aiDrafts === 0 ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          )}
          <p>
            <strong className="text-slate-800">Publication rule:</strong> imported or AI-assisted questions stay Draft until a named reviewer marks them verified and their licence gate passes. Candidates never receive <code className="font-mono">correctOption</code>, explanations or provenance during paid or official exams.
          </p>
        </div>
      </Card>
    </div>
  );
}
