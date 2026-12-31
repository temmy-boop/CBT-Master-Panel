import { useMemo, useState } from 'react';
import { Check, Copy, Layers, Search } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import type { FlashTone } from '@/components/ui/Flash';
import {
  DIFFICULTY_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  checkPublishReadiness,
  planCrossPaperCopy,
  type BankQuestion,
} from '@/lib/questionBank';
import type { PaperRecord, PaperViewItem } from '@/lib/questionBankStore';
import {
  BANK_PURPOSE_OPTIONS,
  buildAdminSaveExamPayload,
  categoryDisplayLabel,
  emptyPaperForm,
  paperToForm,
  questionSourceTone,
  sourceLabel,
  statusTone,
  validatePaperForm,
  verificationLabel,
  verificationTone,
  type PaperFormState,
} from './shared';

const SELECT_CLASS =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

interface FlatQuestionRow {
  key: string;
  paperId: string;
  paperTitle: string;
  paperPurpose: string;
  paperStatus: string;
  origin: PaperViewItem['origin'];
  question: BankQuestion;
  position: number;
}

export function CrossPaperExplorer({
  papers,
  onSaveExam,
  onOpenPaper,
  onNotify,
}: {
  papers: PaperViewItem[];
  onSaveExam: (
    payload: Record<string, unknown>,
    meta: { kind: 'copy'; summary: string; detail?: string },
  ) => Promise<PaperRecord>;
  onOpenPaper: (paperId: string) => void;
  onNotify: (tone: FlashTone, text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [paperFilter, setPaperFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [visibleLimit, setVisibleLimit] = useState(60);

  const [targetMode, setTargetMode] = useState<'existing' | 'new'>('existing');
  const [targetKey, setTargetKey] = useState('');
  const [newPaper, setNewPaper] = useState<PaperFormState>(() =>
    emptyPaperForm({ year: '', duration: '30', purpose: 'GENERIC' }),
  );
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ paper: PaperRecord; copiedCount: number; skipped: number } | null>(null);

  const readablePapers = useMemo(
    () => papers.filter((p) => Boolean(p.paper)),
    [papers],
  );

  const flatRows = useMemo<FlatQuestionRow[]>(() => {
    const out: FlatQuestionRow[] = [];
    for (const item of readablePapers) {
      const paper = item.paper;
      if (!paper) continue;
      paper.questions.forEach((q, idx) => {
        out.push({
          key: `${paper.id}::${q.id}::${idx}`,
          paperId: paper.id,
          paperTitle: paper.title,
          paperPurpose: paper.purpose,
          paperStatus: paper.status,
          origin: item.origin,
          question: q,
          position: idx + 1,
        });
      });
    }
    return out;
  }, [readablePapers]);

  const categoriesInData = useMemo(() => {
    const set = new Set(readablePapers.map((p) => p.purpose).filter(Boolean));
    return Array.from(set).sort((a, b) => categoryDisplayLabel(a).localeCompare(categoryDisplayLabel(b)));
  }, [readablePapers]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return flatRows.filter((row) => {
      const q = row.question;
      if (needle) {
        const hay = `${q.text} ${q.topic ?? ''} ${q.subtopic ?? ''} ${q.options.join(' ')} ${row.paperTitle}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (categoryFilter !== 'all' && row.paperPurpose !== categoryFilter) return false;
      if (paperFilter !== 'all' && row.paperId !== paperFilter) return false;
      if (sourceFilter !== 'all') {
        if (sourceFilter === '__legacy' && q.sourceType) return false;
        if (sourceFilter !== '__legacy' && q.sourceType !== sourceFilter) return false;
      }
      if (difficultyFilter !== 'all' && (q.difficulty ?? 'medium') !== difficultyFilter) return false;
      if (reviewFilter !== 'all') {
        if (reviewFilter === 'legacy' && q.sourceType) return false;
        if (reviewFilter === 'verified' && !(q.verificationStatus === 'verified' && q.reviewer)) return false;
        if (reviewFilter === 'pending_review' && !(q.sourceType && q.verificationStatus === 'pending_review')) return false;
        if (reviewFilter === 'rejected' && q.verificationStatus !== 'rejected') return false;
      }
      return true;
    });
  }, [flatRows, search, categoryFilter, paperFilter, sourceFilter, difficultyFilter, reviewFilter]);

  const editableTargets = useMemo(
    () =>
      readablePapers.filter(
        (p) => p.editable && p.paper && p.paper.purpose !== 'ADMISSION' && p.paper.purpose !== 'RECRUITMENT',
      ),
    [readablePapers],
  );

  const selectedQuestions = useMemo(() => {
    const out: BankQuestion[] = [];
    for (const row of flatRows) {
      if (selectedKeys.has(row.key)) out.push(row.question);
    }
    return out;
  }, [flatRows, selectedKeys]);

  const targetItem = editableTargets.find((p) => p.key === targetKey) ?? null;
  const targetExisting = useMemo(
    () => (targetMode === 'existing' ? targetItem?.paper?.questions ?? [] : []),
    [targetMode, targetItem],
  );
  const copyPreview = useMemo(
    () => planCrossPaperCopy(targetExisting, selectedQuestions, { allowDuplicates }),
    [targetExisting, selectedQuestions, allowDuplicates],
  );

  function toggleKey(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleCopy() {
    setError(null);
    if (selectedQuestions.length === 0) {
      setError('Select at least one question to copy.');
      return;
    }
    if (targetMode === 'existing' && !targetItem?.paper) {
      setError('Choose a target paper to copy the selected questions into.');
      return;
    }
    if (targetMode === 'existing' && targetItem?.origin === 'device_copy' && !confirmOverwrite) {
      setError('Confirm the device-copy overwrite checkbox before saving to this target paper.');
      return;
    }

    const form: PaperFormState =
      targetMode === 'existing' && targetItem?.paper
        ? paperToForm(targetItem.paper)
        : { ...newPaper, id: null, status: 'Draft' };
    const formErrors = validatePaperForm(form, { bankOnly: true });
    if (formErrors.length > 0) {
      setError(formErrors[0] ?? 'Check target paper settings.');
      return;
    }

    // Never copy unreviewed or licence-blocked content directly into a Published paper as Published.
    const readiness = planCrossPaperCopy(targetExisting, selectedQuestions, { allowDuplicates });
    const readinessAfter = checkPublishReadiness(readiness.merged);
    let targetStatus = form.status;
    if (targetStatus === 'Published' && !readinessAfter.ok) {
      targetStatus = 'Draft';
    }

    setCopying(true);
    try {
      const payload = buildAdminSaveExamPayload(form, readiness.merged, { targetStatus });
      const saved = await onSaveExam(payload, {
        kind: 'copy',
        summary: `Copied ${readiness.copied.length} question(s) into “${form.title}” from Cross-paper explorer`,
        detail: `${readiness.skippedDuplicateCount} duplicates skipped`,
      });
      setLastResult({ paper: saved, copiedCount: readiness.copied.length, skipped: readiness.skippedDuplicateCount });
      setSelectedKeys(new Set());
      setConfirmOverwrite(false);
      onNotify('success', `Copied ${readiness.copied.length} question(s) to “${saved.title}”.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copy failed.');
      onNotify('error', 'Could not save copied questions.');
    } finally {
      setCopying(false);
    }
  }

  return (
    <div className="space-y-5">
      <Alert tone="info" title="Search across all papers you can read">
        Searches questions in every paper visible to this browser (live server-readable papers plus papers saved on this device). Published papers that RLS hides from SELECT contribute their metadata on the Papers tab and their questions once edited here on this device. Copied questions receive brand-new IDs and keep their original source, licence and review provenance.
      </Alert>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
            <Search className="h-5 w-5 text-plum" /> Cross-paper question search ({flatRows.length.toLocaleString()} questions indexed)
          </h3>
          {selectedKeys.size > 0 && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setSelectedKeys(new Set())}>
              Clear {selectedKeys.size} selected
            </Button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div className="relative md:col-span-2 lg:col-span-3">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <Input className="pl-9" placeholder="Search question wording, topic, subtopic, option text or paper title…" value={search} onChange={(e) => { setSearch(e.target.value); setVisibleLimit(60); }} />
          </div>
          <select className={SELECT_CLASS} value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setVisibleLimit(60); }} aria-label="Filter by category">
            <option value="all">All categories</option>
            {categoriesInData.map((c) => <option key={c} value={c}>{categoryDisplayLabel(c)} ({c})</option>)}
          </select>
          <select className={SELECT_CLASS} value={paperFilter} onChange={(e) => { setPaperFilter(e.target.value); setVisibleLimit(60); }} aria-label="Filter by paper">
            <option value="all">All readable papers</option>
            {readablePapers.map((p) => (
              <option key={p.key} value={p.paper?.id}>{p.title}</option>
            ))}
          </select>
          <select className={SELECT_CLASS} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} aria-label="Filter by source">
            <option value="all">All source types</option>
            {SOURCE_TYPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            <option value="__legacy">Unclassified (legacy)</option>
          </select>
          <select className={SELECT_CLASS} value={reviewFilter} onChange={(e) => setReviewFilter(e.target.value)} aria-label="Filter by review status">
            <option value="all">All review statuses</option>
            <option value="verified">Verified by reviewer</option>
            <option value="pending_review">Pending human review</option>
            <option value="rejected">Rejected</option>
            <option value="legacy">Legacy / unclassified</option>
          </select>
          <select className={SELECT_CLASS} value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)} aria-label="Filter by difficulty">
            <option value="all">All difficulties</option>
            {DIFFICULTY_OPTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs">
            <span className="font-bold text-slate-700">{filtered.length.toLocaleString()} matches</span>
            <button
              type="button"
              className="font-bold text-plum hover:underline"
              onClick={() => {
                const next = new Set(selectedKeys);
                for (const r of filtered) next.add(r.key);
                setSelectedKeys(next);
              }}
            >
              Select all matches ({filtered.length.toLocaleString()})
            </button>
          </div>
        </div>

        {flatRows.length === 0 && (
          <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
            No paper questions are readable by this browser yet. If you are signed in as a school ADMIN, live RLS only exposes questions for session- or vacancy-linked exams; import questions via the Import Questions tab or save papers on this device to build a searchable bank.
          </p>
        )}

        <div className="space-y-2.5">
          {filtered.slice(0, visibleLimit).map((row) => {
            const q = row.question;
            const isSelected = selectedKeys.has(row.key);
            return (
              <div key={row.key} className={`rounded-xl border p-3.5 transition ${isSelected ? 'border-plum bg-lilac/30' : 'border-slate-200 bg-white hover:border-plum/30'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input type="checkbox" checked={isSelected} onChange={() => toggleKey(row.key)} className="mt-1 h-4 w-4 rounded border-slate-300" />
                    <span>
                      <span className="text-xs font-bold text-slate-500">{row.paperTitle} · #{row.position} · </span>
                      <Badge tone="slate">{categoryDisplayLabel(row.paperPurpose)}</Badge>
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {q.topic && <Badge tone="blue">{q.topic}</Badge>}
                    <Badge tone={questionSourceTone(q.sourceType)}>{sourceLabel(q.sourceType)}</Badge>
                    <Badge tone={verificationTone(q.verificationStatus, Boolean(q.sourceType))}>
                      {verificationLabel(q.verificationStatus, Boolean(q.sourceType))}
                    </Badge>
                  </div>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{q.text}</p>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, oi) => {
                    const isAns = oi === q.correctOption && oi < q.options.length && q.correctOption >= 0;
                    return (
                      <div key={oi} className={`flex items-center justify-between rounded-md px-2.5 py-1 text-xs ${isAns ? 'bg-emerald-50 font-semibold text-emerald-800' : 'text-slate-600'}`}>
                        <span>{String.fromCharCode(65 + oi)}. {opt}</span>
                        {isAns && <Check className="h-3 w-3 text-emerald-600" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {filtered.length > visibleLimit && (
          <div className="text-center">
            <Button type="button" variant="secondary" onClick={() => setVisibleLimit((n) => n + 80)}>
              Show more ({filtered.length - visibleLimit} more matches)
            </Button>
          </div>
        )}
      </Card>

      {/* Copy destination panel */}
      <Card className="space-y-4 border-plum/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
            <Copy className="h-5 w-5 text-plum" /> Copy selected questions to a paper
          </h3>
          <Badge tone="blue">{selectedKeys.size} selected</Badge>
        </div>

        {error && <Alert tone="error" title="Copy not completed">{error}</Alert>}

        {lastResult && (
          <Alert tone="success" title={`Copied ${lastResult.copiedCount} question(s) into “${lastResult.paper.title}”`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Total questions on that paper is now {lastResult.paper.questions.length}.
                {lastResult.skipped > 0 ? ` ${lastResult.skipped} duplicate(s) were skipped.` : ''}
                {lastResult.paper.status === 'Draft' ? ' Saved as Draft (hidden from students).' : ` Saved as ${lastResult.paper.status}.`}
              </span>
              <Button type="button" size="sm" variant="secondary" onClick={() => onOpenPaper(lastResult.paper.id)}>
                Open paper in editor
              </Button>
            </div>
          </Alert>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex gap-4 text-sm font-bold text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="copyTargetMode" checked={targetMode === 'existing'} onChange={() => setTargetMode('existing')} />
                Existing paper
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="copyTargetMode" checked={targetMode === 'new'} onChange={() => setTargetMode('new')} />
                New paper
              </label>
            </div>

            {targetMode === 'existing' ? (
              <div className="space-y-2">
                <select className={SELECT_CLASS} value={targetKey} onChange={(e) => { setTargetKey(e.target.value); setConfirmOverwrite(false); }} aria-label="Target paper for copy">
                  <option value="">— Select target paper —</option>
                  {editableTargets.map((p) => (
                    <option key={p.key} value={p.key}>{p.title} ({p.questionCount} Qs · {p.status})</option>
                  ))}
                </select>
                {targetItem?.paper && (
                  <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
                    <p>
                      Current: <strong>{targetItem.paper.questions.length}</strong> → After copy: <strong>{copyPreview.merged.length}</strong>
                      {copyPreview.skippedDuplicateCount > 0 && ` (${copyPreview.skippedDuplicateCount} duplicate(s) skipped)`}
                    </p>
                    <p>Target status: <Badge tone={statusTone(targetItem.paper.status)}>{targetItem.paper.status}</Badge> (downgraded to Draft automatically if governance checks fail)</p>
                  </div>
                )}
                {targetItem?.origin === 'device_copy' && (
                  <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
                    <input type="checkbox" checked={confirmOverwrite} onChange={(e) => setConfirmOverwrite(e.target.checked)} className="mt-0.5" />
                    Confirm overwrite: this target is a device copy because RLS hides its questions on SELECT.
                  </label>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="New paper title *" htmlFor="xp-title">
                    <Input id="xp-title" value={newPaper.title} onChange={(e) => setNewPaper((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Mixed Revision — Set A" />
                  </Field>
                </div>
                <Field label="Subject" htmlFor="xp-subject">
                  <Input id="xp-subject" value={newPaper.subject} onChange={(e) => setNewPaper((p) => ({ ...p, subject: e.target.value }))} placeholder="e.g. General" />
                </Field>
                <Field label="Category" htmlFor="xp-purpose">
                  <select id="xp-purpose" className={SELECT_CLASS} value={newPaper.purpose} onChange={(e) => setNewPaper((p) => ({ ...p, purpose: e.target.value }))}>
                    {BANK_PURPOSE_OPTIONS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                  </select>
                </Field>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input type="checkbox" checked={allowDuplicates} onChange={(e) => setAllowDuplicates(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
              Allow exact duplicates to be copied even if already present in target paper
            </label>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 lg:items-end lg:text-right">
            <div className="space-y-1">
              <p className="font-bold text-slate-800">What gets copied?</p>
              <p>Question text, all options, correct answer, topic/subtopic, difficulty, explanation, and full provenance (source, licence, reviewer, review date).</p>
              <p>Each copied item receives a fresh unique ID. Copying into a Draft or Published paper saves it to the server immediately.</p>
            </div>
            <Button type="button" loading={copying} disabled={selectedQuestions.length === 0 || (targetMode === 'existing' && !targetItem)} onClick={() => void handleCopy()}>
              <Layers className="h-4 w-4" /> Copy {copyPreview.copied.length} question(s) & save {targetMode === 'existing' && targetItem?.paper?.status === 'Published' ? 'target' : 'as Draft'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
