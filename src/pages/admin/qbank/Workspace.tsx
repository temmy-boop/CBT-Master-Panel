import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Download,
  Edit3,
  FileJson,
  Layers,
  Plus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Alert, Badge, Button, Card, Collapsible, Field, Input } from '@/components/ui';
import {
  DIFFICULTY_OPTIONS,
  LICENSE_STATUS_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  approveQuestions,
  checkPublishReadiness,
  computeGovernanceSummary,
  isLicenseCleared,
  makeId,
  questionFingerprint,
  validateBuiltQuestion,
  type BankQuestion,
  type LicenseStatus,
  type SourceType,
} from '@/lib/questionBank';
import type { PaperOrigin, PaperRecord } from '@/lib/questionBankStore';
import {
  BANK_PURPOSE_OPTIONS,
  buildAdminSaveExamPayload,
  categoryDisplayLabel,
  downloadQuestionsCsv,
  downloadQuestionsJson,
  emptyPaperForm,
  newManualQuestion,
  paperToForm,
  questionSourceTone,
  sourceLabel,
  statusTone,
  validatePaperForm,
  verificationLabel,
  verificationTone,
  type PaperFormState,
} from './shared';
import { QuestionEditorModal } from './QuestionEditorModal';

const SELECT_CLASS =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

export interface SavePaperArgs {
  form: PaperFormState;
  questions: BankQuestion[];
  targetStatus?: string;
}

export function PaperWorkspace({
  initialPaper,
  initialFormOverrides,
  origin,
  cachedAt,
  defaultReviewer,
  subjectSuggestions,
  isSaving,
  onSave,
  onClose,
  onNotify,
}: {
  initialPaper: PaperRecord;
  initialFormOverrides?: Partial<PaperFormState>;
  origin: PaperOrigin;
  cachedAt?: string;
  defaultReviewer: string;
  subjectSuggestions: string[];
  isSaving: boolean;
  onSave: (payload: Record<string, unknown>, meta: { kind: 'save'; importedCount?: number }) => Promise<PaperRecord>;
  onClose: () => void;
  onNotify: (tone: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}) {
  const isNew = !initialPaper.id;
  const [form, setForm] = useState<PaperFormState>(() =>
    isNew ? emptyPaperForm(initialFormOverrides) : paperToForm(initialPaper),
  );
  const [questions, setQuestions] = useState<BankQuestion[]>(() => initialPaper.questions.map((q) => ({ ...q, options: [...q.options] })));
  const [reviewer, setReviewer] = useState(defaultReviewer);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [filterReview, setFilterReview] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [filterDifficulty, setFilterDifficulty] = useState('all');
  const [bulkSource, setBulkSource] = useState<SourceType | ''>('');
  const [bulkLicense, setBulkLicense] = useState<LicenseStatus | ''>('');
  const [confirmBulkRemove, setConfirmBulkRemove] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [editing, setEditing] = useState<{ question: BankQuestion; mode: 'new' | 'edit'; targetId?: string; isCopy?: boolean; position?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showErrorFilterHint, setShowErrorFilterHint] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const setField = (patch: Partial<PaperFormState>) => setForm((prev) => ({ ...prev, ...patch }));
  const purposeLocked = !isNew;

  const perQuestionCheck = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateBuiltQuestion>>();
    for (const q of questions) map.set(q.id, validateBuiltQuestion(q));
    return map;
  }, [questions]);

  const errorQuestions = useMemo(
    () => questions.filter((q) => (perQuestionCheck.get(q.id)?.errors.length ?? 0) > 0),
    [questions, perQuestionCheck],
  );

  const readiness = useMemo(() => checkPublishReadiness(questions), [questions]);
  const gov = useMemo(() => computeGovernanceSummary(questions), [questions]);

  const duplicateIds = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const q of questions) {
      if (!q.text.trim()) continue;
      const fp = questionFingerprint(q.text, q.options);
      if (seen.has(fp)) dupes.add(q.id);
      else seen.add(fp);
    }
    return dupes;
  }, [questions]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        if (needle) {
          const hay = `${q.text} ${q.topic ?? ''} ${q.subtopic ?? ''} ${q.options.join(' ')}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        if (filterSource !== 'all') {
          if (filterSource === '__legacy' && q.sourceType) return false;
          if (filterSource !== '__legacy' && q.sourceType !== filterSource) return false;
        }
        if (filterDifficulty !== 'all' && (q.difficulty ?? 'medium') !== filterDifficulty) return false;
        if (filterReview !== 'all') {
          if (filterReview === 'errors' && (perQuestionCheck.get(q.id)?.errors.length ?? 0) === 0) return false;
          if (filterReview === 'duplicates' && !duplicateIds.has(q.id)) return false;
          if (filterReview === 'legacy' && q.sourceType) return false;
          if (filterReview === 'pending_review' && (!q.sourceType || q.verificationStatus !== 'pending_review')) return false;
          if (filterReview === 'verified' && !(q.verificationStatus === 'verified' && q.reviewer)) return false;
          if (filterReview === 'rejected' && q.verificationStatus !== 'rejected') return false;
        }
        return true;
      });
  }, [questions, search, filterSource, filterDifficulty, filterReview, perQuestionCheck, duplicateIds]);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function requireReviewer(): string | null {
    const clean = reviewer.trim();
    if (!clean) {
      setError('Enter the reviewer name in the Review & Approval bar before approving or rejecting questions.');
      onNotify('warning', 'Reviewer name is required to record a human review.');
      return null;
    }
    return clean;
  }

  function handleApprove(ids: Set<string>) {
    if (ids.size === 0) {
      onNotify('info', 'Select at least one question to approve.');
      return;
    }
    const name = requireReviewer();
    if (!name) return;
    setError(null);
    setQuestions((prev) => approveQuestions(prev, ids, name));
    setSelected(new Set());
    onNotify('success', `${ids.size} question(s) marked as verified by ${name}. Click Save to store on the server.`);
  }

  function handleReject(ids: Set<string>) {
    if (ids.size === 0) return;
    const name = requireReviewer();
    if (!name) return;
    const now = new Date().toISOString();
    setQuestions((prev) =>
      prev.map((q) =>
        ids.has(q.id)
          ? { ...q, verificationStatus: 'rejected', reviewer: name, reviewDate: now, updatedAt: now }
          : q,
      ),
    );
    setSelected(new Set());
    onNotify('info', `${ids.size} question(s) marked rejected. Rejected questions block publishing until removed.`);
  }

  function applyBulkSource() {
    if (!bulkSource || selected.size === 0) return;
    const now = new Date().toISOString();
    const defaultLicense: LicenseStatus =
      bulkSource === 'original_platform' || bulkSource === 'ai_assisted_draft' ? 'not_required_original' : 'unverified';
    setQuestions((prev) =>
      prev.map((q) =>
        selected.has(q.id)
          ? {
              ...q,
              sourceType: bulkSource,
              licenseStatus: q.licenseStatus && q.sourceType === bulkSource ? q.licenseStatus : defaultLicense,
              verificationStatus: 'pending_review',
              reviewer: undefined,
              reviewDate: undefined,
              updatedAt: now,
            }
          : q,
      ),
    );
    setBulkSource('');
    onNotify('info', 'Source classification updated and previous approvals reset for re-review.');
  }

  function applyBulkLicense() {
    if (!bulkLicense || selected.size === 0) return;
    setQuestions((prev) =>
      prev.map((q) => (selected.has(q.id) ? { ...q, licenseStatus: bulkLicense } : q)),
    );
    setBulkLicense('');
    onNotify('success', 'Licence status updated on selected questions. Remember to Save.');
  }

  function removeQuestions(ids: Set<string>) {
    setQuestions((prev) => prev.filter((q) => !ids.has(q.id)));
    setSelected(new Set());
    setConfirmBulkRemove(false);
    setEditing(null);
  }

  function moveQuestion(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const a = next[index];
      const b = next[target];
      if (!a || !b) return prev;
      next[index] = b;
      next[target] = a;
      return next;
    });
  }

  async function handleSave(targetStatus?: string) {
    setError(null);
    setShowErrorFilterHint(false);

    if (form.purpose === 'ADMISSION' || form.purpose === 'RECRUITMENT') {
      setError('Admission and Recruitment papers are managed in Examinations / CBT builder so session and vacancy links stay intact. You can export or copy questions from them here instead.');
      return;
    }
    const formErrors = validatePaperForm(form, { bankOnly: true });
    if (formErrors.length > 0) {
      setError(formErrors[0] ?? 'Please check the paper settings.');
      return;
    }
    if (errorQuestions.length > 0) {
      setError(
        `${errorQuestions.length} question(s) have structural errors (e.g. empty options or out-of-range correct answer). Fix or remove them before saving so live grading stays accurate.`,
      );
      setShowErrorFilterHint(true);
      return;
    }
    const status = targetStatus ?? form.status;
    if (status === 'Published' && !readiness.ok) {
      setError(
        `Publishing is blocked by the human-review / licensing gate: ${readiness.messages
          .filter((m) => !m.includes('advisory only'))
          .join(' ')} You can save as Draft now, review the flagged items, and publish afterwards.`,
      );
      return;
    }
    if (origin === 'device_copy' && !confirmOverwrite) {
      setError('Confirm the device-copy overwrite checkbox above before saving this paper.');
      return;
    }

    const payload = buildAdminSaveExamPayload(form, questions, { targetStatus: status });
    try {
      const saved = await onSave(payload, { kind: 'save' });
      setForm(paperToForm(saved));
      setQuestions(saved.questions.map((q) => ({ ...q, options: [...q.options] })));
      onNotify('success', `Paper “${saved.title}” saved as ${saved.status} (${saved.questions.length} questions).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the paper.');
    }
  }

  const targetPublishOk = readiness.ok && errorQuestions.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 text-sm font-bold text-plum hover:underline"
        >
          <ChevronLeft className="h-4 w-4" /> Back to question papers
        </button>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              downloadQuestionsJson(questions, `paper-${(form.title || 'export').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, form.title);
              setExportNote('JSON backup exported (contains answer keys — keep it private).');
            }}
          >
            <FileJson className="h-3.5 w-3.5" /> Export JSON
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              downloadQuestionsCsv(questions, `paper-${(form.title || 'export').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`);
              setExportNote('CSV exported with options, answer letters and provenance columns.');
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {origin === 'device_copy' && (
        <Alert tone="warning" title="Editing from a device copy saved on this browser">
          <p>
            Live RLS (<code className="font-mono">exams_read</code>) does not return this paper’s questions to your role via direct table SELECT because its <code className="font-mono">session_id</code> is empty. This working copy was saved to the server on this browser {cachedAt ? `at ${new Date(cachedAt).toLocaleString()}` : 'earlier'}.
            Saving will overwrite the server paper’s questions from this copy.
          </p>
          <label className="mt-3 flex items-start gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={confirmOverwrite}
              onChange={(e) => setConfirmOverwrite(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-400"
            />
            I confirm that I want to overwrite this server paper with the questions shown below (saved via admin_save_exam).
          </label>
        </Alert>
      )}

      {error && (
        <Alert tone="error" title="Action needed">
          <p>{error}</p>
          {showErrorFilterHint && (
            <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => setFilterReview('errors')}>
              Show questions with errors
            </Button>
          )}
        </Alert>
      )}
      {exportNote && (
        <Alert tone="info" title="Export ready">
          <div className="flex items-center justify-between gap-2">
            <span>{exportNote}</span>
            <button type="button" onClick={() => setExportNote(null)} className="text-xs font-bold underline">Dismiss</button>
          </div>
        </Alert>
      )}

      {/* Paper metadata */}
      <Collapsible
        title={isNew ? 'New paper — settings & metadata' : `Paper settings: ${form.title}`}
        subtitle="Category uses the live database purpose codes and is locked once a paper exists so session or catalogue links cannot be silently detached."
        defaultOpen={isNew}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Field label="Paper title *" htmlFor="ws-title">
              <Input id="ws-title" value={form.title} onChange={(e) => setField({ title: e.target.value })} placeholder="e.g. Mathematics Practice — Algebra Set 1" />
            </Field>
          </div>
          <Field label="Subject" htmlFor="ws-subject">
            <Input id="ws-subject" list="qbank-subjects" value={form.subject} onChange={(e) => setField({ subject: e.target.value })} placeholder="e.g. Mathematics" />
            <datalist id="qbank-subjects">
              {subjectSuggestions.map((s) => <option key={s} value={s} />)}
            </datalist>
          </Field>
          <Field label="Category / exam body" htmlFor="ws-purpose" hint={purposeLocked ? 'Locked on existing papers to protect category/session integrity' : 'Maps to exams.purpose (DB constraint)'}>
            <select
              id="ws-purpose"
              className={SELECT_CLASS}
              value={form.purpose}
              disabled={purposeLocked}
              onChange={(e) => setField({ purpose: e.target.value })}
            >
              {!purposeLocked ? null : <option value={form.purpose}>{categoryDisplayLabel(form.purpose)} ({form.purpose})</option>}
              {BANK_PURPOSE_OPTIONS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
            </select>
          </Field>
          <Field label="Year (1980–2100 or blank)" htmlFor="ws-year">
            <Input id="ws-year" value={form.year} onChange={(e) => setField({ year: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })} placeholder="e.g. 2025 or blank" />
          </Field>
          <Field label="Class level (optional)" htmlFor="ws-class">
            <Input id="ws-class" value={form.class_level} onChange={(e) => setField({ class_level: e.target.value })} placeholder="e.g. SS 3 (leave blank for all)" />
          </Field>
          <Field label="Duration (minutes)" htmlFor="ws-duration">
            <Input id="ws-duration" inputMode="numeric" value={form.duration} onChange={(e) => setField({ duration: e.target.value.replace(/[^0-9]/g, '') })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Total marks" htmlFor="ws-total">
              <Input id="ws-total" inputMode="decimal" value={form.total_marks} onChange={(e) => setField({ total_marks: e.target.value.replace(/[^0-9.]/g, '') })} />
            </Field>
            <Field label="Pass mark" htmlFor="ws-pass">
              <Input id="ws-pass" inputMode="decimal" value={form.pass_mark} onChange={(e) => setField({ pass_mark: e.target.value.replace(/[^0-9.]/g, '') })} />
            </Field>
          </div>
          <Field label="Paper status" htmlFor="ws-status" hint="Published non-ADMISSION papers appear on /read-cbt-test">
            <select id="ws-status" className={SELECT_CLASS} value={form.status} onChange={(e) => setField({ status: e.target.value })}>
              <option value="Draft">Draft (not visible to students)</option>
              <option value="Published">Published (subject to review gate)</option>
              <option value="Closed">Closed (hidden from students)</option>
            </select>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone={statusTone(form.status)}>{form.status}</Badge>
          <span>Category: <strong>{categoryDisplayLabel(form.purpose)}</strong></span>
          <span>· Paid catalogue note: publishing a paper makes it visible in <code className="font-mono">practice_tests()</code> and requires a Practice CBT PIN to start.</span>
        </div>
      </Collapsible>

      {/* Governance summary */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <ShieldCheck className="h-5 w-5 text-plum" /> Content governance & publishing readiness
            </h3>
            <p className="text-xs text-slate-500">
              Original questions are never labelled past questions. Classified questions require a named human reviewer and cleared licensing before publishing. Legacy unclassified questions are advisory only.
            </p>
          </div>
          {targetPublishOk ? (
            <Badge tone="green">Ready to publish</Badge>
          ) : (
            <Badge tone="amber">Draft-only until resolved</Badge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-2xl font-black text-slate-900">{questions.length}</p>
            <p className="text-xs font-semibold text-slate-500">Total questions</p>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3">
            <p className="text-2xl font-black text-emerald-700">{gov.verified}</p>
            <p className="text-xs font-semibold text-emerald-700">Verified by reviewer</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-3">
            <p className="text-2xl font-black text-amber-700">{readiness.unverifiedCount}</p>
            <p className="text-xs font-semibold text-amber-800">Awaiting human review</p>
          </div>
          <div className="rounded-xl bg-amber-50/70 p-3">
            <p className="text-2xl font-black text-amber-700">{gov.aiDrafts}</p>
            <p className="text-xs font-semibold text-amber-800">AI drafts (review gated)</p>
          </div>
          <div className="rounded-xl bg-rose-50 p-3">
            <p className="text-2xl font-black text-rose-700">{readiness.licenseBlockedCount + readiness.rejectedCount}</p>
            <p className="text-xs font-semibold text-rose-700">Licence / rejected blocks</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-2xl font-black text-slate-700">{readiness.legacyCount}</p>
            <p className="text-xs font-semibold text-slate-500">Legacy unclassified</p>
          </div>
        </div>

        {gov.topTopics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-500">Top topics:</span>
            {gov.topTopics.map((t) => (
              <button
                key={t.topic}
                type="button"
                onClick={() => setSearch(t.topic)}
                className="rounded-full bg-lilac px-2.5 py-1 font-semibold text-plum hover:bg-plum hover:text-white"
              >
                {t.topic} ({t.count})
              </button>
            ))}
          </div>
        )}

        {/* Reviewer + approval bar */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Field label="Human reviewer name (recorded on approval)" htmlFor="ws-reviewer">
                <Input id="ws-reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Full name of reviewer" />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => handleApprove(selected)} disabled={selected.size === 0}>
                <ShieldCheck className="h-4 w-4" /> Approve selected ({selected.size})
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  const ids = new Set(
                    questions
                      .filter((q) => isLicenseCleared(q) && (perQuestionCheck.get(q.id)?.errors.length ?? 0) === 0)
                      .map((q) => q.id),
                  );
                  handleApprove(ids);
                }}
              >
                <CheckCircle2 className="h-4 w-4" /> Approve all licence-cleared & valid
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => handleReject(selected)} disabled={selected.size === 0}>
                <ShieldAlert className="h-4 w-4 text-rose-600" /> Reject selected
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-3">
            <div className="w-56">
              <Field label="Bulk source classification" htmlFor="ws-bulk-source">
                <select id="ws-bulk-source" className={SELECT_CLASS} value={bulkSource} onChange={(e) => setBulkSource(e.target.value as SourceType | '')}>
                  <option value="">— Choose source —</option>
                  {SOURCE_TYPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={applyBulkSource} disabled={!bulkSource || selected.size === 0}>
              Apply source to selected
            </Button>
            <div className="w-64">
              <Field label="Bulk licence status" htmlFor="ws-bulk-lic">
                <select id="ws-bulk-lic" className={SELECT_CLASS} value={bulkLicense} onChange={(e) => setBulkLicense(e.target.value as LicenseStatus | '')}>
                  <option value="">— Choose licence status —</option>
                  {LICENSE_STATUS_OPTIONS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </Field>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={applyBulkLicense} disabled={!bulkLicense || selected.size === 0}>
              Apply licence to selected
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            Tip: “Original platform question” = independently written for this platform (never past questions). “Licensed past question” requires licence status Licensed / Public domain and source details. Changing source type resets prior approval for fresh review.
          </p>
        </div>
      </Card>

      {/* Questions toolbar & list */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-black text-slate-900">Questions in this paper ({questions.length})</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditing({ question: newManualQuestion(), mode: 'new' });
              }}
            >
              <Plus className="h-4 w-4" /> Add question manually
            </Button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input className="pl-9" placeholder="Search text, topic or options…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className={SELECT_CLASS} value={filterReview} onChange={(e) => setFilterReview(e.target.value)} aria-label="Filter by review or issue status">
            <option value="all">All review statuses</option>
            <option value="pending_review">Pending human review</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
            <option value="legacy">Legacy / unclassified</option>
            <option value="errors">Has structural errors ({errorQuestions.length})</option>
            <option value="duplicates">Duplicates only ({duplicateIds.size})</option>
          </select>
          <select className={SELECT_CLASS} value={filterSource} onChange={(e) => setFilterSource(e.target.value)} aria-label="Filter by source type">
            <option value="all">All sources</option>
            {SOURCE_TYPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            <option value="__legacy">Unclassified (legacy)</option>
          </select>
          <select className={SELECT_CLASS} value={filterDifficulty} onChange={(e) => setFilterDifficulty(e.target.value)} aria-label="Filter by difficulty">
            <option value="all">All difficulties</option>
            {DIFFICULTY_OPTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>

        {duplicateIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4" /> {duplicateIds.size} duplicate question(s) found inside this paper (identical wording and options).
            </span>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setFilterReview('duplicates'); setSelected(new Set(duplicateIds)); }}>
              Select duplicates to review/remove
            </Button>
          </div>
        )}

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-plum/20 bg-lilac/60 px-3 py-2 text-xs">
            <span className="font-bold text-plum">{selected.size} selected</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
              {confirmBulkRemove ? (
                <>
                  <Button type="button" size="sm" variant="danger" onClick={() => removeQuestions(selected)}>
                    Confirm remove {selected.size} from paper
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmBulkRemove(false)}>Keep them</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmBulkRemove(true)}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" /> Remove selected from paper
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={filtered.length > 0 && filtered.every(({ q }) => selected.has(q.id))}
              onChange={(e) => {
                if (e.target.checked) setSelected(new Set(filtered.map(({ q }) => q.id)));
                else setSelected(new Set());
              }}
              className="h-4 w-4 rounded border-slate-300"
            />
            Select all {filtered.length} shown
          </label>
          <span>Showing {filtered.length} of {questions.length} · Changes apply when you click Save</span>
        </div>

        {questions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <Layers className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-bold text-slate-700">No questions in this paper yet</p>
            <p className="text-xs text-slate-500">Add a question manually above, or go back and use the Import Questions wizard to upload CSV, Excel or JSON.</p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No questions match the current filters.</p>
        ) : (
          <div className="space-y-3">
            {filtered.map(({ q, idx }) => {
              const check = perQuestionCheck.get(q.id) ?? { errors: [], warnings: [] };
              const licenceBad = q.sourceType ? !isLicenseCleared(q) : false;
              const correctText = q.options[q.correctOption];
              return (
                <div
                  key={q.id}
                  className={`rounded-xl border p-4 transition ${
                    check.errors.length > 0
                      ? 'border-rose-200 bg-rose-50/30'
                      : selected.has(q.id)
                        ? 'border-plum/40 bg-lilac/30'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selected.has(q.id)}
                        onChange={() => toggleSelect(q.id)}
                        className="h-4 w-4 rounded border-slate-300"
                        aria-label={`Select question ${idx + 1}`}
                      />
                      <span className="text-xs font-black text-slate-500">#{idx + 1}</span>
                      <Badge tone="blue">{q.topic?.trim() || 'No topic'}</Badge>
                      <Badge tone="slate">{q.difficulty ?? 'medium'}</Badge>
                      {q.options.length === 2 && <Badge tone="slate">True/False</Badge>}
                      {duplicateIds.has(q.id) && <Badge tone="amber">Duplicate</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={questionSourceTone(q.sourceType)}>{sourceLabel(q.sourceType)}</Badge>
                      <Badge tone={verificationTone(q.verificationStatus, Boolean(q.sourceType))}>
                        {verificationLabel(q.verificationStatus, Boolean(q.sourceType))}
                      </Badge>
                      <div className="flex items-center gap-0.5 ml-1">
                        <button type="button" onClick={() => moveQuestion(idx, -1)} disabled={idx === 0} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" title="Move up" aria-label="Move question up">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => moveQuestion(idx, 1)} disabled={idx === questions.length - 1} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" title="Move down" aria-label="Move question down">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              mode: 'new',
                              isCopy: true,
                              position: idx + 1,
                              question: {
                                ...q,
                                id: makeId('q'),
                                options: [...q.options],
                                verificationStatus: q.sourceType ? 'pending_review' : q.verificationStatus,
                                reviewer: q.sourceType ? undefined : q.reviewer,
                                reviewDate: q.sourceType ? undefined : q.reviewDate,
                              },
                            })
                          }
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-plum"
                          title="Duplicate as a new question (resets approval for classified questions)"
                          aria-label={`Duplicate question ${idx + 1}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing({ question: { ...q, options: [...q.options] }, mode: 'edit', targetId: q.id })}
                          className="rounded p-1.5 text-plum hover:bg-lilac"
                          title="Edit question"
                          aria-label={`Edit question ${idx + 1}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeQuestions(new Set([q.id]))}
                          className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Remove from working paper (saved when you Save)"
                          aria-label={`Remove question ${idx + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap text-sm font-semibold text-slate-900">{q.text || <em className="text-rose-600">Missing question text</em>}</p>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, oi) => {
                      const isCorrect = oi === q.correctOption && check.errors.length === 0;
                      const badCorrect = oi === q.correctOption && check.errors.length > 0;
                      return (
                        <div
                          key={oi}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            isCorrect
                              ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                              : badCorrect
                                ? 'border-rose-200 bg-rose-50 text-rose-800'
                                : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          <span><strong className="mr-1">{String.fromCharCode(65 + oi)}.</strong>{opt || <em className="text-rose-500">(empty)</em>}</span>
                          {isCorrect && <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700"><Check className="h-3 w-3" /> Correct</span>}
                        </div>
                      );
                    })}
                  </div>

                  {check.errors.length === 0 && correctText !== undefined && (
                    <p className="mt-2 text-xs text-emerald-700">
                      Answer key: <strong>Option {String.fromCharCode(65 + q.correctOption)}</strong>
                    </p>
                  )}

                  {q.explanation && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <strong className="text-slate-700">Explanation:</strong> {q.explanation}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    {q.sourceType && (
                      <Badge tone={licenceBad ? 'red' : 'green'}>
                        {licenceBad ? 'Licence not cleared' : `Licence OK`}
                      </Badge>
                    )}
                    {q.sourceName && <span>Source: {q.sourceName}</span>}
                    {q.sourceReference && <span>· Ref: {q.sourceReference}</span>}
                    {q.reviewer && <span>· Reviewer: {q.reviewer}</span>}
                    {q.class && <span>· Class tag: {q.class}</span>}
                  </div>

                  {check.errors.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs font-semibold text-rose-600">
                      {check.errors.map((e) => <li key={e}>{e}</li>)}
                    </ul>
                  )}
                  {check.warnings.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-amber-700">{check.warnings.slice(0, 3).join(' · ')}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Sticky-ish bottom save bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 border-plum/20 bg-white">
        <div className="text-xs text-slate-600">
          <p className="font-bold text-slate-800">
            Ready to save: {questions.length} question(s), {errorQuestions.length} with structural errors.
          </p>
          <p className="text-slate-500">
            {targetPublishOk
              ? 'All governance checks pass — this paper can be saved as Draft or Published.'
              : 'Will be saved as Draft unless human review & licensing gates pass for Publish.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>Close</Button>
          <Button
            type="button"
            variant="secondary"
            loading={isSaving}
            onClick={() => void handleSave('Draft')}
          >
            <Save className="h-4 w-4" /> Save as Draft
          </Button>
          <Button
            type="button"
            loading={isSaving}
            onClick={() => void handleSave(form.status === 'Closed' ? 'Closed' : 'Published')}
          >
            <ShieldCheck className="h-4 w-4" /> {form.status === 'Closed' ? 'Save (keep Closed)' : 'Save & Publish'}
          </Button>
        </div>
      </Card>

      <QuestionEditorModal
        open={Boolean(editing)}
        title={editing?.mode === 'new' ? (editing.isCopy ? 'Duplicate question (added as a new item)' : 'Add question manually') : 'Edit question'}
        initial={editing?.question ?? null}
        onClose={() => setEditing(null)}
        onSave={(updated) => {
          const current = editing;
          setQuestions((prev) => {
            if (current?.mode === 'edit' && current.targetId) {
              return prev.map((q) => (q.id === current.targetId ? updated : q));
            }
            if (current?.mode === 'new' && current.position !== undefined && current.position <= prev.length) {
              const next = [...prev];
              next.splice(current.position, 0, updated);
              return next;
            }
            return [...prev, updated];
          });
          onNotify('success', 'Question updated in working paper. Remember to Save the paper.');
        }}
      />
    </div>
  );
}
