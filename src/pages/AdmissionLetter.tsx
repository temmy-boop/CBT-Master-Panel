import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useSettings, useCurrentSession } from '@/hooks/usePortal';
import { Alert, Button, FullPageLoader } from '@/components/ui';

interface LetterApp {
  id: string;
  application_no: string;
  surname: string;
  first_name: string;
  middle_name: string | null;
  class_admitted: string | null;
  proposed_class: string;
  resumption_date: string | null;
  admitted_at: string | null;
  status: string;
}

interface Issued {
  reference: string;
  verification_code: string;
  issued_at: string;
}

export default function AdmissionLetter() {
  const { applicationNo = '' } = useParams();
  const settings = useSettings();
  const { session } = useCurrentSession();

  const [app, setApp] = useState<LetterApp | null>(null);
  const [admissionNo, setAdmissionNo] = useState<string | null>(null);
  const [letter, setLetter] = useState<Issued | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error: queryError } = await supabase
        .from('applications')
        .select(
          'id, application_no, surname, first_name, middle_name, class_admitted, proposed_class, resumption_date, admitted_at, status',
        )
        .eq('application_no', applicationNo)
        .maybeSingle();

      if (cancelled) return;

      if (queryError || !data) {
        setError('Letter not found, or you are not signed in with the right account.');
        setLoading(false);
        return;
      }

      const row = data as LetterApp;
      setApp(row);
      setLoading(false);

      if (row.status !== 'ADMITTED') return;

      const { data: student } = await supabase
        .from('students')
        .select('admission_no')
        .eq('application_id', row.id)
        .maybeSingle();

      if (!cancelled && student) setAdmissionNo(student.admission_no);

      const { data: issued, error: issueError } = await supabase.rpc('issue_letter', {
        p_application: row.id,
        p_kind: 'PROVISIONAL',
      });

      if (!cancelled && !issueError) setLetter(issued as Issued);
    })();

    return () => {
      cancelled = true;
    };
  }, [applicationNo]);

  if (loading) return <FullPageLoader label="Preparing your letter…" />;

  if (error || !app) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert tone="error" title="Letter unavailable">
          {error}
        </Alert>
        <Link to="/progress" className="mt-4 block text-center text-sm font-bold text-plum">
          Back to my application
        </Link>
      </div>
    );
  }

  if (app.status !== 'ADMITTED') {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert tone="info" title="Not yet available">
          An admission letter is issued only after you have been admitted.
        </Alert>
        <Link to="/progress" className="mt-4 block text-center text-sm font-bold text-plum">
          Back to my application
        </Link>
      </div>
    );
  }

  const school = settings.data;
  const name = [app.surname, app.first_name, app.middle_name].filter(Boolean).join(' ');
  const className = app.class_admitted ?? app.proposed_class;
  const issuedOn = letter ? new Date(letter.issued_at) : new Date();

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-4 print:max-w-none print:px-0">
        <div className="mb-4 flex items-center justify-between print:hidden">
          <Link to="/progress" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-plum">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print letter
          </Button>
        </div>

        <article className="bg-white p-10 shadow-sm print:shadow-none">
          <header className="border-b-4 border-gold pb-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold-dark">
              {school?.school_name ?? 'CBT Master Panel'}
            </p>
            <h1 className="mt-1 text-xl font-black uppercase tracking-wide text-plum">
              Office of the Registrar
            </h1>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {school?.address ?? 'Harmony Gold Estate, Opp. Olonde Estate, Ologuneru, Ibadan, Oyo State.'}
              <br />
              {school?.phone ?? ''} {school?.email ? `· ${school.email}` : ''}
            </p>
          </header>

          <div className="mt-5 flex items-start justify-between text-[11px] text-slate-500">
            <span>
              Ref: <strong className="font-mono text-slate-800">{letter?.reference ?? '—'}</strong>
            </span>
            <span>{issuedOn.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </div>

          <h2 className="mt-6 text-center text-lg font-black uppercase tracking-[0.2em] text-plum">
            Provisional admission
          </h2>

          <p className="mt-6 text-sm leading-7 text-slate-800">Dear {name},</p>

          <p className="mt-3 text-sm leading-7 text-slate-800">
            Following your performance in the entrance examination and the review of your
            application <strong className="font-mono">{app.application_no}</strong>, we are pleased
            to offer you <strong>provisional admission</strong> into{' '}
            <strong>{className}</strong> of {school?.school_name ?? 'the College'} for the{' '}
            <strong>{session.data?.name ?? 'current'}</strong> academic session.
          </p>

          <table className="mt-6 w-full border-collapse text-sm">
            <tbody>
              {[
                ['Admission number', admissionNo ?? '—'],
                ['Application number', app.application_no],
                ['Class admitted', className],
                ['Resumption date', app.resumption_date ?? 'To be announced'],
                ['Session', session.data?.name ?? '—'],
              ].map(([label, value]) => (
                <tr key={label}>
                  <td className="w-1/2 border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-600">
                    {label}
                  </td>
                  <td className="border border-slate-200 px-3 py-2 text-slate-900">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="mt-6 text-sm leading-7 text-slate-800">
            This offer is provisional and becomes firm on payment of the acceptance fee and
            presentation of the original copies of the documents submitted with your application.
            You will be required to complete registration on or before the resumption date.
          </p>

          <p className="mt-3 text-sm leading-7 text-slate-800">
            Please keep this letter safe. It is your evidence of admission and will be requested at
            registration.
          </p>

          <div className="mt-12 text-sm">
            <p className="font-bold text-slate-900">{school?.registrar_name ?? 'Registrar'}</p>
            <p className="text-slate-500">{school?.registrar_title ?? 'Registrar'}</p>
          </div>

          <footer className="mt-10 border-t border-dashed border-slate-300 pt-4 text-[10px] leading-relaxed text-slate-500">
            <p>
              <strong>Verification code:</strong>{' '}
              <span className="font-mono text-slate-800">{letter?.verification_code ?? '—'}</span>
            </p>
            <p className="mt-1">
              To confirm this letter, the school can check the code against its records. Any
              alteration renders it invalid.
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
}
