import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, LockKeyhole, PlayCircle, Sparkles, Users } from 'lucide-react';
import { Badge, Card } from '@/components/ui';

const FREE = [
  'Free demo CBT practice (timed)',
  'Instant demo answer review',
  'Basic study tips and resources',
  'Admission result checking',
  'Application tracking',
];

const PAID = [
  'Real past-question papers (PIN/token)',
  'Category and year selection',
  'Saved attempts and best score',
  'Timed CBT simulation',
  'Secure Paystack payment',
];

const SCHOOL = [
  'Recruitment and admission CBT workflows',
  'Staff/admin portal roles',
  'PIN and payment records',
  'Results and reports',
  'School-branded portal setup',
];

export default function Plans() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-none items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10 xl:px-14">
          <Link to="/" className="flex items-center gap-3">
            <img src="/brand/crest.png" alt="" className="h-9 w-9 object-contain" />
            <div>
              <p className="text-sm font-black text-plum">CBT Master Panel</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Plans</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/resources" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Resources</Link>
            <Link to="/exam?demo=1" className="inline-flex items-center gap-2 rounded-lg bg-plum px-4 py-2 text-sm font-bold text-white hover:bg-plum-light">
              <PlayCircle className="h-4 w-4" /> Try demo
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-none space-y-10 px-4 py-10 sm:px-6 lg:px-10 xl:px-14 sm:py-14">
        <div className="max-w-2xl">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Simple pricing</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-plum sm:text-4xl">Start free. Unlock real practice when ready.</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Demo practice is free. Real past-question papers use a Practice CBT PIN/token. School and recruitment features are managed by the institution.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="space-y-5 p-6">
            <div>
              <Badge tone="blue"><Sparkles className="mr-1 inline h-3 w-3" /> Free</Badge>
              <h2 className="mt-3 text-xl font-black text-slate-900">Demo Practice</h2>
              <p className="mt-1 text-sm text-slate-500">For students exploring the CBT experience.</p>
              <p className="mt-4 text-3xl font-black text-plum">₦0</p>
            </div>
            <ul className="space-y-2 text-sm text-slate-700">
              {FREE.map((item) => (
                <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{item}</span></li>
              ))}
            </ul>
            <Link to="/exam?demo=1" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum text-sm font-bold text-white hover:bg-plum-light">
              <PlayCircle className="h-4 w-4" /> Start free demo
            </Link>
          </Card>

          <Card className="space-y-5 border-plum/20 p-6 shadow-md">
            <div>
              <Badge tone="amber"><LockKeyhole className="mr-1 inline h-3 w-3" /> Most used</Badge>
              <h2 className="mt-3 text-xl font-black text-slate-900">Real Past Questions</h2>
              <p className="mt-1 text-sm text-slate-500">For serious exam preparation with saved scores.</p>
              <p className="mt-4 text-3xl font-black text-plum">PIN / Token</p>
              <p className="mt-1 text-xs text-slate-500">Price is set by the school on the Practice page.</p>
            </div>
            <ul className="space-y-2 text-sm text-slate-700">
              {PAID.map((item) => (
                <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-plum" /><span>{item}</span></li>
              ))}
            </ul>
            <Link to="/practice" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-gold text-sm font-black text-plum hover:bg-gold-light">
              <LockKeyhole className="h-4 w-4" /> Get Practice PIN
            </Link>
          </Card>

          <Card className="space-y-5 p-6">
            <div>
              <Badge tone="slate"><Building2 className="mr-1 inline h-3 w-3" /> Institutions</Badge>
              <h2 className="mt-3 text-xl font-black text-slate-900">School / Recruitment</h2>
              <p className="mt-1 text-sm text-slate-500">For schools and organisations running assessments.</p>
              <p className="mt-4 text-3xl font-black text-plum">Custom</p>
            </div>
            <ul className="space-y-2 text-sm text-slate-700">
              {SCHOOL.map((item) => (
                <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" /><span>{item}</span></li>
              ))}
            </ul>
            <Link to="/login" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-800 hover:bg-slate-50">
              <Users className="h-4 w-4" /> Staff sign in
            </Link>
          </Card>
        </div>

        <Card className="p-5">
          <p className="text-sm font-bold text-slate-900">Important notes</p>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            <li>• Demo scores are for practice and are not saved to your official record.</li>
            <li>• Real practice scores are saved to your account when you use a valid Practice CBT PIN/token.</li>
            <li>• Admission registration PINs are different from Practice CBT PINs.</li>
          </ul>
          <Link to="/resources" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-plum hover:underline">
            See study resources <ArrowRight className="h-4 w-4" />
          </Link>
        </Card>
      </main>
    </div>
  );
}
