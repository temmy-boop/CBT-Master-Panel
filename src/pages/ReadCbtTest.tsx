import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  FlaskConical,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  PlayCircle,
  Search,
  Send,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  clearPracticeToken,
  readPracticeToken,
  savePracticeToken,
} from '@/lib/practiceToken';
import {
  categoryAccent,
  categoryIconName,
  categoryLabel,
  groupByCategoryAndYear,
  SELECT_CLASS,
  yearLabel,
} from '@/lib/examCatalog';
import { Alert, Badge, Button, Card, Field, Input, Spinner } from '@/components/ui';

interface PracticeTest {
  id: string;
  title: string;
  subject: string | null;
  category: string;
  year: number | null;
  class_level: string | null;
  duration: number;
  questions: number;
  attempts: number | null;
  best_score: number | null;
}

interface RunQuestion {
  id: string;
  text: string;
  options: string[];
}

interface ActiveTest {
  attempt_id: string;
  exam_id?: string;
  title: string;
  subject: string | null;
  category?: string;
  year?: number | null;
  duration: number;
  started_at: string;
  answers: Record<string, string> | null;
  questions: RunQuestion[];
}

interface TestResult {
  score: number;
  total: number;
  title: string;
}

function clock(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remainder = Math.max(0, seconds) % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export default function ReadCbtTest() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(readPracticeToken);
  const [tokenInput, setTokenInput] = useState(token);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveTest | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<TestResult | null>(null);
  const [resultMeta, setResultMeta] = useState<{
    examId: string;
    category?: string;
    year?: number | null;
    subject?: string | null;
  } | null>(null);
  const [yearByCategory, setYearByCategory] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const autoSubmitted = useRef(false);

  const access = useQuery({
    queryKey: ['practice-pin-access', token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const { data, error: rpcError } = await supabase.rpc('check_practice_pin', {
        p_code: token,
      });
      if (rpcError) throw rpcError;
      if (data !== true) {
        throw new Error('That PIN/token is invalid, expired or has already been used.');
      }
      return true;
    },
  });

  const verified = access.data === true;

  const unlock = useMutation({
    mutationFn: async (code: string) => {
      const clean = code.trim().toUpperCase();
      if (!clean) throw new Error('Enter your PIN/token first.');

      const { data, error: rpcError } = await supabase.rpc('check_practice_pin', {
        p_code: clean,
      });
      if (rpcError) throw rpcError;
      if (data !== true) {
        throw new Error('That PIN/token is invalid, expired or has already been used.');
      }
      return clean;
    },
    onSuccess: (code) => {
      const saved = savePracticeToken(code);
      setToken(saved);
      setTokenInput(saved);
      setError(null);
    },
    onError: (err: Error) => setError(err.message),
  });

  const tests = useQuery({
    queryKey: ['practice-tests'],
    enabled: verified,
    queryFn: async (): Promise<PracticeTest[]> => {
      const { data, error: rpcError } = await supabase.rpc('practice_tests');
      if (rpcError) throw rpcError;
      return (data ?? []) as PracticeTest[];
    },
  });

  const filteredTests = useMemo(() => {
    const query = search.trim().toLowerCase();
    const all = tests.data ?? [];
    if (!query) return all;
    return all.filter((test) =>
      [test.title, test.subject, categoryLabel(test.category), test.year ? yearLabel(test.year) : '', test.class_level]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [tests.data, search]);

  const testGroups = useMemo(() => groupByCategoryAndYear(filteredTests), [filteredTests]);

  const summary = useMemo(() => {
    const all = tests.data ?? [];
    const attempted = all.filter((test) => (test.attempts ?? 0) > 0);
    const bestResults = all
      .filter((test) => test.best_score !== null && test.questions > 0)
      .map((test) => Math.round(((test.best_score ?? 0) / test.questions) * 100));
    return {
      papers: all.length,
      categories: groupByCategoryAndYear(all).length,
      attempted: attempted.length,
      bestPercent: bestResults.length ? Math.max(...bestResults) : null,
    };
  }, [tests.data]);

  const start = useMutation({
    mutationFn: async (examId: string) => {
      const { data, error: rpcError } = await supabase.rpc('start_practice_test', {
        p_exam: examId,
        p_code: token,
      });
      if (rpcError) throw rpcError;
      return data as ActiveTest;
    },
    onSuccess: (data, examId) => {
      setError(null);
      autoSubmitted.current = false;
      setResult(null);
      setResultMeta(null);
      setActive({ ...data, exam_id: data.exam_id ?? examId });
      const initial = data.answers ?? {};
      setAnswers(initial);
      answersRef.current = initial;
      setIndex(0);
      const started = new Date(data.started_at).getTime();
      const deadline = started + Number(data.duration) * 60_000;
      setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    },
    onError: (err: Error) => {
      setError(err.message);
      if (/PIN\/token/i.test(err.message)) access.refetch();
    },
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!active) throw new Error('No practice test is in progress.');
      const { data, error: rpcError } = await supabase.rpc('submit_practice_test', {
        p_attempt: active.attempt_id,
        p_answers: answersRef.current,
      });
      if (rpcError) throw rpcError;
      return data as TestResult;
    },
    onSuccess: (data) => {
      setResultMeta(
        active
          ? {
              examId: active.exam_id ?? '',
              category: active.category,
              year: active.year ?? null,
              subject: active.subject ?? null,
            }
          : null,
      );
      setResult(data);
      setActive(null);
      queryClient.invalidateQueries({ queryKey: ['practice-tests'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  useEffect(() => {
    if (!active || result) return;
    const timer = setInterval(() => {
      setSecondsLeft((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [active?.attempt_id, result]);

  useEffect(() => {
    if (active && secondsLeft === 0 && !result && !submit.isPending && !autoSubmitted.current) {
      autoSubmitted.current = true;
      submit.mutate();
    }
  }, [secondsLeft, active, result, submit.isPending]);

  function selectedYear(code: string, years: number[]): number {
    const saved = yearByCategory[code];
    return saved && years.includes(saved) ? saved : (years[0] ?? 0);
  }

  function submitToken(event: FormEvent) {
    event.preventDefault();
    setError(null);
    unlock.mutate(tokenInput);
  }

  function useDifferentToken() {
    clearPracticeToken();
    setToken('');
    setTokenInput('');
    setError(null);
    setActive(null);
    setResult(null);
    setResultMeta(null);
  }

  if (result) {
    const test =
      tests.data?.find((item) => item.id === resultMeta?.examId) ??
      tests.data?.find((item) => item.title === result.title);
    const percent = result.total > 0 ? Math.round((result.score / result.total) * 100) : 0;
    const pass = percent >= 50;

    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card className="space-y-4 text-center">
          <Badge tone={pass ? 'green' : 'amber'}>
            <Trophy className="mr-1 inline h-3 w-3" /> {pass ? 'Passed' : 'Keep practicing'}
          </Badge>
          <h1 className="text-xl font-black text-slate-900">Practice test completed</h1>
          <p className="text-sm text-slate-500">{result.title}</p>
          <p className="text-5xl font-black text-plum">
            {result.score}
            <span className="text-xl text-slate-400"> / {result.total}</span>
          </p>
          <p className="text-sm font-bold text-slate-700">{percent}%</p>
          <p className="text-sm text-slate-500">Your score has been saved to your practice record.</p>

          <div className="grid gap-3 text-left sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Category</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {categoryLabel(resultMeta?.category ?? test?.category ?? 'PRACTICE')}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Year / Subject</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {resultMeta?.year ? yearLabel(resultMeta.year) : test?.year ? yearLabel(test.year) : 'No year'}
                {(resultMeta?.subject ?? test?.subject) ? ` - ${resultMeta?.subject ?? test?.subject}` : ''}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Your record</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                Attempts: {test?.attempts ?? 0} - Best: {test?.best_score ?? result.score}/{result.total}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Button onClick={() => { setResult(null); setResultMeta(null); queryClient.invalidateQueries({ queryKey: ['practice-tests'] }); }}>
              Back to tests
            </Button>
            <Link
              to="/exam?demo=1"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <PlayCircle className="h-4 w-4" /> Try a free demo
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (active) {
    const question = active.questions[index];
    const total = active.questions.length;
    const answered = Object.keys(answers).length;

    return (
      <div className="mx-auto max-w-3xl space-y-4 pb-28">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone="blue">Paid practice test</Badge>
              <h1 className="text-lg font-black text-slate-900">{active.title}</h1>
            </div>
            <p className="text-xs text-slate-400">
              {active.category ? `${categoryLabel(active.category)} - ` : ''}
              {active.year ? `${active.year} - ` : ''}
              {active.subject ?? '-'} - {answered}/{total} answered
            </p>
          </div>
          <span className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${secondsLeft < 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
            <Clock className="h-4 w-4" /> {clock(secondsLeft)}
          </span>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <div className="flex flex-wrap gap-1.5">
          {active.questions.map((item, itemIndex) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setIndex(itemIndex)}
              className={`h-8 w-8 rounded-lg text-xs font-bold transition ${
                itemIndex === index
                  ? 'bg-plum text-white'
                  : answers[item.id]
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
              aria-label={`Go to question ${itemIndex + 1}`}
            >
              {itemIndex + 1}
            </button>
          ))}
        </div>

        {question && (
          <Card className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Question {index + 1} of {total}
            </p>
            <p className="text-base font-bold text-slate-900">{question.text}</p>
            <div className="space-y-2">
              {(question.options ?? []).map((option, optionIndex) => {
                const value = String(optionIndex);
                const selected = answers[question.id] === value;
                return (
                  <label
                    key={optionIndex}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${
                      selected
                        ? 'border-plum bg-plum/5 text-plum'
                        : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name={question.id}
                      value={value}
                      checked={selected}
                      onChange={() => {
                        const next = { ...answersRef.current, [question.id]: value };
                        answersRef.current = next;
                        setAnswers(next);
                      }}
                    />
                    <span><strong className="mr-2">{String.fromCharCode(65 + optionIndex)}.</strong>{option}</span>
                  </label>
                );
              })}
            </div>
          </Card>
        )}

        <div className="flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={index === 0} onClick={() => setIndex((value) => Math.max(0, value - 1))}>
            <ArrowLeft className="h-4 w-4" /> Previous
          </Button>
          {index < total - 1 ? (
            <Button onClick={() => setIndex((value) => Math.min(total - 1, value + 1))}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => submit.mutate()} loading={submit.isPending}>
              <Send className="h-4 w-4" /> Submit
            </Button>
          )}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 text-xs text-slate-500">
            <span>Answers are saved as you select them.</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (window.confirm('Submit this practice test now?')) submit.mutate();
              }}
            >
              Submit early
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!verified) {
    if (token && access.isLoading) {
      return (
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <Spinner /> Checking your PIN/token...
        </div>
      );
    }

    const gateError = error ?? (access.error instanceof Error ? access.error.message : null);

    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Card className="space-y-4">
          <Badge tone="amber"><KeyRound className="mr-1 inline h-3 w-3" /> PIN required</Badge>
          <div>
            <h1 className="mt-2 flex items-center gap-2 text-2xl font-black text-plum">
              <BookOpen className="h-6 w-6" /> Read CBT Test
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Enter the Practice CBT PIN/token you purchased to open the real past-question tests.
            </p>
          </div>

          {gateError && <Alert tone="error">{gateError}</Alert>}

          <form onSubmit={submitToken} className="space-y-3">
            <Field label="Practice PIN / token" htmlFor="read-cbt-token">
              <Input
                id="read-cbt-token"
                value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value.toUpperCase())}
                placeholder="PRA-XXXXX"
                className="font-mono tracking-wider"
                autoComplete="off"
              />
            </Field>
            <Button type="submit" className="w-full" loading={unlock.isPending}>
              <ShieldCheck className="h-4 w-4" /> Verify &amp; open tests
            </Button>
          </form>

          <div className="border-t border-slate-100 pt-4 text-sm text-slate-500 dark:border-slate-800">
            Don&rsquo;t have a PIN/token?{' '}
            <Link to="/practice" className="font-bold text-plum hover:underline">
              Get one here <ArrowRight className="inline h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (tests.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading your practice tests...
      </div>
    );
  }

  if (tests.isError) {
    return <Alert tone="error">{tests.error.message}</Alert>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight text-plum">Read CBT Test</h1>
            <Badge tone="green"><ShieldCheck className="mr-1 inline h-3 w-3" /> PIN verified</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Choose a category, pick the year you want, then start a published practice paper. Your answers and scores are saved to this account.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={useDifferentToken}>
          Use a different PIN
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {summary.papers > 0 && (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Published papers</p>
            <p className="mt-1 text-lg font-black text-slate-900">{summary.papers}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Categories</p>
            <p className="mt-1 text-lg font-black text-slate-900">{summary.categories}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Attempted</p>
            <p className="mt-1 text-lg font-black text-slate-900">{summary.attempted}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Best score</p>
            <p className="mt-1 text-lg font-black text-plum">
              {summary.bestPercent === null ? '-' : `${summary.bestPercent}%`}
            </p>
          </div>
        </div>
      )}

      {summary.papers > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search papers by title, subject, category or year"
            aria-label="Search practice papers"
            className="pl-9"
          />
        </div>
      )}

      {filteredTests.length === 0 && summary.papers > 0 ? (
        <Alert tone="warning" title="No matching papers">
          Try a different search term, or clear the search box to see all published papers.
        </Alert>
      ) : testGroups.length === 0 ? (
        <Alert tone="warning" title="No practice tests published yet">
          New past-question papers are being prepared. Please check back shortly.
        </Alert>
      ) : (
        <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {testGroups.map((group) => {
            const year = selectedYear(group.code, group.years);
            const papers = group.papersByYear[year] ?? [];
            const accent = categoryAccent(group.code);
            const iconName = categoryIconName(group.code);
            const Icon = iconName === 'flask' ? FlaskConical : iconName === 'graduation' ? GraduationCap : BookOpen;

            return (
              <Card key={group.code} className={`card-lift group flex h-full flex-col gap-4 border-slate-200/80 bg-white p-5 ${accent.ring}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${accent.icon}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${accent.pill}`}>{group.label}</span>
                    <Badge tone="slate">{group.total} paper{group.total === 1 ? '' : 's'}</Badge>
                  </div>
                </div>

                <div>
                  <label htmlFor={`practice-year-${group.code}`} className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    Select year
                  </label>
                  <select
                    id={`practice-year-${group.code}`}
                    className={SELECT_CLASS}
                    value={year}
                    onChange={(event) =>
                      setYearByCategory((prev) => ({ ...prev, [group.code]: Number(event.target.value) }))
                    }
                  >
                    {group.years.map((option) => (
                      <option key={option} value={option}>{yearLabel(option)}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  {papers.map((test) => (
                    <div key={test.id} className="rounded-xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="blue">{test.subject ?? 'CBT practice'}</Badge>
                        {test.best_score !== null && test.questions > 0 ? (
                          <Badge tone={Math.round((test.best_score / test.questions) * 100) >= 50 ? 'green' : 'amber'}>
                            Best {test.best_score}/{test.questions}
                          </Badge>
                        ) : (
                          <Badge tone="slate">Not attempted</Badge>
                        )}
                      </div>
                      <p className="mt-2 text-sm font-black text-slate-900">{test.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {test.questions} questions - {test.duration} minutes
                        {test.class_level ? ` - ${test.class_level}` : ''}
                      </p>
                      {test.attempts ? (
                        <p className="mt-1 text-xs font-semibold text-plum">
                          Attempted {test.attempts} time{test.attempts === 1 ? '' : 's'}
                          {test.best_score !== null && test.questions > 0
                            ? ` - best ${Math.round((test.best_score / test.questions) * 100)}%`
                            : ''}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-slate-500">Start this paper when you are ready.</p>
                      )}
                      <Button
                        className="mt-3 w-full"
                        loading={start.isPending}
                        onClick={() => {
                          setError(null);
                          start.mutate(test.id);
                        }}
                      >
                        <PlayCircle className="h-4 w-4" /> {test.attempts ? 'Continue / retake' : 'Start test'}
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-slate-400">
        <LockKeyhole className="h-3.5 w-3.5" />
        This page is available only after a verified Practice CBT PIN/token payment.
      </div>
    </div>
  );
}
