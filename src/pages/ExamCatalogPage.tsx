import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, GraduationCap, KeyRound, LockKeyhole, PlayCircle } from 'lucide-react';
import { Badge, Card } from '@/components/ui';
import { categoryLabel } from '@/lib/examCatalog';
import { DEMO_EXAMS } from '@/data/demoExams';

const EXTRA_CATEGORIES = [
  { code: 'NABTEB', label: 'NABTEB', body: 'Trade and technical examination preparation with free demo practice.' },
  { code: 'COMMON_ENTRANCE', label: 'Common Entrance', body: 'Foundational practice for pupils preparing for entrance examinations.' },
  { code: 'BECE', label: 'BECE / Junior WAEC', body: 'Junior secondary exam practice covering English and general studies.' },
];

export default function ExamCatalogPage() {
  const demoCards = DEMO_EXAMS.filter((item) => !item.id.startsWith('demo-neco') && !item.id.startsWith('demo-bece') && !item.id.startsWith('demo-nabteb'));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-none items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10 xl:px-14">
          <Link to="/" className="flex items-center gap-3">
            <img src="/brand/crest.png" alt="" className="h-9 w-9 object-contain" />
            <div>
              <p className="text-sm font-black text-plum">CBT Master Panel</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Exam catalogue</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/plans" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Plans</Link>
            <Link to="/resources" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Resources</Link>
            <Link to="/exam?demo=1" className="inline-flex items-center gap-2 rounded-lg bg-plum px-4 py-2 text-sm font-bold text-white hover:bg-plum-light">
              <PlayCircle className="h-4 w-4" /> Try demo
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-none space-y-10 px-4 py-10 sm:px-6 lg:px-10 xl:px-14 sm:py-14">
        <div className="max-w-2xl">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Exam catalogue</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-plum sm:text-4xl">Choose your exam and start practising</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Every demo is free and timed. Real past-question papers are grouped by category and year after you unlock a Practice CBT PIN/token.
          </p>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-black text-plum">Free demo categories</h2>
            <Badge tone="green">Free</Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {demoCards.map((exam) => (
              <Card key={exam.id} className="flex flex-col justify-between space-y-4 p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-plum/10 text-plum"><GraduationCap className="h-5 w-5" /></span>
                    <Badge tone="blue">{exam.questions.length} questions</Badge>
                  </div>
                  <h3 className="mt-3 text-base font-black text-slate-900">{exam.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{exam.subject} · {exam.duration} minutes</p>
                </div>
                <Link to="/exam?demo=1" className="inline-flex items-center justify-center gap-2 rounded-lg bg-plum/5 px-4 py-2.5 text-sm font-bold text-plum hover:bg-plum hover:text-white">
                  Start demo <ArrowRight className="h-4 w-4" />
                </Link>
              </Card>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-black text-plum">Real past-question papers</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EXTRA_CATEGORIES.map((item) => (
              <Card key={item.code} className="p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><BookOpen className="h-5 w-5" /></span>
                <p className="mt-3 text-base font-black text-slate-900">{categoryLabel(item.code) || item.label}</p>
                <p className="mt-1 text-sm text-slate-500">{item.body}</p>
              </Card>
            ))}
          </div>
          <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-black text-slate-900">Published real papers by category and year</p>
              <p className="mt-1 text-xs text-slate-500">WAEC, NECO, JAMB, BECE, NABTEB, GCE, Common Entrance, Post-UTME, Job Aptitude and more. Year selection is on Read CBT Test.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/read-cbt-test" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light"><LockKeyhole className="h-4 w-4" /> Read CBT Test</Link>
              <Link to="/practice" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"><KeyRound className="h-4 w-4" /> Get PIN</Link>
            </div>
          </Card>
        </section>
      </main>
    </div>
  );
}
