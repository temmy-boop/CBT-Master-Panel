import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Bookmark, BookmarkCheck, Clock, FlaskConical, GraduationCap, LockKeyhole, PlayCircle, Send, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { readPracticeToken } from '@/lib/practiceToken';
import { isBookmarked, recordDemoAttempt, toggleBookmark } from '@/lib/studyStore';
import { categoryAccent, categoryIconName } from '@/lib/examCatalog';
import { DEMO_CATEGORY_BY_KIND } from '@/lib/learningEngine';
import { Alert, Badge, Button, Card, Spinner } from '@/components/ui';
import { DEMO_EXAMS, type DemoExam } from '@/data/demoExams';

interface Attempt { id: string; status: string; score: number | null; total: number | null; }
interface AvailableExam { id: string; title: string; subject: string | null; class_level: string | null; job_title?: string | null; duration: number; questions: number; attempt: Attempt | null; }
interface ActiveExam { attempt_id: string; status: string; started_at: string; duration: number; title: string; subject: string | null; class_level: string | null; total_marks: number; answers: Record<string, string> | null; questions: { id: string; text: string; options: string[] }[]; }
interface DemoRun { exam: DemoExam; startedAt: string; }
interface RunQuestion { id: string; text: string; options: string[]; }
interface RunState { title: string; subject: string | null; duration: number; questions: RunQuestion[]; }

function clock(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function Exam() {
  const queryClient = useQueryClient();
  const [search] = useSearchParams();
  const demoMode = search.get('demo') === '1' || search.get('mode') === 'demo';
  const hasPracticeToken = Boolean(readPracticeToken());

  const [active, setActive] = useState<ActiveExam | null>(null);
  const [demoRun, setDemoRun] = useState<DemoRun | null>(null);
  const [demoReview, setDemoReview] = useState<{ exam: DemoExam; answers: Record<string, string> } | null>(null);
  const [, forceBookmarkRefresh] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef<Record<string, string>>({});
  const [result, setResult] = useState<{ score: number; total: number; demo?: boolean; title?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [index, setIndex] = useState(0);

  const exams = useQuery({
    queryKey: ['my-exams'],
    queryFn: async (): Promise<AvailableExam[]> => {
      const { data, error: queryError } = await supabase.rpc('my_exams');
      if (queryError) throw queryError;
      return (data ?? []) as AvailableExam[];
    },
  });

  const start = useMutation({
    mutationFn: async (examId: string) => {
      const { data, error: rpcError } = await supabase.rpc('start_exam', { p_exam: examId });
      if (rpcError) throw rpcError;
      return data as ActiveExam;
    },
    onSuccess: (data) => {
      setError(null);
      if (data.status === 'SUBMITTED') {
        queryClient.invalidateQueries({ queryKey: ['my-exams'] });
        return;
      }
      setDemoRun(null);
      setActive(data);
      const initial = data.answers ?? {};
      setAnswers(initial);
      answersRef.current = initial;
      setResult(null);
      setIndex(0);
      const started = new Date(data.started_at).getTime();
      const deadline = started + Number(data.duration) * 60_000;
      setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    },
    onError: (err: Error) => setError(err.message),
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!active) throw new Error('No exam in progress.');
      const { data, error: rpcError } = await supabase.rpc('submit_exam', {
        p_attempt: active.attempt_id,
        p_answers: answersRef.current,
      });
      if (rpcError) throw rpcError;
      return data as { score: number; total: number };
    },
    onSuccess: (data) => {
      setResult(data);
      setActive(null);
      queryClient.invalidateQueries({ queryKey: ['my-exams'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const running: RunState | null = active
    ? { title: active.title, subject: active.subject, duration: active.duration, questions: active.questions }
    : demoRun
      ? { title: demoRun.exam.title, subject: demoRun.exam.subject, duration: demoRun.exam.duration, questions: demoRun.exam.questions.map((q) => ({ id: q.id, text: q.text, options: q.options })) }
      : null;
  const isDemoRun = Boolean(demoRun);

  function startDemo(exam: DemoExam) {
    setError(null);
    setActive(null);
    setResult(null);
    setDemoReview(null);
    setAnswers({});
    answersRef.current = {};
    setIndex(0);
    setDemoRun({ exam, startedAt: new Date().toISOString() });
    setSecondsLeft(exam.duration * 60);
  }

  function submitDemo(run: DemoRun) {
    const currentAnswers = { ...answersRef.current };
    let score = 0;
    const wrongQuestionIds: string[] = [];
    for (const q of run.exam.questions) {
      if (currentAnswers[q.id] === String(q.answer)) score += 1;
      else wrongQuestionIds.push(q.id);
    }
    try {
      localStorage.setItem('cbt_demo_completed', '1');
      recordDemoAttempt({
        id: `${run.startedAt}:${run.exam.id}`,
        examId: run.exam.id,
        title: run.exam.title,
        category: DEMO_CATEGORY_BY_KIND[run.exam.kind] ?? 'GENERIC',
        subject: run.exam.subject,
        score,
        total: run.exam.questions.length,
        answered: Object.keys(currentAnswers).length,
        completedAt: new Date().toISOString(),
        wrongQuestionIds,
      });
    } catch {
      // Ignore storage errors.
    }
    setResult({ score, total: run.exam.questions.length, demo: true, title: run.exam.title });
    setDemoReview({ exam: run.exam, answers: currentAnswers });
    setDemoRun(null);
  }

  useEffect(() => {
    if (!active && !demoRun) return;
    const timer = setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          clearInterval(timer);
          if (demoRun) { setSecondsLeft(0); return 0; }
          submit.mutate();
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, demoRun]);

  useEffect(() => {
    if (demoRun && secondsLeft === 0 && !result) submitDemo(demoRun);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, demoRun]);

  const answered = useMemo(() => Object.keys(answers).length, [answers]);

  if (exams.isLoading && !demoMode) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading examinations...
      </div>
    );
  }

  if (result) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Card className="space-y-3 text-center">
          {result.demo && <Badge tone="blue">Demo practice</Badge>}
          <h1 className="text-xl font-black text-slate-900">{result.demo ? 'Practice completed' : 'Examination submitted'}</h1>
          {result.title && <p className="text-sm text-slate-500">{result.title}</p>}
          <p className="text-5xl font-black text-plum">
            {result.score}
            <span className="text-xl text-slate-400"> / {result.total}</span>
          </p>
          <p className="text-sm text-slate-500">
            {result.demo
              ? 'Demo practice score — saved on this device for your Learning Centre only, never added to official results.'
              : 'Your answers have been recorded.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button onClick={() => { setResult(null); setDemoReview(null); queryClient.invalidateQueries({ queryKey: ['my-exams'] }); }}>
              {result.demo ? 'Practice another demo' : 'Back to examinations'}
            </Button>
            {result.demo && (
              <Link
                to="/learning"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-plum px-6 text-sm font-bold text-white hover:bg-plum-light"
              >
                View Learning Centre
              </Link>
            )}
            {result.demo && (
              <Link
                to={hasPracticeToken ? '/read-cbt-test' : '/practice'}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <LockKeyhole className="h-4 w-4" />
                {hasPracticeToken ? 'Read CBT Test' : 'Get PIN for real past questions'}
              </Link>
            )}
          </div>
        </Card>

        {demoReview && (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">Review answers</p>
                <p className="mt-1 text-xs text-slate-500">See the correct option for each question. This review is only for free demo practice.</p>
              </div>
              <Badge tone="slate">{demoReview.exam.questions.length} questions</Badge>
            </div>
            <div className="space-y-3">
              {demoReview.exam.questions.map((question, questionIndex) => {
                const chosen = demoReview.answers[question.id];
                const correct = String(question.answer);
                const isCorrect = chosen === correct;
                return (
                  <div key={question.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        <span className="mr-2 text-slate-400">{questionIndex + 1}.</span>
                        {question.text}
                      </p>
                      <Badge tone={isCorrect ? 'green' : chosen ? 'red' : 'amber'}>
                        {isCorrect ? 'Correct' : chosen ? 'Wrong' : 'Not answered'}
                      </Badge>
                    </div>
                    <div className="mt-3 space-y-2">
                      {question.options.map((option, optionIndex) => {
                        const value = String(optionIndex);
                        const isAnswer = value === correct;
                        const isChosen = value === chosen;
                        return (
                          <div
                            key={optionIndex}
                            className={`rounded-lg border px-3 py-2 text-sm ${
                              isAnswer
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : isChosen
                                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                                  : 'border-slate-100 bg-slate-50 text-slate-600'
                            }`}
                          >
                            <span className="font-semibold">{String.fromCharCode(65 + optionIndex)}.</span> {option}
                            {isAnswer && <span className="ml-2 text-xs font-bold">(Correct answer)</span>}
                            {!isAnswer && isChosen && <span className="ml-2 text-xs font-bold">(Your answer)</span>}
                          </div>
                        );
                      })}
                    </div>
                    {(!isCorrect || chosen === undefined) && (
                      <button
                        type="button"
                        onClick={() => {
                          toggleBookmark({
                            examId: demoReview.exam.id,
                            questionId: question.id,
                            text: question.text,
                            options: question.options,
                            correctOption: question.answer,
                            category: DEMO_CATEGORY_BY_KIND[demoReview.exam.kind] ?? 'GENERIC',
                            subject: demoReview.exam.subject,
                          });
                          forceBookmarkRefresh((v) => v + 1);
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-plum hover:underline"
                      >
                        {isBookmarked(demoReview.exam.id, question.id) ? (
                          <><BookmarkCheck className="h-3.5 w-3.5" /> Saved for revision</>
                        ) : (
                          <><Bookmark className="h-3.5 w-3.5" /> Save for revision</>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    );
  }

  if (running) {
    const question = running.questions[index];
    const total = running.questions.length;
    return (
      <div className="mx-auto max-w-3xl space-y-4 pb-28">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              {isDemoRun && <Badge tone="amber">Demo practice</Badge>}
              <h1 className="text-lg font-black text-slate-900">{running.title}</h1>
            </div>
            <p className="text-xs text-slate-400">{running.subject ?? '-'} - {answered}/{total} answered</p>
          </div>
          <span className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${secondsLeft < 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
            <Clock className="h-4 w-4" /> {clock(secondsLeft)}
          </span>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {question && (
          <Card className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Question {index + 1} of {total}</p>
            <p className="text-base font-bold text-slate-900">{question.text}</p>
            <div className="space-y-2">
              {question.options.map((option, optionIndex) => {
                const value = String(optionIndex);
                const selected = answers[question.id] === value;
                return (
                  <label key={optionIndex} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${selected ? 'border-plum bg-plum/5 text-plum' : 'border-slate-200 text-slate-700'}`}>
                    <input type="radio" name={question.id} value={value} checked={selected} onChange={() => { const next = { ...answersRef.current, [question.id]: value }; answersRef.current = next; setAnswers(next); }} />
                    <span><strong className="mr-2">{String.fromCharCode(65 + optionIndex)}.</strong>{option}</span>
                  </label>
                );
              })}
            </div>
          </Card>
        )}

        <div className="flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={index === 0} onClick={() => setIndex((value) => Math.max(0, value - 1))}>Previous</Button>
          {index < total - 1 ? (
            <Button onClick={() => setIndex((value) => Math.min(total - 1, value + 1))}>Next</Button>
          ) : (
            <Button onClick={() => (isDemoRun && demoRun ? submitDemo(demoRun) : submit.mutate())} loading={submit.isPending}>
              <Send className="h-4 w-4" /> Submit
            </Button>
          )}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${secondsLeft < 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
                <Clock className="h-4 w-4" /> {clock(secondsLeft)}
              </span>
              <span className="text-xs text-slate-400">{answered}/{total} answered</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: total }).map((_, dotIndex) => (
                <button key={dotIndex} type="button" onClick={() => setIndex(dotIndex)} aria-label={`Go to question ${dotIndex + 1}`} className={`h-2.5 w-2.5 rounded-full ${dotIndex === index ? 'bg-plum' : answers[running.questions[dotIndex]?.id ?? ''] ? 'bg-emerald-500' : 'bg-slate-300'}`} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const availableReal = exams.data ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-black tracking-tight text-plum">CBT Practice</h1>
          {demoMode && <Badge tone="amber">Demo mode</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-500">Practise with demo questions now. Real past questions require a PIN/token.</p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="border-plum/15 bg-plum/[0.03]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-plum/10 text-plum"><Sparkles className="h-5 w-5" /></span>
            <div>
              <p className="text-sm font-bold text-slate-900">Demo CBT practice</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">Try a realistic CBT exam experience for free. Each demo has a timer and shows your score at the end. Your demo results are saved on this device so your Learning Centre can track progress — they never count toward official results.</p>
            </div>
          </div>
          <Badge tone="green">Free demo</Badge>
        </div>
      </Card>

      <Card className="border-electric/20 bg-electric/[0.04]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electric/10 text-electric"><GraduationCap className="h-5 w-5" /></span>
            <div>
              <p className="text-sm font-bold text-slate-900">Prefer untimed Learning Mode?</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">No countdown clock, instant feedback after each answer, subject drills and automatic retry of missed questions.</p>
            </div>
          </div>
          <Link to="/learning/practice" className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light">
            Open Learning Mode
          </Link>
        </div>
      </Card>

      <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {DEMO_EXAMS.map((exam) => {
          const category = DEMO_CATEGORY_BY_KIND[exam.kind] ?? 'GENERIC';
          const accent = categoryAccent(category);
          const iconName = categoryIconName(category);
          const Icon = iconName === 'flask' ? FlaskConical : iconName === 'graduation' ? GraduationCap : BookOpen;
          return (
            <Card key={exam.id} className={`card-lift group flex h-full flex-col justify-between gap-3 border-slate-200/80 bg-white p-4 ${accent.ring}`}>
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${accent.icon}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${accent.pill}`}>{exam.kind}</span>
                </div>
                <p className="mt-3 text-sm font-bold leading-snug text-slate-900">{exam.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{exam.subject} - {exam.questions.length} qs - {exam.duration} min</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full transition-all duration-200 group-hover:border-plum/30 group-hover:bg-plum group-hover:text-white"
                onClick={() => startDemo(exam)}
              >
                <PlayCircle className="h-4 w-4" /> Start demo
              </Button>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-hidden border-0 bg-gradient-to-r from-[#10245F] via-[#1a3a8a] to-[#2a5bd7] p-0 text-white shadow-md">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/20">
              <LockKeyhole className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-white">Real past questions (PIN / token required)</p>
              <p className="mt-1 text-sm leading-relaxed text-blue-100/90">
                Want real past questions for WAEC, NECO, BECE, NABTEB, GCE, JAMB, Common Entrance, Post-UTME, job tests and more? Get a PIN/token to unlock the full past-question bank.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
            <Link
              to={hasPracticeToken ? '/read-cbt-test' : '/practice'}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-bold text-[#10245F] shadow-sm transition hover:bg-blue-50"
            >
              <LockKeyhole className="h-4 w-4" />
              {hasPracticeToken ? 'Read CBT Test' : 'Get PIN / token'}
            </Link>
            <Link to="/dashboard" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-bold text-white transition hover:bg-white/15">
              Go to dashboard
            </Link>
          </div>
        </div>
      </Card>

      {availableReal.length > 0 && (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-black text-slate-900">Your assigned examinations</h2>
            <p className="text-sm text-slate-500">Real examinations published for your account.</p>
          </div>
          {availableReal.map((exam) => (
            <Card key={exam.id} className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">{exam.title}</p>
                <p className="text-xs text-slate-400">
                  {exam.job_title ? `${exam.job_title} - ` : exam.class_level ? `${exam.class_level} - ` : ''}{exam.subject ?? '-'} - {exam.questions} questions - {exam.duration} minutes
                </p>
              </div>
              {exam.attempt?.status === 'SUBMITTED' ? (
                <Badge tone="green">Score {exam.attempt.score}/{exam.attempt.total}</Badge>
              ) : (
                <Button onClick={() => start.mutate(exam.id)} loading={start.isPending}>
                  <PlayCircle className="h-4 w-4" />{exam.attempt ? 'Continue' : 'Start'}
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
