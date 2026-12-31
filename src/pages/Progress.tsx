import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileText, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/context';
import { Alert, Badge, Card, Spinner } from '@/components/ui';

const TIMELINE = [
  { key: 'SUBMITTED', label: 'Application received' },
  { key: 'UNDER_REVIEW', label: 'Under review' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'ADMITTED', label: 'Admitted' },
] as const;

interface Application {
  id: string;
  application_no: string;
  exam_no: string | null;
  surname: string;
  first_name: string;
  status: string;
  outcome: string;
  proposed_class: string;
  submitted_at: string;
}

export default function Progress() {
  const { session } = useAuth();

  const apps = useQuery({
    queryKey: ['my-applications', session?.user.id],
    enabled: Boolean(session),
    queryFn: async (): Promise<Application[]> => {
      const { data, error } = await supabase
        .from('applications')
        .select(
          'id, application_no, exam_no, surname, first_name, status, outcome, proposed_class, submitted_at',
        )
        .order('submitted_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Application[];
    },
  });

  if (apps.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading your applications...
      </div>
    );
  }

  if (apps.isError) {
    return <Alert tone="error">{(apps.error as Error).message}</Alert>;
  }

  if (!apps.data || apps.data.length === 0) {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="text-center">
          <FileText className="mx-auto h-8 w-8 text-plum" />
          <h1 className="mt-3 text-lg font-black text-slate-900">No application yet</h1>
          <p className="mt-2 text-sm text-slate-500">
            Start an application with your registration PIN.
          </p>
          <Link
            to="/apply"
            className="mt-5 inline-flex h-11 items-center rounded-lg bg-plum px-6 text-sm font-bold text-white"
          >
            Start application
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">My application</h1>
        <p className="mt-1 text-sm text-slate-500">Track your admission progress here.</p>
      </div>

      {apps.data.map((app) => {
        const currentIndex = TIMELINE.findIndex((stage) => stage.key === app.status);
        const rejected = app.status === 'REJECTED' || app.status === 'NOT_ADMITTED';

        return (
          <Card key={app.id} className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  {app.proposed_class} - {app.application_no}
                </p>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  {app.surname} {app.first_name}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Examination number: <span className="font-mono font-bold">{app.exam_no ?? '-'}</span>
                </p>
              </div>
              <Badge tone={rejected ? 'amber' : app.status === 'ADMITTED' ? 'green' : 'blue'}>
                {app.status.replace('_', ' ')}
              </Badge>
            </div>

            <ol className="grid gap-2 sm:grid-cols-4">
              {TIMELINE.map((stage, index) => {
                const done = currentIndex >= index;
                return (
                  <li
                    key={stage.key}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                      done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                      {stage.label}
                    </span>
                  </li>
                );
              })}
            </ol>

            {rejected && (
              <Alert tone="warning" title="Application not successful">
                <span className="flex items-center gap-2">
                  <XCircle className="h-4 w-4" /> Contact the admissions office for guidance.
                </span>
              </Alert>
            )}

            <div className="flex flex-wrap gap-3">
              <Link
                to={`/slip/${encodeURIComponent(app.application_no)}`}
                className="inline-flex h-10 items-center rounded-lg bg-plum px-4 text-sm font-bold text-white"
              >
                View examination slip
              </Link>
              {app.status === 'ADMITTED' && (
                <Link
                  to={`/letter/${encodeURIComponent(app.application_no)}`}
                  className="inline-flex h-10 items-center rounded-lg border border-plum px-4 text-sm font-bold text-plum"
                >
                  Admission letter
                </Link>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
