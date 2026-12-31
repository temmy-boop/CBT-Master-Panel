import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookmarkX,
  LockKeyhole,
  PlayCircle,
  RotateCcw,
  Target,
  Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { categoryLabel } from '@/lib/examCatalog';
import { listBookmarks, listDemoAttempts, removeBookmark } from '@/lib/studyStore';
import { Alert, Badge, Card, Spinner } from '@/components/ui';

interface PracticeTest {
  id: string;
  title: string;
  subject: string | null;
  category: string;
  year: number | null;
  duration: number;
  questions: number;
  attempts: number | null;
  best_score: number | null;
}

function percent(score: number, total: number): number {
  return total > 0 ? Math.round((score / total) * 100) : 0;
}

export default function Learning() {
  const [tick, setTick] = useState(0);
  const demoAttempts = useMemo(() => listDemoAttempts(), [tick]);
  const bookmarks = useMemo(() => listBookmarks(), [tick]);

  const practice = useQuery({
    queryKey: ['learning', 'practice-tests'],
    queryFn: async (): Promise<PracticeTest[]> => {
      const { data, error } = await supabase.rpc('practice_tests');
      if (error) throw error;
      return (data ?? []) as PracticeTest[];
    },
  });

  const stats = useMemo(() => {
    const tests = practice.data ?? [];
    const attempted = tests.filter((t) => (t.attempts ?? 0) > 0);
    const bests = attempted
      .filter((t) => t.best_score !== null && t.questions > 0)
      .map((t) => percent(t.best_score ?? 0, t.questions));
    const demoAvg = demoAttempts.length
      ? Math.round(demoAttempts.reduce((sum, a) => sum + percent(a.score, a.total), 0) / demoAttempts.length)
      : null;
    const demoBest = demoAttempts.length
      ? Math.max(...demoAttempts.map((a) => percent(a.score, a.total)))
      : null;
    return {
      demoCount: demoAttempts.length,
      demoAvg,
      demoBest,
      practicePapers: tests.length,
      practiceAttempted: attempted.length,
      practiceBest: bests.length ? Math.max(...bests) : null,
    };
  }, [practice.data, demoAttempts]);

  const weakDemo = useMemo(() => {
    const byCategory = new Map<string, { category: string; total: number; score: number; count: number }>();
    for (const a of demoAttempts) {
      const key = a.category || 'GENERIC';
      const row = byCategory.get(key) ?? { category: key, total: 0, score: 0, count: 0 };
      row.total += a.total;
      row.score += a.score;
      row.count += 1;
      byCategory.set(key, row);
    }
    return Array.from(byCategory.values())
      .map((r) => ({ ...r, pct: percent(r.score, r.total) }))
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 4);
  }, [demoAttempts]);

  const recommended = useMemo(() => {
    const tests = (practice.data ?? []).filter((t) => t.questions > 0);
    const notTried = tests.filter((t) => (t.attempts ?? 0) === 0).slice(0, 4);
    if (notTried.length > 0) return { title: 'Try these next', items: notTried, reason: 'Not attempted yet' as const };
    const low = tests
      .filter((t) => t.best_score !== null)
      .map((t) => ({ test: t, pct: percent(t.best_score ?? 0, t.questions) }))
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 4)
      .map((x) => x.test);
    return { title: 'Improve these scores', items: low, reason: 'Room to improve' as const };
  }, [practice.data]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Learning centre</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-plum">Your study progress</h1>
          <p className="mt-1 text-sm text-slate-500">
            Real practice scores come from your account. Demo results are saved on this device only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/exam?demo=1" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light">
            <PlayCircle className="h-4 w-4" /> Demo CBT
          </Link>
          <Link to="/read-cbt-test" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">
            <LockKeyhole className="h-4 w-4" /> Real past questions
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Demo tests taken</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{stats.demoCount}</p>
          <p className="mt-1 text-xs text-slate-500">On this device</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Demo average</p>
          <p className="mt-1 text-2xl font-black text-plum">{stats.demoAvg === null ? '-' : `${stats.demoAvg}%`}</p>
          <p className="mt-1 text-xs text-slate-500">Best {stats.demoBest === null ? '-' : `${stats.demoBest}%`}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Real papers attempted</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{practice.isLoading ? '…' : stats.practiceAttempted}</p>
          <p className="mt-1 text-xs text-slate-500">{stats.practicePapers} published papers available</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Best real score</p>
          <p className="mt-1 text-2xl font-black text-emerald-700">{practice.isLoading ? '…' : stats.practiceBest === null ? '-' : `${stats.practiceBest}%`}</p>
          <p className="mt-1 text-xs text-slate-500">From saved account attempts</p>
        </Card>
      </div>

      {practice.isError && <Alert tone="error">{(practice.error as Error).message}</Alert>}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="space-y-4 lg:col-span-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Recent demo practice</p>
              <h2 className="text-base font-black text-slate-900">Last attempts (this device)</h2>
            </div>
            <BarChart3 className="h-5 w-5 text-slate-300" />
          </div>
          {demoAttempts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              <p className="font-semibold text-slate-800">No demo attempts yet.</p>
              <p className="mt-1">Take a free demo test to see your score history here.</p>
              <Link to="/exam?demo=1" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-plum hover:underline">
                Start a demo <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {demoAttempts.slice(0, 6).map((a) => {
                const pct = percent(a.score, a.total);
                return (
                  <div key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{a.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {categoryLabel(a.category)} · {new Date(a.completedAt).toLocaleDateString()} · {a.answered}/{a.total} answered
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-sm font-black ${pct >= 50 ? 'text-emerald-700' : 'text-amber-700'}`}>{pct}%</p>
                      <p className="text-xs text-slate-400">{a.score}/{a.total}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="space-y-4 lg:col-span-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Focus areas</p>
            <h2 className="text-base font-black text-slate-900">Where to revise</h2>
          </div>
          {weakDemo.length === 0 ? (
            <p className="text-sm text-slate-500">Take demo tests in different categories to see your weaker areas.</p>
          ) : (
            <div className="space-y-3">
              {weakDemo.map((row) => (
                <div key={row.category}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{categoryLabel(row.category)}</span>
                    <span className={`font-bold ${row.pct >= 50 ? 'text-emerald-700' : 'text-amber-700'}`}>{row.pct}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${row.pct >= 70 ? 'bg-emerald-500' : row.pct >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${row.pct}%` }} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{row.count} demo attempt{row.count === 1 ? '' : 's'}</p>
                </div>
              ))}
            </div>
          )}
          <div className="rounded-xl bg-plum/5 p-3 text-xs leading-relaxed text-slate-600">
            <Target className="mr-1 inline h-3.5 w-3.5 text-plum" />
            Focus on categories below 50% first, then retake a demo to confirm improvement.
          </div>
        </Card>
      </div>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Recommended next</p>
            <h2 className="text-base font-black text-slate-900">{recommended.title}</h2>
            <p className="mt-1 text-sm text-slate-500">Based on your saved real-practice attempts.</p>
          </div>
          <Badge tone="blue">Account-based</Badge>
        </div>
        {practice.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500"><Spinner /> Loading recommendations...</div>
        ) : recommended.items.length === 0 ? (
          <p className="text-sm text-slate-500">No published real papers found yet. Try a free demo while papers are being published.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recommended.items.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="slate">{categoryLabel(t.category)}</Badge>
                  {(t.attempts ?? 0) === 0 ? (
                    <span className="text-[11px] font-semibold text-plum">Not attempted</span>
                  ) : (
                    <span className="text-[11px] font-semibold text-amber-700">Best {percent(t.best_score ?? 0, t.questions)}%</span>
                  )}
                </div>
                <p className="mt-2 text-sm font-bold text-slate-900">{t.title}</p>
                <p className="mt-1 text-xs text-slate-500">{t.questions} questions · {t.duration} min</p>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to="/read-cbt-test" className="inline-flex items-center gap-1 text-sm font-bold text-plum hover:underline">
            Open Read CBT Test <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Revision list</p>
            <h2 className="text-base font-black text-slate-900">Saved demo questions</h2>
            <p className="mt-1 text-sm text-slate-500">Questions you saved during demo review (stored on this device).</p>
          </div>
          <Badge tone="slate">{bookmarks.length} saved</Badge>
        </div>
        {bookmarks.length === 0 ? (
          <p className="text-sm text-slate-500">No saved questions yet. After a demo, use “Save for revision” on any question you missed.</p>
        ) : (
          <div className="space-y-3">
            {bookmarks.slice(0, 8).map((b) => (
              <div key={b.key} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-400">{categoryLabel(b.category)} · {b.subject}</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{b.text}</p>
                    <p className="mt-2 text-xs text-emerald-700"><span className="font-bold">Correct:</span> {b.options[b.correctOption]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { removeBookmark(b.examId, b.questionId); setTick((v) => v + 1); }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                  >
                    <BookmarkX className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <Trophy className="h-5 w-5 text-gold-dark" />
          <p className="mt-2 text-sm font-bold text-slate-900">Build a streak</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">Take one short demo daily to build speed and confidence.</p>
        </Card>
        <Card className="p-4">
          <RotateCcw className="h-5 w-5 text-plum" />
          <p className="mt-2 text-sm font-bold text-slate-900">Retry weak areas</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">Use demo review to understand misses, then retry the same category.</p>
        </Card>
        <Card className="p-4">
          <BookOpen className="h-5 w-5 text-electric" />
          <p className="mt-2 text-sm font-bold text-slate-900">Study resources</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">Use the resources page for exam-day tips and revision guides.</p>
          <Link to="/resources" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline">View resources <ArrowRight className="h-3.5 w-3.5" /></Link>
        </Card>
      </div>
    </div>
  );
}
