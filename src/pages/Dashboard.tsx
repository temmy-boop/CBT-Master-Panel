import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileSearch,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useProfile } from '@/auth/useProfile';
import { useAuth } from '@/auth/context';
import { ROLE_LABELS, STAFF_ROLES } from '@/auth/role';
import { useCurrentSession } from '@/hooks/usePortal';
import { supabase } from '@/lib/supabase';
import { readPracticeToken } from '@/lib/practiceToken';
import { Alert, Badge, Card, Spinner } from '@/components/ui';

interface ApplicationSummary {
  id: string;
  application_no: string;
  surname: string;
  first_name: string;
  status: string;
  proposed_class: string;
  exam_no: string | null;
  submitted_at: string;
}

interface DashboardCard {
  title: string;
  body: string;
  icon: LucideIcon;
  to: string;
  cta: string;
  tone?: 'primary' | 'default';
}

interface JobApplication {
  id: string;
  full_name: string;
  job_title: string;
  department: string | null;
  employment_type: string;
  status: string;
  created_at: string;
  interview_at: string | null;
  interview_location: string | null;
  interview_notes: string | null;
  tests: number;
  attempt: {
    status: string;
    score: number | null;
    total: number | null;
    submitted_at: string | null;
  } | null;
}

interface MyResult {
  application_no: string;
  exam_no: string | null;
  class: string;
  scores: { subject: string; score: number; max: number }[];
  total: number | null;
  cutoff: number | null;
  outcome: string;
}

const JOB_STATUS_LABELS: Record<string, string> = {
  INVITED: 'Invited',
  TESTED: 'Test completed',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview stage',
  OFFERED: 'Offer made',
  HIRED: 'Hired',
  REJECTED: 'Not successful',
};

function jobStatusTone(status: string): 'green' | 'amber' | 'blue' {
  if (status === 'HIRED' || status === 'OFFERED') return 'green';
  if (status === 'REJECTED') return 'amber';
  return 'blue';
}

const STATUS_LABELS: Record<string, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  APPROVED: 'Approved',
  ADMITTED: 'Admitted',
  REJECTED: 'Not successful',
  NOT_ADMITTED: 'Not admitted',
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace('_', ' ').toLowerCase();
}

function statusTone(status: string): 'green' | 'amber' | 'blue' {
  if (status === 'ADMITTED' || status === 'APPROVED') return 'green';
  if (status === 'REJECTED' || status === 'NOT_ADMITTED') return 'amber';
  return 'blue';
}

export default function Dashboard() {
  const profile = useProfile();
  const { session } = useAuth();
  const { portal, session: currentSession } = useCurrentSession();

  const apps = useQuery({
    queryKey: ['dashboard-applications', session?.user.id],
    enabled: Boolean(session?.user.id),
    queryFn: async (): Promise<ApplicationSummary[]> => {
      const { data, error } = await supabase
        .from('applications')
        .select('id, application_no, surname, first_name, status, proposed_class, exam_no, submitted_at')
        .order('submitted_at', { ascending: false })
        .limit(1);
      if (error) throw error;
      return (data ?? []) as ApplicationSummary[];
    },
  });

  const pinStatus = useQuery({
    queryKey: ['dashboard-pin-status', session?.user.id],
    enabled: Boolean(session?.user.id),
    queryFn: async (): Promise<{ has_unused_pin: boolean }> => {
      const { data, error } = await supabase.rpc('my_pin_status');
      if (error) throw error;
      return (data ?? { has_unused_pin: false }) as { has_unused_pin: boolean };
    },
  });

  const jobApps = useQuery({
    queryKey: ['dashboard-jobs', session?.user.id],
    enabled: Boolean(session?.user.id),
    queryFn: async (): Promise<JobApplication[]> => {
      const { data, error } = await supabase.rpc('my_job_applications');
      if (error) throw error;
      return (data ?? []) as JobApplication[];
    },
  });

  const myResult = useQuery({
    queryKey: ['dashboard-result', session?.user.id],
    enabled: Boolean(session?.user.id),
    queryFn: async (): Promise<MyResult | null> => {
      const { data, error } = await supabase.rpc('my_result');
      if (error) throw error;
      return (data ?? null) as MyResult | null;
    },
  });

  if (profile.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading your account...
      </div>
    );
  }

  const role = profile.data?.role;
  if (role && STAFF_ROLES.includes(role)) {
    return <Navigate to="/admin" replace />;
  }

  if (jobApps.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading your dashboard...
      </div>
    );
  }

  const jobApplication = jobApps.data?.[0] ?? null;

  if (jobApplication) {
    const attempt = jobApplication.attempt;
    const stage = JOB_STATUS_LABELS[jobApplication.status] ?? jobApplication.status;
    const greetingName = jobApplication.full_name || profile.data?.full_name;
    const testBody =
      attempt?.status === 'SUBMITTED'
        ? `You scored ${attempt.score ?? 0} / ${attempt.total ?? 0}. You can review your paper.`
        : jobApplication.tests > 0
          ? 'Your test is ready. Open it to begin.'
          : 'The school has not published a test for this vacancy yet.';

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-plum">
            Welcome{greetingName ? `, ${greetingName}` : ''}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {role ? ROLE_LABELS[role] : 'Applicant'}
            <Badge tone="blue">Job applicant</Badge>
            <Badge tone={jobStatusTone(jobApplication.status)}>{stage}</Badge>
          </p>
        </div>

        <Card className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Your application</p>
          <h2 className="text-lg font-black text-slate-900">{jobApplication.job_title}</h2>
          <p className="text-sm text-slate-500">
            {jobApplication.department ?? '-'} - {jobApplication.employment_type}
          </p>
          <p className="text-sm text-slate-500">
            Current stage: <strong className="text-slate-900">{stage}</strong>
          </p>
        </Card>

        {jobApplication.interview_at && (
          <Card className="space-y-1.5 border-plum/30">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-plum">
              <CalendarClock className="h-4 w-4" /> Interview scheduled
            </p>
            <p className="text-sm font-black text-slate-900">
              {new Date(jobApplication.interview_at).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}
            </p>
            {jobApplication.interview_location && <p className="text-sm text-slate-600">{jobApplication.interview_location}</p>}
            {jobApplication.interview_notes && <p className="text-sm leading-relaxed text-slate-500">{jobApplication.interview_notes}</p>}
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Link to="/exam?demo=1" className="group block">
            <Card className="h-full p-5 transition-colors group-hover:border-plum/40 group-hover:bg-plum/5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-plum/10 text-plum"><Sparkles className="h-5 w-5" /></span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-plum" />
              </div>
              <h2 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-plum">Practice demo CBT</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">Free demo questions (WAEC, JAMB, GCE, Common Entrance, Post-UTME, job tests).</p>
            </Card>
          </Link>
          <Link to="/exam" className="group block">
            <Card className="h-full p-5 transition-colors group-hover:border-plum/40 group-hover:bg-plum/5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-plum/10 text-plum"><ClipboardCheck className="h-5 w-5" /></span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-plum" />
              </div>
              <h2 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-plum">Your assigned test</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">{testBody}</p>
            </Card>
          </Link>
        </div>
      </div>
    );
  }

  const application = apps.data?.[0] ?? null;
  const greetingName = application
    ? [application.first_name, application.surname].filter(Boolean).join(' ')
    : profile.data?.full_name;
  const hasPin = Boolean(pinStatus.data?.has_unused_pin);
  const hasPracticeToken = Boolean(readPracticeToken());
  const hasCompletedDemo = (() => {
    try {
      return localStorage.getItem('cbt_demo_completed') === '1';
    } catch {
      return false;
    }
  })();
  const loading = apps.isLoading || pinStatus.isLoading || myResult.isLoading;

  const checklist = [
    {
      label: 'Try a free demo CBT',
      done: hasCompletedDemo,
      to: '/exam?demo=1',
      cta: 'Start demo',
    },
    {
      label: 'Unlock real past questions (PIN/token)',
      done: hasPracticeToken,
      to: hasPracticeToken ? '/read-cbt-test' : '/practice',
      cta: hasPracticeToken ? 'Open tests' : 'Get PIN',
    },
    {
      label: application ? 'Track admission application' : 'Start admission application',
      done: Boolean(application),
      to: application ? '/progress' : '/apply',
      cta: application ? 'View progress' : 'Apply',
    },
    {
      label: 'Check published result',
      done: Boolean(myResult.data),
      to: '/results',
      cta: 'View result',
    },
  ];
  const checklistDone = checklist.filter((item) => item.done).length;

  const actions: DashboardCard[] = [
    {
      title: 'Practice CBT (Demo)',
      body: 'Start a free demo test now - WAEC, JAMB, GCE, Common Entrance, Post-UTME or job aptitude. 50 questions each, real CBT feel.',
      icon: PlayCircle,
      to: '/exam?demo=1',
      cta: 'Start demo',
    },
    {
      title: 'Learning centre',
      body: 'See your demo history, focus areas, saved revision questions and recommended next papers.',
      icon: BookOpen,
      to: '/learning',
      cta: 'Open learning centre',
    },
    {
      title: hasPracticeToken ? 'Read CBT Test' : 'Real past questions (PIN)',
      body: hasPracticeToken
        ? 'Your PIN/token is ready. Open the published past-question papers and take a timed CBT test.'
        : 'Get a PIN/token to unlock real past questions and full exam practice. Pay and start instantly.',
      icon: LockKeyhole,
      to: hasPracticeToken ? '/read-cbt-test' : '/practice',
      cta: hasPracticeToken ? 'Start test' : 'Get PIN / token',
    },
    application
      ? {
          title: 'My application',
          body: `${statusLabel(application.status)} - ${application.proposed_class} - ${application.application_no}. Track your admission progress.`,
          icon: ClipboardList,
          to: '/progress',
          cta: 'View progress',
        }
      : hasPin
        ? {
            title: 'Continue application',
            body: 'Your registration PIN is ready. Complete and submit your admission form.',
            icon: KeyRound,
            to: '/apply',
            cta: 'Continue',
          }
        : {
            title: 'Admission application',
            body: 'Buy a registration PIN and apply for admission when the portal is open.',
            icon: GraduationCap,
            to: '/apply',
            cta: 'Apply',
          },
    {
      title: 'Check result',
      body: myResult.data
        ? 'Your result is published. View the full breakdown.'
        : 'Results appear here once the school publishes them.',
      icon: FileSearch,
      to: '/results',
      cta: 'View results',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Candidate dashboard</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-plum">
            Welcome{greetingName ? `, ${greetingName}` : ''}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            {role ? ROLE_LABELS[role] : 'Applicant'}
            {currentSession.data && <Badge tone="blue">Session {currentSession.data.name}</Badge>}
            {application && <Badge tone={statusTone(application.status)}>{statusLabel(application.status)}</Badge>}
            {!application && hasPin && <Badge tone="green">PIN ready</Badge>}
          </p>
        </div>
        <Link
          to="/exam?demo=1"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum px-5 text-sm font-bold text-white shadow-sm hover:bg-plum-light"
        >
          <PlayCircle className="h-4 w-4" /> Start demo CBT
        </Link>
      </div>

      {!profile.data && (
        <Alert tone="warning" title="Profile not found">
          Your account exists but no profile row was created. Ask an administrator to run the profile trigger, or contact support.
        </Alert>
      )}

      {portal.data && !portal.data.admissions_open && (
        <Alert tone="info" title="Admissions are currently closed">
          You can still sign in and practise demo CBT. New admission applications and payments are paused until the school reopens the portal.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          <Card className="flex items-center gap-3 p-5 text-sm text-slate-500 sm:col-span-2 xl:col-span-4">
            <Spinner /> Loading your dashboard...
          </Card>
        ) : (
          actions.map((action) => (
            <Link key={action.title} to={action.to} className="group block">
              <Card className={cnCard(action.tone === 'primary')}>
                <div className="flex items-start justify-between gap-3">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${action.tone === 'primary' ? 'bg-plum text-white' : 'bg-plum/10 text-plum'}`}>
                    <action.icon className="h-5 w-5" />
                  </span>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-plum" />
                </div>
                <h2 className="mt-4 text-sm font-bold text-slate-900 group-hover:text-plum">{action.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">{action.body}</p>
                <p className={`mt-4 text-xs font-bold ${action.tone === 'primary' ? 'text-plum' : 'text-slate-500 group-hover:text-plum'}`}>{action.cta} &rarr;</p>
              </Card>
            </Link>
          ))
        )}
      </div>

      {!loading && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Study checklist</p>
              <h2 className="mt-1 text-lg font-black text-slate-900">Your next steps</h2>
              <p className="mt-1 text-sm text-slate-500">A simple guide based on your current activity.</p>
            </div>
            <Badge tone={checklistDone === checklist.length ? 'green' : 'blue'}>
              {checklistDone}/{checklist.length} done
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {checklist.map((item) => (
              <div
                key={item.label}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${item.done ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-slate-50'}`}
              >
                <div className="flex items-start gap-3">
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${item.done ? 'bg-emerald-100 text-emerald-700' : 'bg-white text-slate-400 border border-slate-200'}`}>
                    {item.done ? <CheckCircle2 className="h-4 w-4" /> : <span className="h-2 w-2 rounded-full bg-slate-300" />}
                  </span>
                  <div>
                    <p className={`text-sm font-semibold ${item.done ? 'text-emerald-900' : 'text-slate-800'}`}>{item.label}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{item.done ? 'Completed' : 'Not done yet'}</p>
                  </div>
                </div>
                <Link to={item.to} className="shrink-0 text-xs font-bold text-plum hover:underline">
                  {item.cta}
                </Link>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="space-y-3 lg:col-span-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Practice</p>
              <h2 className="text-base font-black text-slate-900">Get exam-ready</h2>
            </div>
            <Badge tone="green">Free demo available</Badge>
          </div>
          <p className="text-sm leading-relaxed text-slate-500">
            Practice with realistic CBT demos for <strong className="text-slate-700">WAEC/NECO, JAMB UTME, GCE, Common Entrance, Post-UTME</strong> and <strong className="text-slate-700">Job aptitude tests</strong>. Each demo has 50 questions and a timer.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to="/exam?demo=1" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light">
              <PlayCircle className="h-4 w-4" /> Practice now
            </Link>
            <Link
              to={hasPracticeToken ? '/read-cbt-test' : '/practice'}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <LockKeyhole className="h-4 w-4" />
              {hasPracticeToken ? 'Read CBT Test' : 'Unlock real past questions'}
            </Link>
          </div>
        </Card>

        <Card className="space-y-3 lg:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Admission status</p>
          {application ? (
            <>
              <div className="flex items-center gap-2">
                <Badge tone={statusTone(application.status)}>{statusLabel(application.status)}</Badge>
              </div>
              <p className="text-sm font-bold text-slate-900">{application.application_no}</p>
              <p className="text-sm text-slate-500">{application.proposed_class}{application.exam_no ? ` - Exam no. ${application.exam_no}` : ''}</p>
              <Link to="/progress" className="inline-flex items-center gap-1 text-sm font-semibold text-plum hover:underline">
                Track progress <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          ) : hasPin ? (
            <>
              <Badge tone="green">PIN ready</Badge>
              <p className="text-sm text-slate-500">You have a registration PIN. Complete your application to get an exam number.</p>
              <Link to="/apply" className="inline-flex items-center gap-1 text-sm font-semibold text-plum hover:underline">Continue application <ArrowRight className="h-4 w-4" /></Link>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-500">No admission application yet. You can still practise CBT demos for free.</p>
              <Link to="/apply" className="inline-flex items-center gap-1 text-sm font-semibold text-plum hover:underline">Start application <ArrowRight className="h-4 w-4" /></Link>
            </>
          )}
        </Card>
      </div>

      {myResult.data && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Your result</p>
              <h2 className="mt-1 text-lg font-black text-slate-900">
                {myResult.data.class} - {myResult.data.exam_no ?? myResult.data.application_no}
              </h2>
            </div>
            <Badge tone={myResult.data.outcome === 'SUCCESSFUL' ? 'green' : 'amber'}>
              {myResult.data.outcome.replace('_', ' ')}
            </Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-left font-bold">Subject</th>
                  <th className="px-3 py-2 text-right font-bold">Score</th>
                  <th className="px-3 py-2 text-right font-bold">Out of</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myResult.data.scores.map((row) => (
                  <tr key={row.subject}>
                    <td className="px-3 py-2 text-slate-700">{row.subject}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{row.score}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-400">{row.max}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200">
                  <td className="px-3 py-2 font-bold text-slate-900">Total</td>
                  <td className="px-3 py-2 text-right font-black tabular-nums text-plum">{myResult.data.total ?? '-'}</td>
                  <td className="px-3 py-2 text-right text-xs text-slate-400">cut-off {myResult.data.cutoff ?? '-'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <h2 className="text-sm font-bold text-slate-900">Need help?</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          For admission questions, contact the admissions office with your application number. For practice PIN issues, use the Practice page support contacts.
        </p>
      </Card>
    </div>
  );
}

function cnCard(primary: boolean): string {
  return primary
    ? 'card-lift card-glow h-full border-plum/20 bg-gradient-to-br from-plum/[0.06] to-white p-5 group-hover:border-plum/40'
    : 'card-lift h-full border-slate-200/80 bg-white p-5 group-hover:border-plum/30 group-hover:bg-slate-50/60';
}
