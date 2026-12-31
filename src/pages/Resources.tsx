import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calculator, Clock, Download, FileText, Lightbulb, PlayCircle, Target } from 'lucide-react';
import { Badge, Card } from '@/components/ui';

const GUIDES = [
  {
    icon: Clock,
    title: 'CBT exam-day checklist',
    body: 'Arrive early, confirm your exam number/login details, read instructions first, and pace yourself. Answer easy questions first, then return to flagged ones.',
    tag: 'Exam tips',
  },
  {
    icon: Target,
    title: 'How to practise effectively',
    body: 'Take a timed demo, review every wrong answer, note the topic, then retry after revision. Track your percentage, not just raw score.',
    tag: 'Study method',
  },
  {
    icon: Calculator,
    title: 'Mathematics & formulas',
    body: 'Keep a small formula sheet for areas, volumes, simple interest, speed-distance-time, and algebra rules. Practice showing working before selecting options.',
    tag: 'Revision',
  },
  {
    icon: FileText,
    title: 'English & comprehension',
    body: 'Read the question before the passage. For lexis/structure, watch tense agreement, prepositions, and nearest-in-meaning context.',
    tag: 'Revision',
  },
  {
    icon: Lightbulb,
    title: 'JAMB/UTME strategy',
    body: 'Use timed practice to build speed. Don’t spend too long on one question. Eliminate wrong options and make your best choice before moving on.',
    tag: 'UTME',
  },
  {
    icon: BookOpen,
    title: 'WAEC/NECO strategy',
    body: 'Practise objective questions by topic and year where available. Read instructions carefully and confirm the number of required answers.',
    tag: 'SSCE',
  },
];

const DOWNLOADS = [
  { name: 'Study planner (weekly)', note: 'Printable weekly plan: subjects, topics, timed practice, review.', href: '/resources/study-planner.html' },
];

export default function Resources() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-none items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10 xl:px-14">
          <Link to="/" className="flex items-center gap-3">
            <img src="/brand/crest.png" alt="" className="h-9 w-9 object-contain" />
            <div>
              <p className="text-sm font-black text-plum">CBT Master Panel</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Learning resources</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/plans" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Plans</Link>
            <Link to="/exam?demo=1" className="inline-flex items-center gap-2 rounded-lg bg-plum px-4 py-2 text-sm font-bold text-white hover:bg-plum-light">
              <PlayCircle className="h-4 w-4" /> Try demo
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-none space-y-10 px-4 py-10 sm:px-6 lg:px-10 xl:px-14 sm:py-14">
        <div className="max-w-2xl">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-electric">Resource library</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-plum sm:text-4xl">Study smarter for every exam</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Practical revision guides and exam strategies you can use right now. Pair these with free demo CBT practice and real past-question PIN papers.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GUIDES.map(({ icon: Icon, title, body, tag }) => (
            <Card key={title} className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-plum/10 text-plum"><Icon className="h-5 w-5" /></span>
                <Badge tone="slate">{tag}</Badge>
              </div>
              <h2 className="text-base font-black text-slate-900">{title}</h2>
              <p className="text-sm leading-relaxed text-slate-600">{body}</p>
            </Card>
          ))}
        </div>

        <Card className="space-y-4 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Downloads</p>
            <h2 className="mt-1 text-lg font-black text-slate-900">Helpful files</h2>
          </div>
          <div className="space-y-3">
            {DOWNLOADS.map((item) => (
              <a key={item.name} href={item.href} download className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 hover:bg-slate-50">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">{item.note}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-plum"><Download className="h-4 w-4" /> Download</span>
              </a>
            ))}
          </div>
          <p className="text-xs text-slate-500">More school-approved notes and past-material downloads can be added by administrators.</p>
        </Card>

        <div className="rounded-2xl bg-plum px-6 py-8 text-white sm:px-8">
          <h2 className="text-2xl font-black">Ready to practice?</h2>
          <p className="mt-2 max-w-xl text-sm text-white/80">Use a free demo to test your speed, then unlock real past-question papers with a Practice CBT PIN.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/exam?demo=1" className="inline-flex items-center gap-2 rounded-lg bg-gold px-5 py-3 text-sm font-black text-plum hover:bg-gold-light"><PlayCircle className="h-4 w-4" /> Start free demo</Link>
            <Link to="/practice" className="inline-flex items-center gap-2 rounded-lg border border-white/25 px-5 py-3 text-sm font-bold text-white hover:bg-white/10">Get Practice PIN <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </main>
    </div>
  );
}
