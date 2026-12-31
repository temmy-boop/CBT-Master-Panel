import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { ChevronDown, Download, Plus, Save, Search, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { categoryLabel } from '@/lib/examCatalog';
import { Alert, Badge, Button, Card, Collapsible, Field, Input, Spinner } from '@/components/ui';
import { Flash } from '@/components/ui/Flash';
// CLASS_OPTIONS kept for backward compatibility; general CBT uses empty class filtering

interface Question {
  id: string;
  text: string;
  options: string[];
  correctOption: number;
  class?: string;
}

type ExamPurpose =
  | 'WAEC'
  | 'NECO'
  | 'JAMB'
  | 'BECE'
  | 'NABTEB'
  | 'GCE'
  | 'COMMON_ENTRANCE'
  | 'POST_UTME'
  | 'JOB'
  | 'APTITUDE'
  | 'PRACTICE'
  | 'GENERIC'
  | 'RECRUITMENT';

interface Exam {
  id: string;
  title: string;
  subject: string | null;
  purpose: ExamPurpose;
  year: number | null;
  job_opening_id: string | null;
  class_level: string | null;
  duration: number;
  total_marks: number;
  pass_mark: number | null;
  questions: Question[];
  status: string;
}

interface JobOpening {
  id: string;
  title: string;
  status: string;
}

const emptyQuestion = (): Question => ({
  id: Math.random().toString(36).slice(2, 10),
  text: '',
  options: ['', '', '', ''],
  correctOption: 0,
});

export default function CbtBuilder() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Exam | null>(null);
  const [form, setForm] = useState({
    title: '',
    subject: '',
    purpose: 'GENERIC' as ExamPurpose,
    year: '',
    job_opening_id: '',
    class_level: '',
    duration: '45',
    total_marks: '100',
    pass_mark: '50',
    status: 'Draft',
  });
  const [questions, setQuestions] = useState<Question[]>([]);
  const [openQuestions, setOpenQuestions] = useState<Record<string, boolean>>({});
  const [examSearch, setExamSearch] = useState('');
  const [examStatus, setExamStatus] = useState('all');
  const [visibleExamCount, setVisibleExamCount] = useState(9);
  const fileRef = useRef<HTMLInputElement>(null);

  function downloadTemplate() {
    const worksheet = XLSX.utils.json_to_sheet([
      {
        Class: form.purpose === 'RECRUITMENT' ? '' : form.class_level || 'JSS 1',
        Question: 'What is 2 + 2?',
        'Option A': '3',
        'Option B': '4',
        'Option C': '5',
        'Option D': '6',
        Correct: 'B',
      },
    ]);
    worksheet['!cols'] = [
      { wch: 12 },
      { wch: 48 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 10 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Questions');
    XLSX.writeFile(workbook, 'cbt-questions-template.xlsx');
  }

  async function handleUpload(file: File) {
    setNotice(null);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
      if (!sheet) throw new Error('That file has no sheets.');

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const letters = ['A', 'B', 'C', 'D'];

      const parsed = rows
        .map((row) => {
          const correct = String(row['Correct'] ?? 'A').trim().toUpperCase();
          return {
            id: Math.random().toString(36).slice(2, 10),
            text: String(row['Question'] ?? '').trim(),
            options: letters.map((letter) => String(row[`Option ${letter}`] ?? '').trim()),
            correctOption: Math.max(0, letters.indexOf(correct)),
            class: form.purpose === 'RECRUITMENT' ? '' : String(row['Class'] ?? '').trim(),
          };
        })
        .filter((q) => q.text && q.options.every(Boolean));

      if (parsed.length === 0) {
        setError('No valid questions found. Use the downloaded template.');
        return;
      }

      // If the whole file belongs to one class, adopt it. Otherwise keep only
      // the rows for the class selected in the form.
      // Class filtering only applies to ADMISSION purpose; other CBT types (JAMB, NECO, WAEC, etc.) use all questions.
      const classes = Array.from(new Set(parsed.map((q) => q.class).filter(Boolean)));
      let targetClass = '';
      const singleClass = classes[0];

      if (classes.length === 1 && singleClass) {
        targetClass = singleClass;
        setForm((prev) => ({ ...prev, class_level: singleClass }));
      }

      const mapped = targetClass
        ? parsed.filter((q) => !q.class || q.class.toLowerCase() === targetClass.toLowerCase())
        : parsed;

      if (mapped.length === 0) {
        setError(
          `Every question in that file is for a different class. Set "Class" to ${classes.join(
            ' or ',
          )} and upload again.`,
        );
        return;
      }

      const skipped = parsed.length - mapped.length;
      const targetLabel =
        targetClass || (form.purpose === 'RECRUITMENT' ? 'this vacancy' : form.purpose === 'GENERIC' ? 'all subjects' : 'all classes');
      setNotice(
        `Imported ${mapped.length} question${mapped.length === 1 ? '' : 's'} for ${targetLabel}.${
          skipped > 0
            ? ` Skipped ${skipped} row${skipped === 1 ? '' : 's'} for other classes.`
            : ''
        }`,
      );
      setQuestions((prev) => [...prev, ...mapped]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.');
    }
  }

  const exams = useQuery({
    queryKey: ['admin', 'exams'],
    queryFn: async (): Promise<Exam[]> => {
      const { data, error: queryError } = await supabase
        .from('exams')
        .select(
          'id, title, subject, purpose, year, job_opening_id, class_level, duration, total_marks, pass_mark, questions, status',
        )
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      return (data ?? []) as Exam[];
    },
  });

  const jobs = useQuery({
    queryKey: ['admin', 'jobs-for-cbt'],
    queryFn: async (): Promise<JobOpening[]> => {
      const { data, error: queryError } = await supabase
        .from('job_openings')
        .select('id, title, status')
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      return (data ?? []) as JobOpening[];
    },
  });

  const filteredExams = useMemo(() => {
    const needle = examSearch.trim().toLowerCase();
    return (exams.data ?? []).filter((exam) => {
      if (examStatus !== 'all' && exam.status !== examStatus) return false;
      if (!needle) return true;
      return (
        exam.title.toLowerCase().includes(needle) ||
        (exam.subject ?? '').toLowerCase().includes(needle) ||
        exam.purpose.toLowerCase().includes(needle)
      );
    });
  }, [exams.data, examSearch, examStatus]);
  const shownExams = filteredExams.slice(0, visibleExamCount);

  const save = useMutation({
    mutationFn: async () => {
      const { error: rpcError } = await supabase.rpc('admin_save_exam', {
        p: {
          id: editing?.id ?? null,
          title: form.title,
          subject: form.subject,
          purpose: form.purpose,
          year: form.year ? Number(form.year) : null,
          job_opening_id: form.purpose === 'RECRUITMENT' ? form.job_opening_id : null,
          class_level: form.purpose === 'RECRUITMENT' ? null : form.class_level,
          duration: Number(form.duration),
          total_marks: Number(form.total_marks),
          pass_mark: Number(form.pass_mark),
          status: form.status,
          questions,
        },
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setError(null);
      setNotice('Examination saved.');
      setEditing(null);
      setForm({ title: '', subject: '', purpose: 'GENERIC', year: '', job_opening_id: '', class_level: '', duration: '45', total_marks: '100', pass_mark: '50', status: 'Draft' });
      setQuestions([]);
      queryClient.invalidateQueries({ queryKey: ['admin', 'exams'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: rpcError } = await supabase.rpc('admin_delete_exam', { p_id: id });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'exams'] }),
    onError: (err: Error) => setError(err.message),
  });

  function startEdit(exam: Exam) {
    setEditing(exam);
    setForm({
      title: exam.title,
      subject: exam.subject ?? '',
      purpose: exam.purpose ?? 'GENERIC',
      year: exam.year ? String(exam.year) : '',
      job_opening_id: exam.job_opening_id ?? '',
      class_level: exam.class_level ?? '',
      duration: String(exam.duration),
      total_marks: String(exam.total_marks),
      pass_mark: String(exam.pass_mark ?? 50),
      status: exam.status,
    });
    setQuestions(exam.questions ?? []);
    setError(null);
    setNotice(null);
  }

  if (exams.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading exams…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">CBT builder</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create a computer-based test; candidates see it once it is Published. Published papers
          (WAEC, NECO, JAMB, BECE, NABTEB, GCE, Common Entrance, Post-UTME, Job Aptitude, etc.) appear
          on the candidate Read CBT Test page after they verify a Practice CBT PIN/token. Set the
          year so candidates can pick it from the year selector.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && (
        <Flash message={{ tone: 'success', text: notice }} onDone={() => setNotice(null)} />
      )}

      <Card className="max-w-4xl space-y-4">
        <h2 className="text-sm font-bold text-slate-900">
          {editing ? `Edit: ${editing.title}` : 'New examination'}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Title" htmlFor="exam-title">
            <Input id="exam-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <Field label="Subject" htmlFor="exam-subject">
            <Input id="exam-subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </Field>
          <Field label="Purpose" htmlFor="exam-purpose" hint="This is the category candidates select on Read CBT Test.">
            <select
              id="exam-purpose"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={form.purpose}
              onChange={(e) =>
                setForm({
                  ...form,
                  purpose: e.target.value as ExamPurpose,
                  job_opening_id: '',
                })
              }
            >
              <option value="WAEC">WAEC / SSCE</option>
              <option value="NECO">NECO</option>
              <option value="JAMB">JAMB UTME</option>
              <option value="BECE">BECE</option>
              <option value="NABTEB">NABTEB</option>
              <option value="GCE">GCE</option>
              <option value="COMMON_ENTRANCE">Common Entrance</option>
              <option value="POST_UTME">Post-UTME</option>
              <option value="JOB">Job Aptitude</option>
              <option value="APTITUDE">General Aptitude</option>
              <option value="PRACTICE">Practice CBT (PIN)</option>
              <option value="GENERIC">Generic CBT</option>
              <option value="RECRUITMENT">Jobs Recruitment</option>
            </select>
          </Field>
          {form.purpose !== 'RECRUITMENT' && (
            <Field label="Year" htmlFor="exam-year" hint="Shown in the candidate year selector.">
              <Input
                id="exam-year"
                type="number"
                min={1980}
                max={2100}
                value={form.year}
                placeholder="e.g. 2024"
                onChange={(e) => setForm({ ...form, year: e.target.value })}
              />
            </Field>
          )}
          {form.purpose === 'RECRUITMENT' ? (
            <Field label="Vacancy" htmlFor="exam-vacancy" hint="Invited candidates for this vacancy see the test.">
              <select
                id="exam-vacancy"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                value={form.job_opening_id}
                onChange={(e) => setForm({ ...form, job_opening_id: e.target.value })}
              >
                <option value="">Select a vacancy…</option>
                {(jobs.data ?? []).map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title} ({job.status})
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Class" htmlFor="exam-class" hint="Candidates only see papers for their class.">
              <select
                id="exam-class"
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                value={form.class_level}
                onChange={(e) => setForm({ ...form, class_level: e.target.value })}
              >
                <option value="">All classes</option>
                {['JSS 1', 'JSS 2', 'JSS 3', 'SSS 1', 'SSS 2'].map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Status" htmlFor="exam-status">
            <select
              id="exam-status"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {['Draft', 'Published', 'Closed'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Duration (min)" htmlFor="exam-duration">
            <Input id="exam-duration" type="number" min={1} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
          </Field>
          <Field label="Total marks" htmlFor="exam-total">
            <Input id="exam-total" type="number" min={1} value={form.total_marks} onChange={(e) => setForm({ ...form, total_marks: e.target.value })} />
          </Field>
          <Field label="Pass mark" htmlFor="exam-pass">
            <Input id="exam-pass" type="number" min={0} value={form.pass_mark} onChange={(e) => setForm({ ...form, pass_mark: e.target.value })} />
          </Field>
        </div>

        <div className="space-y-3" data-testid="cbt-question-cards">
          {questions.map((question, index) => {
            const isOpen = openQuestions[question.id] ?? (index === 0 || !question.text.trim());
            return (
              <div key={question.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenQuestions((prev) => ({ ...prev, [question.id]: !isOpen }))}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                    <span className="shrink-0 text-xs font-bold uppercase tracking-wide text-slate-400">
                      Question {index + 1}
                    </span>
                    {question.class && (
                      <span className="shrink-0 text-[11px] font-semibold text-slate-500">{question.class}</span>
                    )}
                    <span className="min-w-0 truncate text-xs text-slate-700">
                      {question.text.trim() || 'Untitled question'}
                    </span>
                  </button>
                  <Badge tone="green">{String.fromCharCode(65 + question.correctOption)}</Badge>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => prev.filter((q) => q.id !== question.id))}
                    className="shrink-0 text-xs font-bold text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
                {isOpen && (
                  <div className="space-y-3 border-t border-slate-100 p-4">
                    <Input
                      placeholder="Question text"
                      value={question.text}
                      onChange={(e) =>
                        setQuestions((prev) => prev.map((q) => (q.id === question.id ? { ...q, text: e.target.value } : q)))
                      }
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      {question.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.map((q) => (q.id === question.id ? { ...q, correctOption: optionIndex } : q)),
                              )
                            }
                            className={`h-8 w-8 shrink-0 rounded-full text-xs font-bold ${
                              question.correctOption === optionIndex
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                            title="Mark as correct"
                          >
                            {String.fromCharCode(65 + optionIndex)}
                          </button>
                          <Input
                            placeholder={`Option ${String.fromCharCode(65 + optionIndex)}`}
                            value={option}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((q) =>
                                  q.id === question.id
                                    ? { ...q, options: q.options.map((o, i) => (i === optionIndex ? e.target.value : o)) }
                                    : q,
                                ),
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">Tap a letter to mark the correct answer.</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}>
            <Plus className="h-4 w-4" /> Add question
          </Button>
          <Button variant="secondary" onClick={downloadTemplate}>
            <Download className="h-4 w-4" /> Template
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleUpload(file);
              event.target.value = '';
            }}
          />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" /> Upload questions
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>
            <Save className="h-4 w-4" /> {editing ? 'Save changes' : 'Create exam'}
          </Button>
          {editing && (
            <Button variant="ghost" onClick={() => { setEditing(null); setQuestions([]); }}>
              Cancel
            </Button>
          )}
        </div>
      </Card>

      <Collapsible
        title={`Saved exams (${exams.data?.length ?? 0})`}
        subtitle="Card grid · expand to browse or collapse to keep the page short"
        defaultOpen={false}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="Search title, subject or category…"
                value={examSearch}
                onChange={(e) => { setExamSearch(e.target.value); setVisibleExamCount(9); }}
              />
            </div>
            <select
              className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={examStatus}
              onChange={(e) => { setExamStatus(e.target.value); setVisibleExamCount(9); }}
              aria-label="Filter saved exams by status"
            >
              <option value="all">All statuses</option>
              <option value="Published">Published</option>
              <option value="Draft">Draft</option>
              <option value="Closed">Closed</option>
            </select>
            <span className="text-xs font-semibold text-slate-500">
              Showing {shownExams.length} of {filteredExams.length}
            </span>
          </div>

          {filteredExams.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
              No saved exams match this filter.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="cbt-exam-card-grid">
                {shownExams.map((exam) => (
                  <article
                    key={exam.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-plum/40 hover:shadow-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge tone={exam.status === 'Published' ? 'green' : exam.status === 'Closed' ? 'amber' : 'slate'}>
                        {exam.status}
                      </Badge>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        {categoryLabel(exam.purpose)}{exam.purpose !== 'RECRUITMENT' && exam.year ? ` ${exam.year}` : ''}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-black leading-snug text-slate-900" title={exam.title}>
                      {exam.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {exam.subject ?? 'No subject set'} ·{' '}
                      {exam.purpose === 'RECRUITMENT'
                        ? `Recruitment · ${jobs.data?.find((job) => job.id === exam.job_opening_id)?.title ?? 'Vacancy'}`
                        : `${categoryLabel(exam.purpose)} · ${exam.class_level ?? 'All classes'}`}
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-2 py-2 text-center">
                      <div>
                        <p className="text-sm font-black text-slate-900">{exam.questions.length}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Questions</p>
                      </div>
                      <div>
                        <p className="text-sm font-black text-slate-900">{exam.duration}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Minutes</p>
                      </div>
                      <div>
                        <p className="text-sm font-black text-slate-900">{exam.total_marks}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Marks</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-3">
                      <button type="button" onClick={() => startEdit(exam)} className="text-xs font-bold text-plum hover:underline">
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => confirm(`Delete ${exam.title}?`) && remove.mutate(exam.id)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              {filteredExams.length > shownExams.length && (
                <div className="text-center">
                  <Button variant="secondary" onClick={() => setVisibleExamCount((n) => n + 9)}>
                    Show {Math.min(9, filteredExams.length - shownExams.length)} more (
                    {shownExams.length} of {filteredExams.length})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Collapsible>
    </div>
  );
}
