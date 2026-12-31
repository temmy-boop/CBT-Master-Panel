import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSearch,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  Menu,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { Badge, Card } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { EXAM_CATEGORIES } from '@/lib/examCatalog';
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
              {session ? formatNaira(session.pin_price) : '-'}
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
                : '-'}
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
            {session ? formatNaira(session.pin_price) : '-'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-3">
          <dt className="text-sm text-slate-500">Application fee</dt>
          <dd className="text-sm font-bold text-slate-700">
            {session
              ? session.application_fee === 0
                ? 'Included in PIN'
                : formatNaira(session.application_fee)
              : '-'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-sm text-slate-500">Entrance exam</dt>
          <dd className="text-sm font-bold text-slate-700">
            {formatExamDate(session?.exam_date)}
          </dd>
        </div>
      </dl>

      <p className="mt-6 rounded-lg bg-slate-50 px-3 py-2 text-center text-xs leading-relaxed text-slate-500">
        Applications open in the portal. Payment is handled by Paystack; no card details are
        stored by the school.
      </p>
    </Card>
  );
}

const FEATURED_CATEGORIES = EXAM_CATEGORIES.filter((item) =>
  ['WAEC', 'NECO', 'JAMB', 'BECE', 'NABTEB', 'GCE', 'COMMON_ENTRANCE', 'POST_UTME', 'JOB', 'APTITUDE'].includes(
    item.code,
  ),
);

const TRUST_ITEMS = [
  { icon: Clock, label: 'Timed CBT simulation' },
  { icon: CheckCircle2, label: 'Auto-saved answers' },
  { icon: ShieldCheck, label: 'Paystack checkout' },
  { icon: Trophy, label: 'Instant score summary' },
];

const STEPS = [
  {
    icon: BookOpen,
    title: 'Pick your exam',
    body: 'Choose a category and year, or jump straight into a free demo with no sign-up friction.',
  },
  {
    icon: ClipboardCheck,
    title: 'Take the timed test',
    body: 'Navigate questions, answer at your pace and let the timer auto-submit when time runs out.',
  },
  {
    icon: Trophy,
    title: 'See your score',
    body: 'Review demo answers instantly, or save your paid practice score to your account record.',
  },
];

const FAQ = [
  {
    question: 'Is demo practice really free?',
    answer:
      'Yes. Demo CBT tests are free and include a timer and an answer review at the end. Demo scores are for practice only and are not saved to your record.',
  },
  {
    question: 'How do I unlock real past questions?',
    answer:
      'Real published past-question papers require a separate Practice CBT PIN/token. Buy a PIN on the Practice page, enter it once on Read CBT Test, and start a timed paper.',
  },
  {
    question: 'Is the admission PIN the same as the practice PIN?',
    answer:
      'No. An admission registration PIN is for submitting an application for the current session. A Practice CBT PIN unlocks real past-question practice papers.',
  },
  {
    question: 'How do I check my admission result?',
    answer:
      'Open Check my result and enter your examination number and date of birth. Your published subject scores and outcome appear once the school releases them.',
  },
  {
    question: 'Are my answers saved while I take a test?',
    answer:
      'Yes. Your selections are saved as you choose them, and the test auto-submits when the timer expires. Paid practice attempts and best scores stay on your account record.',
  },
];

export default function Landing() {
  const settings = useSettings();
  const { portal, session } = useCurrentSession();
  const [params] = useSearchParams();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const slug = params.get('school');
  const context = useSchoolContext(slug);

  const school = settings.data;
  const brand = context.data;
  const schoolName = brand?.name ?? school?.school_name ?? 'CBT Master Panel';
  const tagline = 'CBT Experience Success';
  const logoUrl = brand?.logo_url ?? '/brand/crest.png';
  const admissionsOpen = Boolean(portal.data?.admissions_open) && session.data?.status === 'OPEN';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-none items-center justify-between gap-4 px-4 sm:px-6 lg:px-10 xl:px-14">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-black leading-tight text-plum sm:text-sm">
                {schoolName}
              </p>
              <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {tagline}
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-semibold text-slate-600 lg:flex">
            <Link to="/exams" className="hover:text-plum">Exams</Link>
            <a href="#how-it-works" className="hover:text-plum">How it works</a>
            <Link to="/resources" className="hover:text-plum">Resources</Link>
            <Link to="/plans" className="hover:text-plum">Plans</Link>
            <a href="#faq" className="hover:text-plum">FAQ</a>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <ThemeToggle className="h-9 w-9" />
            <Link
              to="/login"
              className="hidden whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-plum hover:bg-slate-50 sm:inline-flex sm:text-sm"
            >
              Staff sign in
            </Link>
            <Link
              to="/exam?demo=1"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-plum px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-plum-light sm:px-4 sm:text-sm"
            >
              <PlayCircle className="h-4 w-4" />
              Try demo
            </Link>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile site navigation"
            data-testid="mobile-site-nav"
            className="border-t border-slate-100 bg-white px-4 py-3 sm:px-6 lg:px-10 xl:px-14 lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {[
                { to: '/exams', label: 'Exams' },
                { href: '#how-it-works', label: 'How it works' },
                { to: '/resources', label: 'Resources' },
                { to: '/plans', label: 'Plans' },
                { href: '#faq', label: 'FAQ' },
                { to: '/login', label: 'Staff sign in' },
              ].map((link) =>
                'href' in link ? (
                  <a
                    key={link.label}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-plum"
                  >
                    {link.label}
                  </a>
                ) : (
                  <Link
                    key={link.label}
                    to={link.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-plum"
                  >
                    {link.label}
                  </Link>
                ),
              )}
            </div>
          </nav>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-plum text-white">
          <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_20%_20%,#0A6BFF_0,transparent_45%),radial-gradient(circle_at_85%_10%,#FF8A00_0,transparent_38%)]" />
          <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full border border-white/10" />
          <div className="relative mx-auto max-w-none px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20 lg:py-24">
            <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
                  <Sparkles className="h-3.5 w-3.5 text-gold-light" />
                  {admissionsOpen ? 'Admissions open - apply now' : 'Free demo CBT available now'}
                </span>

                <h1 className="mt-5 text-3xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                  Prepare for every CBT exam.
                  <span className="mt-1 block text-gold-light">One confident platform.</span>
                </h1>

                <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
                  Practise WAEC, NECO, JAMB, BECE, Post-UTME and job aptitude tests in a real timed
                  CBT environment. Start with a free demo, unlock real past questions with a PIN,
                  and manage your admission application in one place.
                </p>

                <div className="mt-7 flex flex-wrap gap-3">
                  <Link
                    to="/exam?demo=1"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-gold px-5 text-sm font-black text-plum shadow-lg transition hover:bg-gold-light"
                  >
                    <PlayCircle className="h-4 w-4" /> Start free demo
                  </Link>
                  <Link
                    to="/practice"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    <KeyRound className="h-4 w-4" /> Get practice PIN
                  </Link>
                  <Link
                    to="/results"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/25 px-5 text-sm font-bold text-white transition hover:bg-white/10"
                  >
                    <FileSearch className="h-4 w-4" /> Check result
                  </Link>
                </div>

                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {TRUST_ITEMS.map(({ icon: Icon, label }) => (
                    <div key={label} className="flex items-center gap-2 text-xs font-semibold text-white/80">
                      <Icon className="h-4 w-4 shrink-0 text-gold-light" />
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/70">
                    Admissions &amp; exam snapshot
                  </p>
                  <Badge tone={admissionsOpen ? 'green' : 'amber'}>
                    {admissionsOpen ? 'Open' : 'Closed'}
                  </Badge>
                </div>
                <div className="mt-4 rounded-xl bg-white p-3 text-slate-900 shadow-sm">
                  <SessionPanel session={session.data} compact />
                </div>
                <div className="mt-4 space-y-2 text-sm text-white/85">
                  <Link
                    to={admissionsOpen ? '/apply' : '/progress'}
                    className="flex items-center justify-between rounded-xl border border-white/15 bg-white/5 px-4 py-3 font-bold transition hover:bg-white/15"
                  >
                    {admissionsOpen ? 'Start an application' : 'Track your application'}
                    <ArrowRight className="h-4 w-4 text-gold-light" />
                  </Link>
                  <Link
                    to="/read-cbt-test"
                    className="flex items-center justify-between rounded-xl border border-white/15 bg-white/5 px-4 py-3 font-bold transition hover:bg-white/15"
                  >
                    Read CBT Test (PIN)
                    <ArrowRight className="h-4 w-4 text-gold-light" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Categories */}
        <section id="categories" className="mx-auto max-w-none px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Exam coverage</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-plum sm:text-3xl">
              Built for the exams that matter
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Try free demo papers across these categories. Published past-question papers unlock
              with a Practice CBT PIN and year selection.
            </p>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {FEATURED_CATEGORIES.map((category) => (
              <Link
                key={category.code}
                to="/exam?demo=1"
                className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-plum/30 hover:shadow-md"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-plum/10 text-plum transition group-hover:bg-plum group-hover:text-white">
                  <GraduationCap className="h-4 w-4" />
                </span>
                <p className="mt-3 text-sm font-black text-slate-900">{category.label}</p>
                <p className="mt-1 text-xs font-semibold text-electric group-hover:underline">
                  Practise demo &rarr;
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-none px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20">
            <div className="max-w-2xl">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">How it works</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-plum sm:text-3xl">
                From first question to final score
              </h2>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {STEPS.map(({ icon: Icon, title, body }, index) => (
                <Card key={title} className="space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-plum text-white">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-2xl font-black text-slate-200">0{index + 1}</span>
                  </div>
                  <h3 className="text-base font-black text-slate-900">{title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{body}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Two paths */}
        <section className="mx-auto max-w-none px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="flex flex-col justify-between space-y-5 border-plum/15 bg-plum/[0.03] p-6">
              <div className="space-y-3">
                <Badge tone="blue"><Sparkles className="mr-1 inline h-3 w-3" /> Free</Badge>
                <h3 className="text-xl font-black text-plum">Demo CBT practice</h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  Experience the full CBT interface with timed questions, auto-submit and an
                  instant answer review showing the correct option for every question. No payment
                  and no saved score required.
                </p>
                <ul className="space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-electric" /> Multiple exam categories</li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-electric" /> Answer review after submit</li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-electric" /> Realistic countdown timer</li>
                </ul>
              </div>
              <Link
                to="/exam?demo=1"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum text-sm font-bold text-white transition hover:bg-plum-light"
              >
                <PlayCircle className="h-4 w-4" /> Start a free demo
              </Link>
            </Card>

            <Card className="flex flex-col justify-between space-y-5 p-6">
              <div className="space-y-3">
                <Badge tone="amber"><LockKeyhole className="mr-1 inline h-3 w-3" /> PIN required</Badge>
                <h3 className="text-xl font-black text-slate-900">Real past-question papers</h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  Unlock published CBT papers by category and year with a Practice CBT PIN/token.
                  Your answers and scores are saved to your account so you can track attempts and
                  your best score.
                </p>
                <ul className="space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-plum" /> Category and year selection</li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-plum" /> Saved attempts and best scores</li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-plum" /> Secure Paystack payment</li>
                </ul>
              </div>
              <Link
                to="/practice"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-800 transition hover:bg-slate-50"
              >
                <KeyRound className="h-4 w-4" /> Get a Practice CBT PIN
              </Link>
            </Card>
          </div>
        </section>

        {/* Admissions */}
        <section id="admissions" className="border-y border-slate-200 bg-white">
          <div className="mx-auto grid max-w-none items-center gap-8 px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20 lg:grid-cols-2">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Admissions</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-plum sm:text-3xl">
                Apply, track and check your result
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Buy a registration PIN when applications are open, complete your admission form,
                follow your status from submission to admission, and check your published result
                with your exam number and date of birth.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to={admissionsOpen ? '/apply' : '/progress'}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum px-5 text-sm font-bold text-white transition hover:bg-plum-light"
                >
                  <GraduationCap className="h-4 w-4" />
                  {admissionsOpen ? 'Start application' : 'Track application'}
                </Link>
                <Link
                  to="/results"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 px-5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <FileSearch className="h-4 w-4" /> Check my result
                </Link>
              </div>
              <p className="mt-4 text-xs text-slate-500">
                Need help? Contact the admissions office with your application number, or use the
                support contacts on the Practice page for PIN issues.
              </p>
            </div>
            <SessionPanel session={session.data} />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-10 xl:px-14 sm:py-20">
          <div className="text-center">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Questions</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-plum sm:text-3xl">
              Frequently asked
            </h2>
          </div>
          <div className="mt-8 space-y-3">
            {FAQ.map(({ question, answer }) => (
              <details
                key={question}
                className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm open:border-plum/25"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-slate-900">
                  {question}
                  <span className="text-lg font-black text-plum transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-plum text-white">
          <div className="mx-auto flex max-w-none flex-col items-center gap-5 px-4 py-12 text-center sm:px-6 lg:px-10 xl:px-14 sm:py-16">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              Ready to test yourself?
            </h2>
            <p className="max-w-xl text-sm text-white/80">
              Jump into a free timed demo now, or unlock real past-question papers with a Practice
              CBT PIN.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/exam?demo=1"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-gold px-6 text-sm font-black text-plum transition hover:bg-gold-light"
              >
                <PlayCircle className="h-4 w-4" /> Start free demo
              </Link>
              <Link
                to="/practice"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-6 text-sm font-bold text-white transition hover:bg-white/20"
              >
                <KeyRound className="h-4 w-4" /> Unlock past questions
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-none px-4 py-10 sm:px-6 lg:px-10 xl:px-14">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 object-contain" />
              <div>
                <p className="text-sm font-black text-plum">{schoolName}</p>
                <p className="text-xs text-slate-500">{tagline}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-slate-600">
              <Link to="/exams" className="hover:text-plum">Exams</Link>
              <Link to="/exam?demo=1" className="hover:text-plum">Demo CBT</Link>
              <Link to="/practice" className="hover:text-plum">Practice PIN</Link>
              <Link to="/resources" className="hover:text-plum">Resources</Link>
              <Link to="/plans" className="hover:text-plum">Plans</Link>
              <Link to="/results" className="hover:text-plum">Results</Link>
              <Link to="/progress" className="hover:text-plum">Application status</Link>
              <Link to="/login" className="hover:text-plum">Staff sign in</Link>
            </div>
          </div>
          <p className="mt-8 border-t border-slate-100 pt-5 text-center text-xs text-slate-400">
            Payments are processed securely by Paystack. Candidate results require your examination
            number and date of birth.
          </p>
        </div>
      </footer>
    </div>
  );
}
