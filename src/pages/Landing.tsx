import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, GraduationCap, LockKeyhole } from 'lucide-react';
import { Badge, Card } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useCurrentSession, useSchoolContext, useSettings } from '@/hooks/usePortal';
import type { AdmissionSession } from '@/types/database';

function formatNaira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatExamDate(value: string | null | undefined): string {
  if (!value) return 'To be announced';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function SessionPanel({
  session,
  compact = false,
}: {
  session: AdmissionSession | null | undefined;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <Card className="overflow-hidden border-plum/15 p-0 shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            {session ? `Session ${session.name}` : 'Current session'}
          </p>
          <span className="text-[10px] font-semibold text-plum">Registration</span>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-slate-100">
          <div className="min-w-0 px-2 py-3 text-center">
            <dd className="truncate text-sm font-black text-plum">
              {session ? formatNaira(session.pin_price) : '—'}
            </dd>
            <dt className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">
              PIN
            </dt>
          </div>
          <div className="min-w-0 px-2 py-3 text-center">
            <dd className="truncate text-sm font-black text-slate-800">
              {session
                ? session.application_fee === 0
                  ? 'Included'
                  : formatNaira(session.application_fee)
                : '—'}
            </dd>
            <dt className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">
              App fee
            </dt>
          </div>
          <div className="min-w-0 px-2 py-3 text-center">
            <dd className="text-[11px] font-bold leading-snug text-slate-800">
              {formatExamDate(session?.exam_date)}
            </dd>
            <dt className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">
              Entrance
            </dt>
          </div>
        </dl>
      </Card>
    );
  }

  return (
    <Card>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
        {session ? `Session ${session.name}` : 'Current session'}
      </p>

      <dl className="mt-4 space-y-4">
        <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-3">
          <dt className="text-sm text-slate-500">Registration PIN</dt>
          <dd className="text-lg font-black text-plum">
            {session ? formatNaira(session.pin_price) : '—'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-3">
          <dt className="text-sm text-slate-500">Application fee</dt>
          <dd className="text-sm font-bold text-slate-700">
            {session
              ? session.application_fee === 0
                ? 'Included in PIN'
                : formatNaira(session.application_fee)
              : '—'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-sm text-slate-500">Entrance exam</dt>
          <dd className="text-sm font-bold text-slate-700">
            {formatExamDate(session?.exam_date)}
          </dd>
        </div>
      </dl>

      <p className="mt-6 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
        Applications open in the portal. Payment is handled by Paystack; no card details are
        stored by the school.
      </p>
    </Card>
  );
}

export default function Landing() {
  const settings = useSettings();
  const { portal, session } = useCurrentSession();
  const [params] = useSearchParams();
  const slug = params.get('school');
  const context = useSchoolContext(slug);

  const school = settings.data;
  const brand = context.data;
  const schoolName = brand?.name ?? school?.school_name ?? 'CBT Master Panel';
  const tagline = 'CBT Experience Success';
  const logoUrl = brand?.logo_url ?? '/brand/crest.png';
  const shortName = school?.short_name?.trim() || 'CBT';
  const collegeName = /college/i.test(shortName) ? shortName : `${shortName} College`;
  const admissionsOpen = Boolean(portal.data?.admissions_open) && session.data?.status === 'OPEN';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
            <img
              src={logoUrl}
              alt=""
              className="h-8 w-8 shrink-0 object-contain sm:h-10 sm:w-10"
            />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold leading-tight text-plum sm:text-sm">
                {schoolName}
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:text-[11px]">
                {tagline}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeToggle className="h-8 w-8 sm:h-9 sm:w-9" />
            <Link
              to="/login"
              className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-plum hover:bg-slate-50 sm:border-0 sm:px-0 sm:py-0 sm:text-sm sm:hover:bg-transparent sm:hover:underline"
            >
              <span className="hidden sm:inline">Staff sign in</span>
              <span className="sm:hidden">Sign in</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-12 lg:py-20">
        <div className="grid gap-5 sm:gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-10">
          <div>
            <Badge tone={admissionsOpen ? 'green' : 'amber'}>
              {admissionsOpen ? 'Admissions open' : 'Admissions closed'}
            </Badge>

            <h1 className="mt-3 whitespace-nowrap text-[clamp(18px,6vw,48px)] font-black leading-[1.1] tracking-tight text-plum sm:mt-5">
              Apply to {collegeName}
            </h1>

            <div className="mt-4 lg:hidden">
              <SessionPanel session={session.data} compact />
            </div>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:mt-4 sm:text-base">
              Create an application, pay the registration fee securely, sit the entrance
              examination and track your admission status — all in one place.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-8 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              <Link
                to="/apply"
                className="inline-flex h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-plum px-2.5 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-plum-light sm:h-12 sm:gap-2 sm:px-6 sm:text-sm"
              >
                Start an application
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Link>
              <Link
                to="/results"
                className="inline-flex h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 sm:h-12 sm:gap-2 sm:px-6 sm:text-sm"
              >
                Check my result
              </Link>
              <Link
                to="/practice"
                className="col-span-2 inline-flex h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-electric px-2.5 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-plum sm:col-span-1 sm:h-12 sm:gap-2 sm:px-6 sm:text-sm"
              >
                <GraduationCap className="h-3.5 w-3.5 text-gold-light sm:h-4 sm:w-4" />
                Practice CBT
              </Link>
            </div>

            <p className="mt-2.5 flex items-center justify-center gap-1 whitespace-nowrap text-center text-[clamp(7.5px,2.5vw,11px)] text-slate-400 sm:mt-4 sm:gap-2 sm:text-xs">
              <LockKeyhole className="hidden h-3 w-3 shrink-0 min-[300px]:block sm:h-3.5 sm:w-3.5" />
              Candidate results require your examination number and date of birth.
            </p>
          </div>

          <div className="hidden lg:block">
            <SessionPanel session={session.data} />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-start sm:justify-between sm:text-left">
            <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:items-start sm:text-left">
              <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 object-contain" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-plum">{schoolName}</p>
                <p className="mt-1 text-xs text-slate-500">{tagline}</p>
              </div>
            </div>

            <div className="grid w-full gap-5 text-xs text-slate-500 sm:w-auto sm:grid-cols-2 sm:gap-10 sm:text-left">
              <div className="mx-auto max-w-xs sm:mx-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Visit
                </p>
                <p className="mt-1 leading-relaxed">
                  {school?.address ??
                    'Harmony Gold Estate, Opp. Olonde Estate, Ologuneru, Ibadan, Oyo State.'}
                </p>
              </div>
              <div className="mx-auto max-w-xs sm:mx-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  Contact
                </p>
                <p className="mt-1 leading-relaxed">
                  09055705575, 08035233432, 08119991614
                </p>
                <p className="mt-1 break-all">
                  {school?.email ?? 'info@cbtmasterpanel.com'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-1 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-400">
            <p>Admissions portal</p>
            <p>© {new Date().getFullYear()} {schoolName}.</p>
            <p>All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
