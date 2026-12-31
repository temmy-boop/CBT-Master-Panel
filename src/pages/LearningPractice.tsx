import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  PlayCircle,
  RotateCcw,
  Shuffle,
  Sparkles,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DEMO_EXAMS } from '@/data/demoExams';
import { SELECT_CLASS, categoryAccent, categoryLabel } from '@/lib/examCatalog';
import {
  allDemoPracticeQuestions,
  buildPracticeSet,
  collectMissedQuestionStats,
  formatDurationShort,
  practiceFilterOptions,
  type PracticeQuestionItem,
} from '@/lib/learningEngine';
import {
  isBookmarked,
  listBookmarks,
  listDemoAttempts,
  listLearningSessions,
  recordLearningSession,
  toggleBookmark,
  type LearningSessionMode,
  type LearningSessionRecord,
} from '@/lib/studyStore';
import { Alert, Badge, Button, Card } from '@/components/ui';

type SetupMode = 'retry' | 'bookmarks' | 'subject' | 'random';
type Phase = 'setup' | 'running' | 'result';

interface ActiveRun {
  id: string;
  mode: LearningSessionMode;
  title: string;
  category: string;
  subject: string | null;
  items: PracticeQuestionItem[];
  startedAtMs: number;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const MODE_LABELS: Record<LearningSessionMode, string> = {
  retry: 'Retry incorrect questions',
  bookmarks: 'Practise saved questions',
  subject: 'Subject & paper practice',
  random: 'Random mixed practice',
  custom: 'Selected question practice',
};

function isMode(value: string | null): value is LearningSessionMode {
  return value === 'retry' || value === 'bookmarks' || value === 'subject' || value === 'random' || value === 'custom';
}

function optionLetter(index: number): string {
  return LETTERS[index] ?? String(index + 1);
}

function makeSessionId(): string {
  return `learn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function LearningPractice() {
  const [searchParams] = useSearchParams();
  const initialModeParam = searchParams.get('mode');
  const initialMode: LearningSessionMode = isMode(initialModeParam) ? initialModeParam : 'random';
  const initialKeys = (searchParams.get('keys') ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  const [customKeys, setCustomKeys] = useState<string[]>(initialKeys);
  const [selectedMode, setSelectedMode] = useState<LearningSessionMode>(initialMode);
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || 'all');
  const [subjectFilter, setSubjectFilter] = useState(searchParams.get('subject') || 'all');
  const [examFilter, setExamFilter] = useState(searchParams.get('exam') || 'all');
  const [countChoice, setCountChoice] = useState<number>(10);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);

  const [tick, setTick] = useState(0);
  const [phase, setPhase] = useState<Phase>('setup');
  const [run, setRun] = useState<ActiveRun | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [index, setIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [resultRecord, setResultRecord] = useState<LearningSessionRecord | null>(null);
  const savedRef = useRef(false);

  const demoAttempts = useMemo(() => {
    void tick;
    void phase;
    return listDemoAttempts();
  }, [tick, phase]);
  const learningSessions = useMemo(() => {
    void tick;
    void phase;
    return listLearningSessions();
  }, [tick, phase]);
  const bookmarks = useMemo(() => {
    void tick;
    void phase;
    return listBookmarks();
  }, [tick, phase]);

  const filterOptions = useMemo(() => practiceFilterOptions(), []);
  const missedStats = useMemo(
    () => collectMissedQuestionStats(demoAttempts, learningSessions),
    [demoAttempts, learningSessions],
  );

  // Keep setup selections in sync if the user navigates to another Learning Mode deep link.
  const searchKey = searchParams.toString();
  useEffect(() => {
    if (phase !== 'setup') return;
    const m = searchParams.get('mode');
    if (isMode(m)) setSelectedMode(m);
    if (searchParams.has('category')) setCategoryFilter(searchParams.get('category') || 'all');
    if (searchParams.has('subject')) setSubjectFilter(searchParams.get('subject') || 'all');
    if (searchParams.has('keys')) {
      setCustomKeys(
        (searchParams.get('keys') ?? '')
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, phase]);

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const scopedExamIds = useMemo(() => {
    if (categoryFilter === 'all') return new Set(DEMO_EXAMS.map((e) => e.id));
    const ids = new Set(
      allDemoPracticeQuestions()
        .filter((q) => q.category === categoryFilter)
        .map((q) => q.examId),
    );
    return ids;
  }, [categoryFilter]);

  const visibleExams = useMemo(
    () => DEMO_EXAMS.filter((e) => scopedExamIds.has(e.id)),
    [scopedExamIds],
  );

  const scopedSubjects = useMemo(() => {
    const qs = allDemoPracticeQuestions().filter(
      (q) => categoryFilter === 'all' || q.category === categoryFilter,
    );
    return Array.from(new Set(qs.map((q) => q.subject))).sort((a, b) => a.localeCompare(b));
  }, [categoryFilter]);

  const poolSize = useMemo(() => {
    const mode: LearningSessionMode = selectedMode === 'custom' && customKeys.length === 0 ? 'random' : selectedMode;
    return buildPracticeSet({
      mode,
      demoAttempts,
      learningSessions,
      bookmarks,
      category: mode === 'subject' || mode === 'random' || mode === 'retry' || mode === 'bookmarks' ? categoryFilter : undefined,
      subject: mode === 'subject' ? subjectFilter : undefined,
      examId: mode === 'subject' ? examFilter : undefined,
      count: null,
      shuffleQuestions: false,
      customKeys: mode === 'custom' ? customKeys : undefined,
    }).length;
  }, [
    selectedMode,
    customKeys,
    demoAttempts,
    learningSessions,
    bookmarks,
    categoryFilter,
    subjectFilter,
    examFilter,
  ]);

  const effectiveTotal = countChoice > 0 ? Math.min(countChoice, poolSize) : poolSize;

  function modeTitle(mode: LearningSessionMode): string {
    if (mode === 'subject') {
      if (examFilter !== 'all') {
        return DEMO_EXAMS.find((e) => e.id === examFilter)?.title ?? MODE_LABELS.subject;
      }
      if (subjectFilter !== 'all') return `${subjectFilter} practice`;
      if (categoryFilter !== 'all') return `${categoryLabel(categoryFilter)} subject practice`;
      return 'All-subject practice';
    }
    if (mode === 'custom') return 'Revision set';
    return MODE_LABELS[mode];
  }

  function startRun(override?: {
    mode?: LearningSessionMode;
    customKeys?: string[];
    title?: string;
  }) {
    const mode = override?.mode ?? selectedMode;
    const keys = override?.customKeys ?? customKeys;
    const items = buildPracticeSet({
      mode,
      demoAttempts: listDemoAttempts(),
      learningSessions: listLearningSessions(),
      bookmarks: listBookmarks(),
      category: mode === 'custom' ? undefined : categoryFilter,
      subject: mode === 'subject' ? subjectFilter : undefined,
      examId: mode === 'subject' ? examFilter : undefined,
      count: override?.mode === 'custom' ? null : countChoice > 0 ? countChoice : null,
      shuffleQuestions: override?.mode === 'custom' ? false : shuffleQuestions,
      shuffleOptions,
      seed: Date.now(),
      customKeys: mode === 'custom' ? keys : undefined,
    });
    if (items.length === 0) return;

    const categories = Array.from(new Set(items.map((i) => i.source.category)));
    const subjects = Array.from(new Set(items.map((i) => i.source.subject)));
    savedRef.current = false;
    setRun({
      id: makeSessionId(),
      mode,
      title: override?.title ?? modeTitle(mode),
      category: categories.length === 1 ? (categories[0] ?? 'MIXED') : 'MIXED',
      subject: subjects.length === 1 ? (subjects[0] ?? null) : null,
      items,
      startedAtMs: Date.now(),
    });
    setAnswers({});
    setIndex(0);
    setElapsedSeconds(0);
    setConfirmFinish(false);
    setResultRecord(null);
    setPhase('running');
  }

  function chooseOption(choice: number) {
    if (!run || phase !== 'running') return;
    const current = run.items[index];
    if (!current) return;
    if (answers[current.source.key] !== undefined) return; // locked once answered
    setAnswers((prev) => ({ ...prev, [current.source.key]: choice }));
  }

  function buildRecord(currentRun: ActiveRun, currentAnswers: Record<string, number>): LearningSessionRecord {
    const questionKeys: string[] = [];
    const wrongKeys: string[] = [];
    const skippedKeys: string[] = [];
    let score = 0;

    for (const item of currentRun.items) {
      const key = item.source.key;
      questionKeys.push(key);
      const chosen = currentAnswers[key];
      if (chosen === undefined) skippedKeys.push(key);
      else if (chosen !== item.correctIndex) wrongKeys.push(key);
      else score += 1;
    }

    return {
      id: currentRun.id,
      mode: currentRun.mode,
      title: currentRun.title,
      category: currentRun.category,
      subject: currentRun.subject,
      score,
      total: questionKeys.length,
      answered: questionKeys.length - skippedKeys.length,
      durationSeconds: elapsedSeconds,
      completedAt: new Date().toISOString(),
      questionKeys,
      wrongKeys,
      skippedKeys,
    };
  }

  function finishSession() {
    if (!run || savedRef.current) return;
    savedRef.current = true;
    const record = buildRecord(run, answers);
    recordLearningSession(record);
    setResultRecord(record);
    setConfirmFinish(false);
    setPhase('result');
    setTick((t) => t + 1);
    if (!import.meta.env.VITEST) {
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Ignore environments without smooth scrolling.
      }
    }
  }

  function toggleQuestionBookmark(item: PracticeQuestionItem) {
    const q = item.source;
    toggleBookmark({
      examId: q.examId,
      questionId: q.questionId,
      text: q.text,
      options: [...q.options],
      correctOption: q.correctOption,
      category: q.category,
      subject: q.subject,
    });
    setTick((t) => t + 1);
  }

  /* ---------------------------------------------------------------- *
   * SETUP VIEW
   * ---------------------------------------------------------------- */
  if (phase === 'setup') {
    const modeCards: { id: SetupMode; description: string; countLabel: string; icon: typeof Target }[] = [
      {
        id: 'retry',
        description: 'Questions your most recent recorded attempt got wrong or skipped. Answering correctly moves them to mastered.',
        countLabel: `${missedStats.unresolved.length} to retry · ${missedStats.resolved.length} mastered`,
        icon: RotateCcw,
      },
      {
        id: 'bookmarks',
        description: 'Questions you bookmarked during demo review or Learning Mode. The answer stays hidden until you respond.',
        countLabel: `${bookmarks.length} saved question${bookmarks.length === 1 ? '' : 's'}`,
        icon: BookmarkCheck,
      },
      {
        id: 'subject',
        description: 'Target a category, a subject group or one specific demo paper to build depth where it matters.',
        countLabel: `${allDemoPracticeQuestions().length} demo questions available`,
        icon: Target,
      },
      {
        id: 'random',
        description: 'A fresh mixed set across the free demo question bank. Great for daily warm-ups and broad coverage.',
        countLabel: `${allDemoPracticeQuestions().length} questions in the demo pool`,
        icon: Shuffle,
      },
    ];

    return (
      <div className="mx-auto max-w-6xl space-y-6" data-testid="learning-practice-setup">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <Link to="/learning" className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Learning Centre
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-black tracking-tight text-plum sm:text-3xl">Learning Mode</h1>
              <Badge tone="green">Free · Untimed</Badge>
              <Badge tone="blue">Instant feedback</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Practise at your own pace with immediate answer feedback, bookmarking and targeted revision.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/exam?demo=1"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <Clock className="h-4 w-4" /> Timed demo CBT instead
            </Link>
          </div>
        </div>

        <Alert tone="info" title="How Learning Mode works on this platform">
          Learning Mode uses the free demo question bank only, so explanations and correct answers can be shown as soon as you answer. Sessions are stored on this device and feed your Learning Centre analytics. Official admission/recruitment CBTs and paid PIN past papers keep their server-side timing and never reveal answers during or after the test.
        </Alert>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="learning-mode-cards">
          {modeCards.map((m) => {
            const selected = selectedMode === m.id;
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedMode(m.id)}
                className={`flex h-full flex-col justify-between rounded-2xl border p-5 text-left transition-all focus-visible:ring-2 focus-visible:ring-plum/40 ${
                  selected
                    ? 'border-plum bg-plum/[0.04] ring-2 ring-plum/20 shadow-md'
                    : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-plum/30 hover:shadow-md'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${selected ? 'bg-plum text-white' : 'bg-plum/10 text-plum'}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    {selected && <Badge tone="blue">Selected</Badge>}
                  </div>
                  <p className="mt-3 text-base font-black text-slate-900">{MODE_LABELS[m.id]}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{m.description}</p>
                </div>
                <p className="mt-4 text-xs font-bold text-plum">{m.countLabel}</p>
              </button>
            );
          })}
        </div>

        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-900">Session settings</h2>
              <p className="text-xs text-slate-500">
                Selected mode: <strong className="text-plum">{MODE_LABELS[selectedMode]}</strong>
                {selectedMode === 'custom' && customKeys.length > 0 ? ` (${customKeys.length} specific question keys)` : ''}
              </p>
            </div>
            <Badge tone={poolSize > 0 ? 'green' : 'amber'}>{poolSize} matching questions</Badge>
          </div>

          {(selectedMode === 'subject' || selectedMode === 'random' || selectedMode === 'retry' || selectedMode === 'bookmarks') && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="lp-category" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
                  Examination category
                </label>
                <select
                  id="lp-category"
                  className={SELECT_CLASS}
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setSubjectFilter('all');
                    setExamFilter('all');
                  }}
                >
                  <option value="all">All categories</option>
                  {filterOptions.categories.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
              </div>

              {selectedMode === 'subject' ? (
                <>
                  <div>
                    <label htmlFor="lp-subject" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
                      Subject group
                    </label>
                    <select
                      id="lp-subject"
                      className={SELECT_CLASS}
                      value={subjectFilter}
                      onChange={(e) => {
                        setSubjectFilter(e.target.value);
                        setExamFilter('all');
                      }}
                    >
                      <option value="all">All subjects in category</option>
                      {scopedSubjects.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lp-paper" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
                      Specific demo paper (optional)
                    </label>
                    <select
                      id="lp-paper"
                      className={SELECT_CLASS}
                      value={examFilter}
                      onChange={(e) => {
                        setExamFilter(e.target.value);
                        if (e.target.value !== 'all') setSubjectFilter('all');
                      }}
                    >
                      <option value="all">Any demo paper</option>
                      {visibleExams.map((exam) => (
                        <option key={exam.id} value={exam.id}>{exam.title}</option>
                      ))}
                    </select>
                  </div>
                </>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="lp-count" className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Number of questions
              </label>
              <select
                id="lp-count"
                className={SELECT_CLASS}
                value={countChoice}
                onChange={(e) => setCountChoice(Number(e.target.value))}
              >
                <option value={0}>All matching ({poolSize})</option>
                {[5, 10, 20, 30, 50].map((n) => (
                  <option key={n} value={n}>{n} questions{poolSize > 0 && poolSize < n ? ` (${Math.min(n, poolSize)} available)` : ''}</option>
                ))}
              </select>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-plum"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              <span>
                <span className="block text-xs font-bold text-slate-800">Shuffle question order</span>
                <span className="block text-[11px] text-slate-500">Mix the sequence of questions in this session.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-plum"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              <span>
                <span className="block text-xs font-bold text-slate-800">Shuffle answer options</span>
                <span className="block text-[11px] text-slate-500">Reorders choices safely while keeping grading exact.</span>
              </span>
            </label>
          </div>

          {poolSize === 0 ? (
            <Alert tone="warning" title="No questions match these settings yet">
              {selectedMode === 'retry' ? (
                <>
                  You have no unresolved missed questions. Complete a{' '}
                  <Link to="/exam?demo=1" className="font-bold underline">free timed demo</Link> or a Learning Mode session first — questions you miss appear here automatically.
                </>
              ) : selectedMode === 'bookmarks' ? (
                <>
                  You have not bookmarked any questions yet. Bookmark questions during this practice or in a demo review to build your saved list.
                </>
              ) : (
                'Try widening the category, subject or paper filter to include more questions.'
              )}
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              <Sparkles className="mr-1 inline h-3.5 w-3.5 text-plum" />
              This session will present <strong className="text-slate-800">{effectiveTotal}</strong> question{effectiveTotal === 1 ? '' : 's'} with no timer.
            </p>
            <Button type="button" size="lg" onClick={() => startRun()} disabled={poolSize === 0}>
              <PlayCircle className="h-5 w-5" /> Start Learning Mode
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  /* ---------------------------------------------------------------- *
   * RESULT VIEW
   * ---------------------------------------------------------------- */
  if (phase === 'result' && run && resultRecord) {
    const pct = resultRecord.total > 0 ? Math.round((resultRecord.score / resultRecord.total) * 100) : 0;
    const missedInSet = resultRecord.wrongKeys;

    return (
      <div className="mx-auto max-w-5xl space-y-6" data-testid="learning-practice-result">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Learning Mode results</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-plum">Practice complete</h1>
            <p className="mt-1 text-sm text-slate-500">{resultRecord.title} · saved on this device</p>
          </div>
          <Link
            to="/learning"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light"
          >
            View Learning Centre <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Score</p>
            <p className="mt-1 text-2xl font-black text-plum">{pct}%</p>
            <p className="text-xs text-slate-500">{resultRecord.score}/{resultRecord.total} correct</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Correct</p>
            <p className="mt-1 text-2xl font-black text-emerald-700">{resultRecord.score}</p>
            <p className="text-xs text-slate-500">Answered right</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Incorrect</p>
            <p className="mt-1 text-2xl font-black text-rose-600">{resultRecord.wrongKeys.length}</p>
            <p className="text-xs text-slate-500">Wrong answers</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Skipped</p>
            <p className="mt-1 text-2xl font-black text-slate-700">{resultRecord.skippedKeys.length}</p>
            <p className="text-xs text-slate-500">Not answered</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Time spent</p>
            <p className="mt-1 text-2xl font-black text-slate-900">{formatDurationShort(resultRecord.durationSeconds)}</p>
            <p className="text-xs text-slate-500">Untimed session</p>
          </Card>
          <Card className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Answered</p>
            <p className="mt-1 text-2xl font-black text-slate-900">{resultRecord.answered}/{resultRecord.total}</p>
            <p className="text-xs text-slate-500">Questions attempted</p>
          </Card>
        </div>

        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Trophy className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">Keep the momentum going</p>
              <p className="text-xs text-slate-500">
                {missedInSet.length > 0
                  ? `You missed ${missedInSet.length} question${missedInSet.length === 1 ? '' : 's'} in this set. Retrying them now locks in the correction.`
                  : 'Every answered question in this set was correct. Try a new category or a timed demo next.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {missedInSet.length > 0 && (
              <Button
                type="button"
                onClick={() =>
                  startRun({
                    mode: 'custom',
                    customKeys: missedInSet,
                    title: `Retry missed from “${run.title}”`,
                  })
                }
              >
                <RotateCcw className="h-4 w-4" /> Retry {missedInSet.length} missed here
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSelectedMode('random');
                setPhase('setup');
              }}
            >
              New practice setup
            </Button>
          </div>
        </Card>

        <div className="space-y-3">
          <h2 className="text-lg font-black text-slate-900">Question-by-question review</h2>
          {run.items.map((item, idx) => {
            const key = item.source.key;
            const chosen = answers[key];
            const skipped = chosen === undefined;
            const correct = !skipped && chosen === item.correctIndex;
            const q = item.source;
            return (
              <Card key={key} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={correct ? 'green' : skipped ? 'slate' : 'red'}>
                      {correct ? 'Correct' : skipped ? 'Skipped' : 'Incorrect'}
                    </Badge>
                    <span className="text-xs font-semibold text-slate-500">{categoryLabel(q.category)} · {q.subject}</span>
                  </div>
                  <span className="text-xs font-bold text-slate-400">Question {idx + 1}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm font-semibold text-slate-900">{q.text}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className={`rounded-xl border px-3 py-2 text-xs ${correct ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                    <span className="font-bold">Your answer: </span>
                    {skipped ? 'Not answered' : `${optionLetter(chosen)}. ${item.options[chosen]}`}
                  </div>
                  {!correct && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      <span className="font-bold">Correct answer: </span>
                      {optionLetter(item.correctIndex)}. {item.options[item.correctIndex]}
                    </div>
                  )}
                </div>
                {q.explanation ? (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600"><strong>Explanation:</strong> {q.explanation}</p>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------- *
   * RUNNING VIEW (untimed, immediate feedback)
   * ---------------------------------------------------------------- */
  if (!run) return null;
  const current = run.items[index] ?? run.items[0];
  if (!current) return null;
  const q = current.source;
  const chosen = answers[q.key];
  const answeredCurrent = chosen !== undefined;
  const answeredCount = Object.keys(answers).length;
  const correctCount = run.items.reduce(
    (sum, item) => sum + (answers[item.source.key] !== undefined && answers[item.source.key] === item.correctIndex ? 1 : 0),
    0,
  );
  const accent = categoryAccent(q.category);
  const bookmarked = isBookmarked(q.examId, q.questionId);
  const isLast = index === run.items.length - 1;

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-28" data-testid="learning-practice-running">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to="/learning" className="inline-flex items-center gap-1 text-xs font-bold text-plum hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Learning Centre
          </Link>
          <h1 className="mt-1 truncate text-lg font-black text-plum sm:text-xl">{run.title}</h1>
          <p className="text-xs text-slate-500">Learning Mode · untimed · answers lock when selected</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
            <Clock className="h-3.5 w-3.5" /> Elapsed {formatDurationShort(elapsedSeconds)}
          </span>
          <Badge tone="slate">{answeredCount}/{run.items.length} answered</Badge>
        </div>
      </div>

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="blue">{categoryLabel(q.category)}</Badge>
            <span className="text-xs font-semibold text-slate-500">{q.subject} · {q.examTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleQuestionBookmark(current)}
              aria-pressed={bookmarked}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                bookmarked
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {bookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
              {bookmarked ? 'Bookmarked' : 'Bookmark'}
            </button>
            <span className="text-sm font-black text-slate-900">Question {index + 1} of {run.items.length}</span>
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-plum transition-all"
            style={{ width: `${((index + 1) / run.items.length) * 100}%` }}
          />
        </div>

        <p className="whitespace-pre-wrap text-base font-bold leading-relaxed text-slate-900 sm:text-lg">{q.text}</p>

        <div className="space-y-2.5" role="group" aria-label="Answer options">
          {current.options.map((option, optIdx) => {
            const isCorrectOption = optIdx === current.correctIndex;
            const isChosen = chosen === optIdx;
            let cls = 'border-slate-200 bg-white text-slate-800 hover:border-plum/40 hover:bg-plum/[0.03]';
            let icon = null;

            if (answeredCurrent) {
              if (isCorrectOption) {
                cls = 'border-emerald-400 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200';
                icon = <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Correct option" />;
              } else if (isChosen) {
                cls = 'border-rose-400 bg-rose-50 text-rose-900 ring-1 ring-rose-200';
                icon = <XCircle className="h-5 w-5 shrink-0 text-rose-600" aria-label="Your incorrect choice" />;
              } else {
                cls = 'border-slate-200 bg-slate-50 text-slate-400';
              }
            }

            return (
              <button
                key={`${q.key}-opt-${optIdx}`}
                type="button"
                disabled={answeredCurrent}
                onClick={() => chooseOption(optIdx)}
                className={`flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-plum/40 ${cls} ${answeredCurrent ? 'cursor-default' : 'cursor-pointer'}`}
              >
                <span className="flex min-w-0 items-start gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                      answeredCurrent && isCorrectOption
                        ? 'bg-emerald-600 text-white'
                        : answeredCurrent && isChosen
                          ? 'bg-rose-600 text-white'
                          : `bg-slate-100 text-slate-700 ${answeredCurrent ? '' : accent.icon}`
                    }`}
                  >
                    {optionLetter(optIdx)}
                  </span>
                  <span className="pt-1 leading-snug">{option}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 pt-0.5">
                  {answeredCurrent && isCorrectOption && (
                    <span className="text-[11px] font-black uppercase tracking-wide text-emerald-700">Correct</span>
                  )}
                  {answeredCurrent && isChosen && !isCorrectOption && (
                    <span className="text-[11px] font-black uppercase tracking-wide text-rose-700">Your pick</span>
                  )}
                  {icon}
                </span>
              </button>
            );
          })}
        </div>

        {answeredCurrent ? (
          <div
            role="status"
            data-testid="instant-feedback"
            className={`rounded-xl border px-4 py-3 text-sm ${
              chosen === current.correctIndex
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            <p className="font-black">
              {chosen === current.correctIndex
                ? 'Correct! Well done.'
                : `Not quite — the correct answer is ${optionLetter(current.correctIndex)}. ${current.options[current.correctIndex]}`}
            </p>
            {q.explanation ? (
              <p className="mt-1 text-xs leading-relaxed">{q.explanation}</p>
            ) : (
              <p className="mt-1 text-xs opacity-80">
                {chosen === current.correctIndex
                  ? 'Outcome recorded. Move to the next question when ready.'
                  : 'Bookmark this question or retry it later from your incorrect-question revision list.'}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs font-medium text-slate-500">
            Tap an option to submit and see immediate feedback. No timer — take your time.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="secondary" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
            <ArrowLeft className="h-4 w-4" /> Previous
          </Button>
          <div className="flex flex-wrap gap-2">
            {!isLast ? (
              <Button type="button" variant={answeredCurrent ? 'primary' : 'secondary'} onClick={() => setIndex((i) => Math.min(run.items.length - 1, i + 1))}>
                {answeredCurrent ? 'Next question' : 'Skip for now'} <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" onClick={() => (answeredCount === 0 ? setConfirmFinish(true) : finishSession())}>
                <GraduationCap className="h-4 w-4" /> Finish &amp; view results
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="font-bold text-slate-700">Question navigator</p>
          <p className="text-slate-500">
            <span className="font-bold text-emerald-700">{correctCount} correct</span> ·{' '}
            <span className="font-bold text-rose-600">{answeredCount - correctCount} incorrect</span>
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {run.items.map((item, idx) => {
            const a = answers[item.source.key];
            const cls =
              idx === index
                ? 'bg-plum text-white ring-2 ring-plum/30'
                : a === undefined
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : a === item.correctIndex
                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                    : 'bg-rose-100 text-rose-800 hover:bg-rose-200';
            return (
              <button
                key={item.source.key}
                type="button"
                onClick={() => setIndex(idx)}
                aria-label={`Question ${idx + 1}${a === undefined ? ', unanswered' : a === item.correctIndex ? ', correct' : ', incorrect'}`}
                className={`h-8 w-8 rounded-lg text-xs font-bold transition ${cls}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {!confirmFinish ? (
          <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmFinish(true)}>
              Finish session early
            </Button>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-950" role="alert">
            <span>
              End this session and record your results now? Unanswered questions ({run.items.length - answeredCount}) will be recorded as skipped.
            </span>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={finishSession}>Finish &amp; record</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmFinish(false)}>Keep practising</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
