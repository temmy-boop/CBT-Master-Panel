import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useSettings, useCurrentSession } from '@/hooks/usePortal';
import { Alert, Button, Card, Spinner } from '@/components/ui';

interface SlipData {
  application_no: string;
  exam_no: string | null;
  surname: string;
  first_name: string;
  middle_name: string | null;
  proposed_class: string;
  exam_centre: string | null;
  passport_path: string | null;
  status: string;
}

export default function Slip() {
  const { applicationNo = '' } = useParams();
  const settings = useSettings();
  const { session } = useCurrentSession();
  const [data, setData] = useState<SlipData | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data: row, error: queryError } = await supabase
        .from('applications')
        .select(
          'application_no, exam_no, surname, first_name, middle_name, proposed_class, exam_centre, passport_path, status',
        )
        .eq('application_no', applicationNo)
        .maybeSingle();

      if (cancelled) return;

      if (queryError) {
        setError(queryError.message);
        setLoading(false);
        return;
      }
      if (!row) {
        setError('Application not found. Sign in with the email used to apply.');
        setLoading(false);
        return;
      }

      setData(row as SlipData);
      setLoading(false);

      if (row.passport_path) {
        const { data: signed } = await supabase.storage
          .from('applicant-documents')
          .createSignedUrl(row.passport_path, 600);
        if (!cancelled && signed?.signedUrl) setPhotoUrl(signed.signedUrl);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applicationNo]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-slate-500">
        <Spinner /> Loading slip…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert tone="error" title="Slip unavailable">
          {error}
        </Alert>
        <Link to="/progress" className="mt-4 block text-center text-sm font-bold text-plum">
          Back to my application
        </Link>
      </div>
    );
  }

  const school = settings.data;
  const name = [data.surname, data.first_name, data.middle_name].filter(Boolean).join(' ');

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-2xl px-4 print:max-w-none print:px-0">
        <div className="mb-4 flex items-center justify-between print:hidden">
          <Link to="/progress" className="text-sm font-semibold text-slate-500 hover:text-plum">
            ← Back
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/dashboard"
              className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Return to dashboard
            </Link>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print slip
            </Button>
          </div>
        </div>

        <Card className="overflow-hidden p-0 print:rounded-none print:border-0 print:shadow-none">
          <div className="border-b-4 border-gold bg-plum px-8 py-6 text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-gold">
              {school?.school_name ?? 'CBT Master Panel'}
            </p>
            <h1 className="mt-1 text-2xl font-black uppercase tracking-wide">
              Examination slip
            </h1>
            <p className="mt-1 text-xs text-white/80">
              {session.data?.name} · {school?.address ?? 'Ibadan, Oyo State'}
            </p>
          </div>

          <div className="grid gap-6 px-8 py-6 sm:grid-cols-[1fr_120px]">
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Candidate</dt>
                <dd className="font-bold text-slate-900">{name}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Application number</dt>
                <dd className="font-mono font-bold text-plum">{data.application_no}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Examination number</dt>
                <dd className="font-mono font-bold text-slate-900">{data.exam_no ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Class applied for</dt>
                <dd className="font-bold text-slate-900">{data.proposed_class}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Examination centre</dt>
                <dd className="font-bold text-slate-900">{data.exam_centre ?? 'To be assigned'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="text-slate-500">Examination date</dt>
                <dd className="font-bold text-slate-900">{session.data?.exam_date ?? 'To be announced'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-bold uppercase text-emerald-700">{data.status}</dd>
              </div>
            </dl>

            <div className="mx-auto h-36 w-28 overflow-hidden rounded border border-slate-200 bg-slate-50">
              {photoUrl ? (
                <img src={photoUrl} alt="Candidate" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Affix recent passport photograph
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 bg-slate-50 px-8 py-4 text-center text-xs leading-relaxed text-slate-500 print:bg-white">
            Bring this slip and a recent passport photograph to the examination hall. Sign in to
            the portal with your email address — no password is required. Keep your application
            number safe; it is your reference for all correspondence.
          </div>
        </Card>
      </div>
    </div>
  );
}
