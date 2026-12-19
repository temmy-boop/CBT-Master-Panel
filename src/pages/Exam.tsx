import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Clock, FlaskConical, LockKeyhole, PlayCircle, Send, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Badge, Button, Card, Spinner } from '@/components/ui';

interface Attempt {
  id: string;
  status: string;
  score: number | null;
  total: number | null;
}

interface AvailableExam {
  id: string;
  title: string;
  subject: string | null;
  class_level: string | null;
  job_title?: string | null;
  duration: number;
  questions: number;
  attempt: Attempt | null;
}

interface ActiveExam {
  attempt_id: string;
  status: string;
  started_at: string;
  duration: number;
  title: string;
  subject: string | null;
  class_level: string | null;
  total_marks: number;
  answers: Record<string, string> | null;
  questions: { id: string; text: string; options: string[] }[];
}

interface DemoQuestion {
  id: string;
  text: string;
  options: string[];
  answer: number;
}

interface DemoExam {
  id: string;
  kind: string;
  title: string;
  subject: string;
  duration: number;
  questions: DemoQuestion[];
}

interface DemoRun {
  exam: DemoExam;
  startedAt: string;
}

const DEMO_EXAMS: DemoExam[] = [
  {
    id: 'demo-waec-english',
    kind: 'WAEC / NECO',
    title: 'WAEC English Language (Demo)',
    subject: 'English Language',
    duration: 10,
    questions: [
      { id: 'w1', text: 'Choose the option nearest in meaning to the underlined word: The manager was *reluctant* to approve the request.', options: ['eager', 'unwilling', 'ready', 'pleased'], answer: 1 },
      { id: 'w2', text: 'Choose the correct option to complete the sentence: Neither the teacher nor the students ____ present.', options: ['was', 'were', 'is', 'has been'], answer: 1 },
      { id: 'w3', text: 'Which of the following is the antonym of "scarce"?', options: ['rare', 'plentiful', 'limited', 'few'], answer: 1 },
      { id: 'w4', text: 'Choose the option with the correct punctuation.', options: ["Its a beautiful day.", "It's a beautiful day.", "Its' a beautiful day.", "Its a beautiful day?"], answer: 1 },
      { id: 'w5', text: 'The expression "a drop in the ocean" means:', options: ['a small amount compared to what is needed', 'water falling from the sky', 'a serious problem', 'a deep sea adventure'], answer: 0 },
    ],
  },
  {
    id: 'demo-jamb-utme',
    kind: 'JAMB UTME',
    title: 'JAMB UTME General Paper (Demo)',
    subject: 'Use of English / General',
    duration: 10,
    questions: [
      { id: 'j1', text: 'Which organ in the human body is primarily responsible for pumping blood?', options: ['Lungs', 'Liver', 'Heart', 'Kidney'], answer: 2 },
      { id: 'j2', text: 'Simplify: 2(x + 3) = 14. What is x?', options: ['2', '4', '5', '7'], answer: 1 },
      { id: 'j3', text: 'The capital of Nigeria is:', options: ['Lagos', 'Abuja', 'Kano', 'Port Harcourt'], answer: 1 },
      { id: 'j4', text: 'A noun is a word that names a person, place, thing or _____.', options: ['action', 'idea', 'description', 'connection'], answer: 1 },
      { id: 'j5', text: 'Which of these is a renewable source of energy?', options: ['Coal', 'Petroleum', 'Solar', 'Natural gas'], answer: 2 },
    ],
  },
  {
    id: 'demo-job-aptitude',
    kind: 'Job / Aptitude',
    title: 'Job Aptitude Test (Demo)',
    subject: 'Numerical & Verbal Reasoning',
    duration: 8,
    questions: [
      { id: 'a1', text: 'If a product costs N2,500 and is sold at a 20% discount, what is the selling price?', options: ['N2,000', 'N2,200', 'N1,800', 'N2,300'], answer: 0 },
      { id: 'a2', text: 'Which number comes next in the sequence: 2, 4, 8, 16, ___?', options: ['18', '24', '32', '20'], answer: 2 },
      { id: 'a3', text: 'A team completes a task in 6 days. How many days will it take two identical teams working together?', options: ['12 days', '6 days', '3 days', '2 days'], answer: 2 },
      { id: 'a4', text: 'Choose the word that best completes the analogy: Book is to Reading as Fork is to ___.', options: ['Drawing', 'Eating', 'Writing', 'Cooking'], answer: 1 },
      { id: 'a5', text: 'Which of the following best describes "professionalism"?', options: ['Arriving late but working hard', 'Doing the minimum required', 'Consistently meeting standards with integrity', 'Avoiding responsibility'], answer: 2 },
    ],
  },
  {
    id: 'demo-post-utme',
    kind: 'Post-UTME',
    title: 'Post-UTME Screening (Demo)',
    subject: 'General Knowledge',
    duration: 8,
    questions: [
      { id: 'p1', text: 'Who is the current President of Nigeria (as of 2026)?', options: ['Muhammadu Buhari', 'Bola Ahmed Tinubu', 'Goodluck Jonathan', 'Yemi Osinbajo'], answer: 1 },
      { id: 'p2', text: 'What is the chemical symbol for water?', options: ['O2', 'H2O', 'CO2', 'NaCl'], answer: 1 },
      { id: 'p3', text: 'The process by which plants make their food is called:', options: ['Respiration', 'Digestion', 'Photosynthesis', 'Transpiration'], answer: 2 },
      { id: 'p4', text: 'In a right-angled triangle, the longest side is called the:', options: ['Adjacent', 'Opposite', 'Hypotenuse', 'Radius'], answer: 2 },
      { id: 'p5', text: 'Which of these is NOT a primary colour?', options: ['Red', 'Blue', 'Green', 'Yellow'], answer: 3 },
    ],
  },
];

function clock(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function Exam() {
  const queryClient = useQueryClient();
  const [search] = useSearchParams();
  const demoMode = search.get('demo') === '1' || search.get('mode') === 'demo';

  const [active, setActive] = useState<ActiveExam | null>(null);
  const [demoRun, setDemoRun] = useState<DemoRun | null>(null);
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
      setAnswers(data.answers ?? {});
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
        p_answers: answers,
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

  const running = active ?? (demoRun ? { title: demoRun.exam.title, subject: demoRun.exam.subject, duration: demoRun.exam.duration, questions: demoRun.exam.questions.map((q) => ({ id: q.id, text: q.text, options: q.options })) } : null);
  const isDemoRun = Boolean(demoRun);

  function startDemo(exam: DemoExam) {
    setError(null);
    setActive(null);
    setResult(null);
    setAnswers({});
    answersRef.current = {};
    setIndex(0);
    setDemoRun({ exam, startedAt: new Date().toISOString() });
    setSecondsLeft(exam.duration * 60);
  }

  function submitDemo(run: DemoRun = demoRun as DemoRun) {
    if (!run) return;
    const currentAnswers = answersRef.current;
    let score = 0;
    for (const q of run.exam.questions) {
      if (currentAnswers[q.id] === String(q.answer)) score += 1;
    }
    setResult({ score, total: run.exam.questions.length, demo: true, title: run.exam.title });
    setDemoRun(null);
  }

  useEffect(() => {
    if (!active && !demoRun) return;
    const timer = setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          clearInterval(timer);
          if (demoRun) {
            // auto-submit demo
            setSecondsLeft(0);
            return 0;
          }
          submit.mutate();
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, demoRun]);

  // Auto-submit demo when timer hits 0
  useEffect(() => {
    if (demoRun && secondsLeft === 0) {
      submitDemo(demoRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, demoRun]);

  const answered = useMemo(() => Object.keys(answers).length, [answers]);

  if (exams.isLoading && !demoMode) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading examinationsâ€¦
      </div>
    );
  }

  if (result) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Card className="space-y-3 text-center">
          {result.demo && <Badge tone="blue">Demo practice</Badge>}
          <h1 className="text-xl font-black text-slate-900">
            {result.demo ? 'Practice completed' : 'Examination submitted'}
          </h1>
          {result.title && <p className="text-sm text-slate-500">{result.title}</p>}
          <p className="text-5xl font-black text-plum">
            {result.score}
            <span className="text-xl text-slate-400"> / {result.total}</span>
          </p>
          <p className="text-sm text-slate-500">
            {result.demo
              ? 'This was a demo practice score. It is not saved to your record.'
              : 'Your answers have been recorded.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button
              onClick={() => {
                setResult(null);
                queryClient.invalidateQueries({ queryKey: ['my-exams'] });
              }}
            >
              {result.demo ? 'Practice another demo' : 'Back to examinations'}
            </Button>
            {result.demo && (
              <Link
                to="/practice"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <LockKeyhole className="h-4 w-4" /> Get PIN for real past questions
              </Link>
            )}
          </div>
        </Card>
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
            <p className="text-xs text-slate-400">
              {running.subject ?? 'â€”'} Â· {answered}/{total} answered
            </p>
          </div>
          <span
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${
              secondsLeft < 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Clock className="h-4 w-4" /> {clock(secondsLeft)}
          </span>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {question && (
          <Card className="space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Question {index + 1} of {total}
            </p>
            <p className="text-base font-bold text-slate-900">{question.text}</p>
            <div className="space-y-2">
              {question.options.map((option, optionIndex) => {
                const value = String(optionIndex);
                const selected = answers[question.id] === value;
                return (
                  <label
                    key={optionIndex}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${
                      selected
                        ? 'border-plum bg-plum/5 text-plum'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name={question.id}
                      value={value}
                      checked={selected}
                      onChange={() => setAnswers((prev) => { const next = { ...prev, [question.id]: value }; answersRef.current = next; return next; })}
                    />
                    <span>
                      <strong className="mr-2">{String.fromCharCode(65 + optionIndex)}.</strong>
                      {option}
                    </span>
                  </label>
                );
              })}
            </div>
          </Card>
        )}

        <div className="flex items-center justify-between gap-3">
          <Button
            variant="secondary"
            disabled={index === 0}
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
          >
            Previous
          </Button>
          {index < total - 1 ? (
            <Button onClick={() => setIndex((value) => Math.min(total - 1, value + 1))}>
              Next
            </Button>
          ) : (
            <Button
              onClick={() => (isDemoRun && demoRun ? submitDemo(demoRun) : submit.mutate())}
              loading={submit.isPending}
            >
              <Send className="h-4 w-4" /> Submit
            </Button>
          )}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${
                  secondsLeft < 60 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <Clock className="h-4 w-4" /> {clock(secondsLeft)}
              </span>
              <span className="text-xs text-slate-400">
                {answered}/{total} answered
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: total }).map((_, dotIndex) => (
                <button
                  key={dotIndex}
                  type="button"
                  onClick={() => setIndex(dotIndex)}
                  aria-label={`Go to question ${dotIndex + 1}`}
                  className={`h-2.5 w-2.5 rounded-full ${
                    dotIndex === index
                      ? 'bg-plum'
                      : answers[running.questions[dotIndex]?.id ?? '']
                        ? 'bg-emerald-500'
                        : 'bg-slate-300'
                  }`}
                />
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
        <p className="mt-1 text-sm text-slate-500">
          Practise with demo questions now. Real past questions require a PIN/token.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="border-plum/15 bg-plum/[0.03]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-plum/10 text-plum">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">Demo CBT practice</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">
                Try a realistic CBT exam experience for free. Your score is shown at the end and is not saved.
              </p>
            </div>
          </div>
          <Badge tone="green">Free demo</Badge>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {DEMO_EXAMS.map((exam) => (
          <Card key={exam.id} className="flex h-full flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-plum">
                  {exam.kind === 'Job / Aptitude' ? <FlaskConical className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                </span>
                <Badge tone="slate">{exam.kind}</Badge>
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">{exam.title}</p>
              <p className="mt-1 text-xs text-slate-400">
                {exam.subject} Â· {exam.questions.length} questions Â· {exam.duration} minutes
              </p>
            </div>
            <Button variant="secondary" onClick={() => startDemo(exam)}>
              <PlayCircle className="h-4 w-4" /> Start demo
            </Button>
          </Card>
        ))}
      </div>

      <Card className="space-y-3 border-amber-200 bg-amber-50/60">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <LockKeyhole className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900">Real past questions (PIN / token required)</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Want real past questions for WAEC, JAMB, NECO, Post-UTME, job tests and more? Get a practice PIN/token to unlock the full past-question bank. (Coming next.)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/practice"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plum px-4 text-sm font-bold text-white hover:bg-plum-light"
          >
            <LockKeyhole className="h-4 w-4" /> Get PIN / token
          </Link>
          <Link
            to="/dashboard"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Go to dashboard
          </Link>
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
                  {exam.job_title
                    ? `${exam.job_title} Â· `
                    : exam.class_level
                      ? `${exam.class_level} Â· `
                      : ''}
                  {exam.subject ?? 'â€”'} Â· {exam.questions} questions Â· {exam.duration} minutes
                </p>
              </div>
              {exam.attempt?.status === 'SUBMITTED' ? (
                <Badge tone="green">
                  Score {exam.attempt.score}/{exam.attempt.total}
                </Badge>
              ) : (
                <Button onClick={() => start.mutate(exam.id)} loading={start.isPending}>
                  <PlayCircle className="h-4 w-4" />
                  {exam.attempt ? 'Continue' : 'Start'}
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
