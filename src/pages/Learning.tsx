import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  BookmarkX,
  Eye,
  EyeOff,
  Flame,
  GraduationCap,
  LockKeyhole,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SELECT_CLASS, categoryLabel } from '@/lib/examCatalog';
import {
  buildRecentPractice,
  collectMissedQuestionStats,
  computeLearningAnalytics,
} from '@/lib/learningEngine';
import {
  listBookmarks,
  listDemoAttempts,
  listLearningSessions,
  removeBookmark,
} from '@/lib/studyStore';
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

function barColor(pct: number): string {
  return pct >= 70 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-400' : 'bg-rose-400';
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function Learning() {
  const [tick, setTick] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [daysFilter, setDaysFilter] = useState<string>('all');
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const demoAttempts = useMemo(() => {
    void tick;
    return listDemoAttempts();
  }, [tick]);
  const learningSessions = useMemo(() => {
    void tick;
    return listLearningSessions();
  }, [tick]);
  const bookmarks = useMemo(() => {
    void tick;
    return listBookmarks();
  }, [tick]);

  const practice = useQuery({
    queryKey: ['learning', 'practice-tests'],
    queryFn: async (): Promise<PracticeTest[]> => {
      const { data, error } = await supabase.rpc('practice_tests');
      if (error) throw error;
      return (data ?? []) as PracticeTest[];
    },
  });

  const daysNumber = daysFilter === 'all' ? null : Number(daysFilter);

  const allTimeAnalytics = useMemo(
    () => computeLearningAnalytics({ demoAttempts, learningSessions }),
    [demoAttempts, learningSessions],
  );

  const analytics = useMemo(
    () =>
      computeLearningAnalytics({
        demoAttempts,
        learningSessions,
        category: categoryFilter,
        subject: subjectFilter,
        days: daysNumber,
      }),
    [demoAttempts, learningSessions, categoryFilter, subjectFilter, daysNumber],
  );

  const missedStats = useMemo(
    () => collectMissedQuestionStats(demoAttempts, learningSessions),
    [demoAttempts, learningSessions],
  );

  const recent = useMemo(
    () => buildRecentPractice(demoAttempts, learningSessions, 6),
    [demoAttempts, learningSessions],
  );

  const subjectOptions = useMemo(
    () => allTimeAnalytics.bySubject.map((s) => s.label).sort((a, b) => a.localeCompare(b)),
    [allTimeAnalytics],
  );
  const categoryOptions = useMemo(
    () =>
      [...allTimeAnalytics.byCategory]
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((c) => ({ code: c.key, label: c.label })),
    [allTimeAnalytics],
  );

  const paidStats = useMemo(() => {
    const tests = practice.data ?? [];
    const attempted = tests.filter((t) => (t.attempts ?? 0) > 0);
    const totalAttempts = tests.reduce((sum, t) => sum + (t.attempts ?? 0), 0);
    const bests = attempted
      .filter((t) => t.best_score !== null && t.questions > 0)
      .map((t) => percent(t.best_score ?? 0, t.questions));
    return {
      papers: tests.length,
      attempted: attempted.length,
      totalAttempts,
      best: bests.length ? Math.max(...bests) : null,
    };
  }, [practice.data]);

  const recommended = useMemo(() => {
    const tests = (practice.data ?? []).filter((t) => t.questions > 0);
    const notTried = tests.filter((t) => (t.attempts ?? 0) === 0).slice(0, 4);
    if (notTried.length > 0) {
      return { title: 'Try these next', items: notTried, reason: 'Not attempted yet' };
    }
    const low = tests
      .filter((t) => t.best_score !== null)
      .map((t) => ({ test: t, pct: percent(t.best_score ?? 0, t.questions) }))
      .sort((a, b) => a.pct - b.pct || a.test.title.localeCompare(b.test.title))
      .slice(0, 4);
    return {
      title: low.some((x) => x.pct < 80) ? 'Improve these scores' : 'Keep these scores sharp',
      items: low.map((x) => x.test),
      reason: 'Based on best recorded score',
    };
  }, [practice.data]);

  const subjectRows = useMemo(
    () => [...analytics.bySubject].sort((a, b) => a.scorePct - b.scorePct || b.questionsPresented - a.questionsPresented),
    [analytics.bySubject],
  );
  const maxActivityQuestions = Math.max(1, ...analytics.activity.map((a) => a.questions));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Learning centre</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-plum sm:text-3xl">Your study progress</h1>
          <p className="mt-1 text-sm text-slate-500">
            Streaks, scores and weak areas are computed from real practice on this account and device — never demo placeholders.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/learning/practice"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white shadow-sm hover:bg-plum-light"
          >
            <Sparkles className="h-4 w-4" /> Learning Mode
          </Link>
          <Link
            to="/exam?demo=1"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            <PlayCircle className="h-4 w-4" /> Demo CBT
          </Link>
          <Link
            to="/read-cbt-test"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            <LockKeyhole className="h-4 w-4" /> Real past questions
          </Link>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Filter on-device demo &amp; Learning Mode analytics</p>
          {(categoryFilter !== 'all' || subjectFilter !== 'all' || daysFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setSubjectFilter('all');
                setDaysFilter('all');
              }}
              className="text-xs font-bold text-plum hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="lc-category" className="mb-1 block text-[11px] font-semibold text-slate-500">Category</label>
            <select
              id="lc-category"
              className={SELECT_CLASS}
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setSubjectFilter('all');
              }}
            >
              <option value="all">All categories</option>
              {categoryOptions.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lc-subject" className="mb-1 block text-[11px] font-semibold text-slate-500">Subject group</label>
            <select
              id="lc-subject"
              className={SELECT_CLASS}
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
            >
              <option value="all">All subjects</option>
              {subjectOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lc-range" className="mb-1 block text-[11px] font-semibold text-slate-500">Date range</label>
            <select
              id="lc-range"
              className={SELECT_CLASS}
              value={daysFilter}
              onChange={(e) => setDaysFilter(e.target.value)}
            >
              <option value="all">All recorded time</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </div>
        </div>
      </Card>

      {/* KPI cards — 0 values below come from a readable local store (real zeros). */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" data-testid="learning-kpis">
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Sessions</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{analytics.sessionCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{analytics.demoSessionCount} demo · {analytics.learningSessionCount} mode</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Mean score</p>
          <p className="mt-1 text-2xl font-black text-plum">{analytics.meanScorePct === null ? '—' : `${analytics.meanScorePct}%`}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{analytics.sessionCount > 0 ? 'Average per session' : 'No sessions in range'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Answered</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{analytics.questionsAnswered}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">of {analytics.questionsPresented} presented</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Correct</p>
          <p className="mt-1 text-2xl font-black text-emerald-700">{analytics.correctCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Right answers</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Incorrect</p>
          <p className="mt-1 text-2xl font-black text-rose-600">{analytics.incorrectCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Wrong answers</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Unanswered</p>
          <p className="mt-1 text-2xl font-black text-slate-700">{analytics.unansweredCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Skipped or left blank</p>
        </Card>
      </div>

      {/* Streak + 14-day activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="flex flex-col justify-between bg-gradient-to-br from-white to-amber-50/40 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700">
                <Flame className="h-4 w-4" /> Study streak
              </p>
              <p className="mt-2 text-4xl font-black tabular-nums text-slate-900">
                {allTimeAnalytics.streak.current} <span className="text-base font-bold text-slate-500">day{allTimeAnalytics.streak.current === 1 ? '' : 's'}</span>
              </p>
            </div>
            <Badge tone={allTimeAnalytics.streak.practisedToday ? 'green' : 'amber'}>
              {allTimeAnalytics.streak.practisedToday ? 'Practised today' : allTimeAnalytics.streak.current > 0 ? 'Due today' : 'Start today'}
            </Badge>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
              <p className="text-slate-500">Longest streak</p>
              <p className="mt-0.5 text-lg font-black text-slate-900">{allTimeAnalytics.streak.longest} day{allTimeAnalytics.streak.longest === 1 ? '' : 's'}</p>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
              <p className="text-slate-500">Active days</p>
              <p className="mt-0.5 text-lg font-black text-slate-900">{allTimeAnalytics.streak.activeDays}</p>
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Computed from distinct calendar days of your recorded demo &amp; Learning Mode sessions on this device (all categories, all time). A streak stays alive until the end of the day after your last study day.
          </p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Last 14 days</p>
              <h2 className="text-base font-black text-slate-900">Questions practised per day</h2>
            </div>
            <BarChart3 className="h-5 w-5 text-slate-300" />
          </div>
          <div className="mt-4 flex h-32 items-end gap-1.5 sm:gap-2" data-testid="activity-chart">
            {analytics.activity.map((d) => {
              const heightPct = d.questions > 0 ? Math.max(12, Math.round((d.questions / maxActivityQuestions) * 100)) : 4;
              return (
                <div key={d.dateKey} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[9px] font-bold text-slate-500">{d.questions > 0 ? d.questions : ''}</span>
                  <div
                    className={`w-full rounded-t-md transition-all ${d.questions > 0 ? 'bg-plum/80' : 'bg-slate-100'}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${d.label}: ${d.questions} question${d.questions === 1 ? '' : 's'} across ${d.sessions} session${d.sessions === 1 ? '' : 's'}`}
                    aria-label={`${d.label}: ${d.questions} questions`}
                  />
                  <span className="w-full truncate text-center text-[9px] text-slate-400">{d.label.split(' ')[0]}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-slate-400">
            <span>{analytics.activity[0]?.label}</span>
            <span>{analytics.activity[analytics.activity.length - 1]?.label}</span>
          </div>
        </Card>
      </div>

      {/* Revision centre action cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black text-slate-900">Incorrect-answer &amp; revision centre</h2>
          <Badge tone="blue">Demo questions only</Badge>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Card className="flex flex-col justify-between gap-4 border-rose-100 p-5">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <RotateCcw className="h-5 w-5" />
              </span>
              <p className="mt-3 text-base font-black text-slate-900">Retry incorrect questions</p>
              <p className="mt-1 text-sm font-bold text-rose-700">
                {missedStats.unresolved.length} question{missedStats.unresolved.length === 1 ? '' : 's'} currently unresolved
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {missedStats.resolved.length} question{missedStats.resolved.length === 1 ? '' : 's'} previously missed and mastered since your last correct answer. A question leaves this list only when you get it right most recently.
              </p>
            </div>
            {missedStats.unresolved.length > 0 ? (
              <Link
                to="/learning/practice?mode=retry"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light"
              >
                Start retry session <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                to="/learning/practice?mode=random"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Practise a fresh set <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </Card>

          <Card className="flex flex-col justify-between gap-4 p-5">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <BookmarkCheck className="h-5 w-5" />
              </span>
              <p className="mt-3 text-base font-black text-slate-900">Practise saved questions</p>
              <p className="mt-1 text-sm font-bold text-plum">{bookmarks.length} bookmarked question{bookmarks.length === 1 ? '' : 's'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Turn your bookmarks into an untimed quiz. Correct answers stay hidden until you choose an option.
              </p>
            </div>
            {bookmarks.length > 0 ? (
              <Link
                to="/learning/practice?mode=bookmarks"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light"
              >
                Quiz my bookmarks <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <p className="text-xs font-semibold text-slate-400">Bookmark questions during Learning Mode or demo review to unlock this.</p>
            )}
          </Card>

          <Card className="flex flex-col justify-between gap-4 p-5 sm:col-span-2 xl:col-span-1">
            <div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-plum/10 text-plum">
                <Sparkles className="h-5 w-5" />
              </span>
              <p className="mt-3 text-base font-black text-slate-900">Learning Mode studio</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Drill a specific subject, pick one demo paper, shuffle options, or take a random mixed set with instant feedback and zero time pressure.
              </p>
            </div>
            <Link
              to="/learning/practice"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-plum/30 bg-plum/5 px-4 text-sm font-bold text-plum hover:bg-plum/10"
            >
              Open Learning Mode <ArrowRight className="h-4 w-4" />
            </Link>
          </Card>
        </div>
      </section>

      {/* Subject & category performance */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Performance by subject group</p>
              <h2 className="text-base font-black text-slate-900">Weakest areas first</h2>
            </div>
            <Target className="h-5 w-5 text-plum" />
          </div>
          {subjectRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              No subject performance in this filter yet. Complete a demo or a Learning Mode session to see which subjects need attention.
            </div>
          ) : (
            <div className="space-y-3.5" data-testid="subject-breakdown">
              {subjectRows.map((row, idx) => (
                <div key={row.key} className="rounded-xl border border-slate-100 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{row.label}</span>
                      {idx === 0 && subjectRows.length > 1 && row.scorePct < 60 && <Badge tone="red">Focus first</Badge>}
                    </div>
                    <span className={`font-black ${row.scorePct >= 70 ? 'text-emerald-700' : row.scorePct >= 50 ? 'text-amber-700' : 'text-rose-600'}`}>
                      {row.scorePct}% ({row.correct}/{row.questionsPresented})
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${barColor(row.scorePct)}`} style={{ width: `${row.scorePct}%` }} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>{row.questionsAnswered} answered · {row.incorrect} wrong · {row.unanswered} skipped</span>
                    <Link
                      to={`/learning/practice?mode=subject&subject=${encodeURIComponent(row.label)}`}
                      className="font-bold text-plum hover:underline"
                    >
                      Practise subject
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Performance by category</p>
              <h2 className="text-base font-black text-slate-900">Examination bodies</h2>
            </div>
            <GraduationCap className="h-5 w-5 text-plum" />
          </div>
          {analytics.byCategory.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              No category data in this filter yet.
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.byCategory.map((row) => (
                <div key={row.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{row.label}</span>
                    <span className="font-bold text-slate-800">{row.scorePct}% · {row.correct}/{row.questionsPresented}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${barColor(row.scorePct)}`} style={{ width: `${row.scorePct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-slate-100 pt-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Recent practice sessions</p>
            {recent.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No sessions recorded on this device yet.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {recent.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">{r.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {r.kind === 'learning' ? 'Learning Mode' : categoryLabel(r.category)} · {formatDateTime(r.completedAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`font-black ${percent(r.score, r.total) >= 50 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {percent(r.score, r.total)}%
                      </p>
                      <p className="text-[10px] text-slate-400">{r.score}/{r.total} · {r.answered} answered</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Bookmarks with hidden answers */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Revision list</p>
            <h2 className="text-base font-black text-slate-900">Saved demo questions</h2>
            <p className="mt-1 text-sm text-slate-500">
              Answers are hidden by default so you can test recall first. Stored on this device only.
            </p>
          </div>
          <Badge tone="slate">{bookmarks.length} saved</Badge>
        </div>
        {bookmarks.length === 0 ? (
          <p className="text-sm text-slate-500">No saved questions yet. Use the Bookmark button in Learning Mode or “Save for revision” in demo review.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {bookmarks.slice(0, 12).map((b) => {
              const isOpen = Boolean(revealed[b.key]);
              const demoKey = `${b.examId}:${b.questionId}`;
              return (
                <div key={b.key} className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400">
                      <span>{categoryLabel(b.category)} · {b.subject}</span>
                      <Bookmark className="h-3.5 w-3.5 text-amber-500" />
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">{b.text}</p>
                    {isOpen ? (
                      <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                        Correct answer: {b.options[b.correctOption] ?? 'See demo review'}
                      </p>
                    ) : (
                      <p className="mt-2 text-xs italic text-slate-400">Correct answer hidden — try recalling it before revealing.</p>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setRevealed((prev) => ({ ...prev, [b.key]: !prev[b.key] }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        {isOpen ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {isOpen ? 'Hide answer' : 'Reveal answer'}
                      </button>
                      <Link
                        to={`/learning/practice?mode=custom&keys=${encodeURIComponent(demoKey)}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-plum/5 px-2.5 py-1.5 text-xs font-bold text-plum hover:bg-plum/10"
                      >
                        <PlayCircle className="h-3.5 w-3.5" /> Practise
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        removeBookmark(b.examId, b.questionId);
                        setTick((v) => v + 1);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                    >
                      <BookmarkX className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {bookmarks.length > 12 && (
          <p className="text-xs text-slate-500">
            Showing latest 12 of {bookmarks.length} saved questions. Click “Quiz my bookmarks” above to practise all of them.
          </p>
        )}
      </Card>

      {/* Paid practice papers — server truth via practice_tests() */}
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Account-backed past papers</p>
            <h2 className="text-base font-black text-slate-900">Real practice papers (PIN required)</h2>
            <p className="mt-1 text-sm text-slate-500">
              Live totals from your saved server attempts on published practice papers.
            </p>
          </div>
          <Badge tone="blue">From practice_tests() RPC</Badge>
        </div>

        {practice.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500"><Spinner /> Loading account practice records…</div>
        ) : practice.isError ? (
          <Alert tone="error" title="Could not load real practice paper records">
            {(practice.error as Error)?.message ?? 'Please refresh to try again.'}
          </Alert>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Published papers</p>
                <p className="mt-1 text-xl font-black text-slate-900">{paidStats.papers}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Papers attempted</p>
                <p className="mt-1 text-xl font-black text-slate-900">{paidStats.attempted}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Total attempts</p>
                <p className="mt-1 text-xl font-black text-slate-900">{paidStats.totalAttempts}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Best score</p>
                <p className="mt-1 text-xl font-black text-emerald-700">{paidStats.best === null ? '—' : `${paidStats.best}%`}</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-500">
              For paid and official papers, the server reports paper-level attempt counts and best scores only — it never sends correct answers or answer keys to candidates. Individual paid-attempt history rows are protected by database RLS and are not estimated or fabricated here.
            </p>

            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {recommended.title} · <span className="font-semibold normal-case text-slate-400">{recommended.reason}</span>
              </p>
              {recommended.items.length === 0 ? (
                <p className="text-sm text-slate-500">No published real papers found yet. Try a free demo while papers are being published.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {recommended.items.map((t) => (
                    <div key={t.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-plum/30 hover:shadow-sm">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="slate">{categoryLabel(t.category)}</Badge>
                          {(t.attempts ?? 0) === 0 ? (
                            <span className="text-[11px] font-semibold text-plum">Not attempted</span>
                          ) : (
                            <span className="text-[11px] font-semibold text-amber-700">
                              Best {t.best_score !== null ? `${percent(t.best_score, t.questions)}%` : '—'} · {t.attempts} attempt{(t.attempts ?? 0) === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-sm font-bold text-slate-900">{t.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {t.year ? `${t.year} · ` : ''}{t.questions} questions · {t.duration} min{t.subject ? ` · ${t.subject}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <Link
                          to="/read-cbt-test"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-plum px-3 py-2 text-xs font-bold text-white hover:bg-plum-light"
                        >
                          <BookOpen className="h-3.5 w-3.5" /> Open in Read CBT Test
                        </Link>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <LockKeyhole className="h-3 w-3" /> Practice PIN required
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <Trophy className="h-5 w-5 text-gold-dark" />
          <p className="mt-2 text-sm font-bold text-slate-900">Timed exam simulation</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Use the free timed demo CBT to rehearse exam pacing, then review every missed question at the end.
          </p>
          <Link to="/exam?demo=1" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline">
            Open timed demo <ArrowRight className="h-3.5 w-3.5" />
          </Link>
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
