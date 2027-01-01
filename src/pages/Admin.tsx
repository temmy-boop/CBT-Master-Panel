import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ClipboardList, CreditCard, Database, LockKeyhole, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useProfile } from '@/auth/useProfile';
import { ADMIN_ROLES, EXAM_MANAGER_ROLES, canAccess } from '@/auth/role';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';
import { Alert, Badge, Card } from '@/components/ui';
import {
  parseCataloguePaper,
  parsePaperRow,
  type CataloguePaper,
  type PaperRecord,
} from '@/lib/questionBankStore';
import {
  computeAttemptStats,
  computePaperQuestionStats,
  type ExamAttemptRowLite,
} from '@/lib/controlCentreStats';
import {
  ModuleLauncherGrid,
  RestrictedMetricsGrid,
} from '@/components/control-centre/ControlCentreParts';

function Stat({
  label,
  value,
  icon: Icon,
  tone,
  to,
}: {
  label: string;
  value: number | string | undefined;
  icon: typeof Users;
  tone: string;
  to?: string;
}) {
  const card = (
    <Card
      className={`p-4 sm:p-5 ${
        to
          ? 'cursor-pointer transition-all hover:-translate-y-0.5 hover:border-plum/30 hover:shadow-md'
          : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-400 sm:text-xs">
            {label}
          </p>
          <p className="mt-1 text-2xl font-black tabular-nums text-slate-900 sm:mt-2 sm:text-3xl">
            {value === undefined ? '—' : value}
          </p>
        </div>
        <span
          className={`hidden h-10 w-10 items-center justify-center rounded-xl sm:flex ${tone}`}
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>
    </Card>
  );

  if (!to) return card;
  return (
    <Link
      to={to}
      className="block rounded-2xl focus-visible:ring-2 focus-visible:ring-plum/40"
      aria-label={`Open ${label}`}
    >
      {card}
    </Link>
  );
}

export default function Admin() {
  const profile = useProfile();
  const role = profile.data?.role ?? null;
  const canManageBank = canAccess(role, EXAM_MANAGER_ROLES);

  const stats = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => {
      const [applications, admitted, paidPins, students] = await Promise.all([
        supabase.from('applications').select('*', { count: 'exact', head: true }),
        supabase
          .from('applications')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'ADMITTED'),
        supabase
          .from('pin_orders')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'PAID'),
        supabase.from('students').select('*', { count: 'exact', head: true }),
      ]);

      const firstError = applications.error ?? admitted.error ?? paidPins.error ?? students.error;
      if (firstError) throw firstError;

      return {
        applications: applications.count ?? 0,
        admitted: admitted.count ?? 0,
        paidPins: paidPins.count ?? 0,
        students: students.count ?? 0,
      };
    },
  });

  const catalogueQuery = useQuery({
    queryKey: ['admin', 'cbt-catalogue'],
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

  const directExamsQuery = useQuery({
    queryKey: ['admin', 'cbt-direct-exams'],
    queryFn: async (): Promise<{ papers: PaperRecord[]; exactCount: number }> => {
      const { data, error, count } = await supabase
        .from('exams')
        .select(
          'id, title, subject, purpose, year, job_opening_id, class_level, duration, total_marks, pass_mark, questions, status, session_id, created_at, updated_at',
          { count: 'exact' },
        )
        .order('created_at', { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);
      const papers: PaperRecord[] = [];
      for (const row of (data ?? []) as unknown[]) {
        const parsed = parsePaperRow(row);
        if (parsed) papers.push(parsed);
      }
      return { papers, exactCount: count ?? papers.length };
    },
  });

  const attemptsQuery = useQuery({
    queryKey: ['admin', 'cbt-visible-attempts'],
    queryFn: async (): Promise<ExamAttemptRowLite[]> => {
      const { data, error } = await supabase
        .from('exam_attempts')
        .select('id, exam_id, profile_id, status, score, total, started_at, submitted_at')
        .order('started_at', { ascending: false })
        .limit(2000);
      if (error) throw new Error(error.message);
      return (data ?? []) as ExamAttemptRowLite[];
    },
  });

  const paperStats = useMemo(
    () => computePaperQuestionStats(directExamsQuery.data?.papers ?? [], catalogueQuery.data ?? []),
    [directExamsQuery.data, catalogueQuery.data],
  );
  const directQuestionCount = useMemo(
    () => (directExamsQuery.data?.papers ?? []).reduce((sum, p) => sum + p.questions.length, 0),
    [directExamsQuery.data],
  );
  const attemptStats = useMemo(
    () => computeAttemptStats(attemptsQuery.data ?? []),
    [attemptsQuery.data],
  );

  const attemptScopeLabel =
    role === 'FINANCE'
      ? 'Your own official CBT attempts only (exam_attempts RLS returns profile_id = you for FINANCE).'
      : 'Own attempts plus official CBT attempts for sittings in your school (exam_attempts RLS scope).';

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Admissions</h1>
      </div>

      {stats.isError && (
        <Alert tone="error" title="Could not load statistics">
          Please refresh the page. If this persists, contact the administrator.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat
          label="Applications"
          value={stats.data?.applications}
          icon={ClipboardList}
          tone="bg-blue-50 text-blue-600"
          to="/admin/applications"
        />
        <Stat
          label="Admitted"
          value={stats.data?.admitted}
          icon={CheckCircle2}
          tone="bg-emerald-50 text-emerald-600"
          to="/admin/applications?status=ADMITTED"
        />
        <Stat
          label="PINs sold"
          value={stats.data?.paidPins}
          icon={CreditCard}
          tone="bg-amber-50 text-amber-600"
          to={canAccess(role, ADMIN_ROLES) ? '/admin/pins' : undefined}
        />
        <Stat
          label="Students"
          value={stats.data?.students}
          icon={Users}
          tone="bg-slate-100 text-slate-600"
          to="/admin/reports"
        />
      </div>

      {/* Phase 11 staff CBT / examination oversight (RLS-honest) */}
      <section className="space-y-4" data-testid="admin-cbt-overview">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">CBT &amp; question bank</p>
            <h2 className="text-lg font-black text-slate-900">Examination overview</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Counts below reflect exactly what your role can read under live database row-level security.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageBank && (
              <>
                <Link
                  to="/admin/question-bank"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-plum px-3 py-2 text-xs font-bold text-white hover:bg-plum-light"
                >
                  <Database className="h-3.5 w-3.5" /> Question bank
                </Link>
                <Link
                  to="/admin/cbt"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  CBT builder
                </Link>
              </>
            )}
            <Link
              to="/admin/exams"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Examinations &amp; scores
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Published bank papers</p>
            <p className="mt-1 text-2xl font-black text-plum">
              {catalogueQuery.isLoading ? '…' : catalogueQuery.isError ? '—' : paperStats.cataloguePapers}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Live candidate catalogue</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Catalogue questions</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {catalogueQuery.isLoading ? '…' : catalogueQuery.isError ? '—' : paperStats.catalogueQuestions}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Across published bank papers</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">School exam papers</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {directExamsQuery.isLoading
                ? '…'
                : directExamsQuery.isError
                  ? '—'
                  : directExamsQuery.data?.exactCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Directly readable (school RLS)</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Questions in school papers</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {directExamsQuery.isLoading ? '…' : directExamsQuery.isError ? '—' : directQuestionCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Full text readable in your school</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Visible CBT attempts</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {attemptsQuery.isLoading ? '…' : attemptsQuery.isError ? '—' : attemptStats.visibleTotal}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{attemptStats.submitted} submitted</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Mean visible CBT score</p>
            <p className="mt-1 text-2xl font-black text-emerald-700">
              {attemptsQuery.isLoading
                ? '…'
                : attemptsQuery.isError || attemptStats.meanScorePct === null
                  ? '—'
                  : `${attemptStats.meanScorePct}%`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {attemptStats.meanScorePct === null ? 'No scored submissions visible' : 'Submitted attempts'}
            </p>
          </Card>
        </div>

        {paperStats.catalogueNotDirectlyReadable > 0 && (
          <Alert
            tone="info"
            title={`${paperStats.catalogueNotDirectlyReadable} published catalogue paper(s) are metadata-only in direct exam SELECT (school RLS)`}
          >
            Bank papers saved without a school session (<code className="font-mono">session_id = NULL</code>) are returned to candidates through{' '}
            <code className="font-mono">practice_tests()</code>, while <code className="font-mono">exams_read</code> only returns papers tied to your
            school&apos;s admission sessions or job openings on direct SELECT (only SUPER_ADMIN reads all exam rows directly).{' '}
            {canManageBank
              ? 'Papers you saved from this browser also appear in Question Bank as device-cached copies — open Question Bank to inspect provenance, cached copies and editability.'
              : 'We never label that RLS boundary as “0 published papers”.'}
          </Alert>
        )}
        {!canManageBank && paperStats.catalogueNotDirectlyReadable === 0 && (
          <Alert tone="info" title="Direct school exam rows follow school RLS">
            School exam papers above are the rows your role can directly read through <code className="font-mono">exams_read</code> (sittings
            and job openings in your school). Published bank papers without a school session are counted from <code className="font-mono">practice_tests()</code>.
          </Alert>
        )}

        <p className="text-xs text-slate-500">
          <strong>Attempt scope:</strong> {attemptScopeLabel}
        </p>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900">Reachable tools for your role</h3>
            <Badge tone="slate">Role-checked</Badge>
          </div>
          <ModuleLauncherGrid role={role} filterGroups={['Question bank', 'Examinations', 'Insight & audit']} />
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LockKeyhole className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-black text-slate-900">Platform practice metrics not exposed by database RLS</h3>
            </div>
            {STAGE0_APPROVED && canAccess(role, ADMIN_ROLES) && (
              <Link to="/admin/migration" className="text-xs font-bold text-plum hover:underline">Stage 1 readiness →</Link>
            )}
          </div>
          <RestrictedMetricsGrid compact />
        </div>
      </section>
    </div>
  );
}
