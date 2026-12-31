import { useEffect, useState } from 'react';
import { Check, Info, Plus, Trash2, X } from 'lucide-react';
import { Alert, Badge, Button, Field, Input } from '@/components/ui';
import {
  DIFFICULTY_OPTIONS,
  LICENSE_STATUS_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  validateBuiltQuestion,
  type BankQuestion,
  type DifficultyLevel,
  type LicenseStatus,
  type SourceType,
} from '@/lib/questionBank';
import { questionSourceTone, sourceLabel, verificationLabel, verificationTone } from './shared';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const TEXTAREA_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';
const SELECT_CLASS =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

export function QuestionEditorModal({
  open,
  title,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  initial: BankQuestion | null;
  onClose: () => void;
  onSave: (question: BankQuestion) => void;
}) {
  const [draft, setDraft] = useState<BankQuestion | null>(initial ? { ...initial, options: [...initial.options] } : null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setDraft(initial ? { ...initial, options: [...initial.options] } : null);
    setErrors([]);
  }, [initial, open]);

  if (!open || !draft || !initial) return null;

  const update = (patch: Partial<BankQuestion>) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

  function setOption(index: number, value: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.options];
      next[index] = value;
      return { ...prev, options: next };
    });
  }

  function addOption() {
    setDraft((prev) => {
      if (!prev || prev.options.length >= 6) return prev;
      return { ...prev, options: [...prev.options, ''] };
    });
  }

  function removeOption(index: number) {
    setDraft((prev) => {
      if (!prev || prev.options.length <= 2) return prev;
      const next = prev.options.filter((_, i) => i !== index);
      let correct = prev.correctOption;
      if (index < correct) correct -= 1;
      else if (index === correct) correct = Math.min(correct, next.length - 1);
      correct = Math.max(0, Math.min(correct, next.length - 1));
      return {
        ...prev,
        options: next,
        correctOption: correct,
        format: next.length === 2 ? 'true_false' : 'single_choice',
      };
    });
  }

  function handleSave() {
    if (!draft || !initial) return;
    const trimmedOptions = draft.options.map((o) => o.trim());
    while (trimmedOptions.length > 2 && trimmedOptions[trimmedOptions.length - 1] === '') {
      trimmedOptions.pop();
    }
    const correctOption = Math.max(0, Math.min(draft.correctOption, trimmedOptions.length - 1));

    const contentChanged =
      draft.text.trim() !== initial.text.trim() ||
      JSON.stringify(trimmedOptions) !== JSON.stringify(initial.options.map((o) => o.trim())) ||
      correctOption !== initial.correctOption;

    const cleaned: BankQuestion = {
      ...draft,
      text: draft.text.trim(),
      options: trimmedOptions,
      correctOption,
      format: trimmedOptions.length === 2 ? 'true_false' : 'single_choice',
      updatedAt: new Date().toISOString(),
      revision: (draft.revision ?? 1) + (contentChanged ? 1 : 0),
    };

    // Optional metadata cleanup: omit empty strings rather than persisting blanks.
    const optionalKeys: (keyof BankQuestion)[] = [
      'topic', 'subtopic', 'explanation', 'paper', 'class', 'imageUrl',
      'sourceName', 'sourceReference', 'licenseNotes', 'attribution',
    ];
    for (const k of optionalKeys) {
      const v = cleaned[k];
      if (typeof v === 'string' && v.trim() === '') delete cleaned[k];
      else if (typeof v === 'string') (cleaned as Record<string, unknown>)[k] = v.trim();
    }

    if (!draft.sourceType) {
      delete cleaned.sourceType;
      delete cleaned.licenseStatus;
    }

    // Editing content, options or answer key invalidates any previous human approval.
    if (contentChanged) {
      cleaned.verificationStatus = 'pending_review';
      delete cleaned.reviewer;
      delete cleaned.reviewDate;
    }

    const check = validateBuiltQuestion(cleaned);
    if (check.errors.length > 0) {
      setErrors(check.errors);
      return;
    }
    onSave(cleaned);
    onClose();
  }

  const contentDirty =
    draft.text.trim() !== initial.text.trim() ||
    JSON.stringify(draft.options.map((o) => o.trim())) !== JSON.stringify(initial.options.map((o) => o.trim())) ||
    draft.correctOption !== initial.correctOption;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-6 w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-lg font-black text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500">Admin-only editor — answer keys and explanations are never sent during a live CBT session.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close question editor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[76vh] space-y-5 overflow-y-auto px-6 py-5">
          {errors.length > 0 && (
            <Alert tone="error" title="Fix these items before saving">
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {errors.map((err) => <li key={err}>{err}</li>)}
              </ul>
            </Alert>
          )}

          {initial.verificationStatus === 'verified' && contentDirty && (
            <Alert tone="warning" title="Editing resets previous human approval">
              Because the wording, options or correct answer changed, this question returns to “Pending review” and must be approved again before a paper containing it can be published.
            </Alert>
          )}

          <Field label="Question text *" htmlFor="qe-text">
            <textarea
              id="qe-text"
              rows={3}
              value={draft.text}
              onChange={(e) => update({ text: e.target.value })}
              placeholder="Type the full question stem clearly…"
              className={TEXTAREA_CLASS}
            />
          </Field>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Options (select the radio for the correct answer) *
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={addOption} disabled={draft.options.length >= 6}>
                <Plus className="h-3.5 w-3.5" /> Add option {draft.options.length < 6 ? `(${LETTERS[draft.options.length]})` : ''}
              </Button>
            </div>
            {draft.options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50" title={`Mark option ${LETTERS[idx]} as correct`}>
                  <input
                    type="radio"
                    name="qbank-correct-option"
                    checked={draft.correctOption === idx}
                    onChange={() => update({ correctOption: idx })}
                    className="sr-only"
                  />
                  {draft.correctOption === idx ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-black text-white">
                      {LETTERS[idx]}
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-slate-500">{LETTERS[idx]}</span>
                  )}
                </label>
                <Input
                  value={opt}
                  onChange={(e) => setOption(idx, e.target.value)}
                  placeholder={`Option ${LETTERS[idx]}`}
                  aria-label={`Option ${LETTERS[idx]}`}
                />
                <button
                  type="button"
                  onClick={() => removeOption(idx)}
                  disabled={draft.options.length <= 2}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  aria-label={`Remove option ${LETTERS[idx]}`}
                  title={draft.options.length <= 2 ? 'At least two options are required' : `Remove option ${LETTERS[idx]}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <p className="flex items-center gap-1.5 text-xs text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Correct answer: Option {LETTERS[draft.correctOption] ?? 'A'}
              {draft.options[draft.correctOption] ? ` — ${draft.options[draft.correctOption]}` : ''}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Topic" htmlFor="qe-topic" hint="Used for topic analytics & practice">
              <Input id="qe-topic" value={draft.topic ?? ''} onChange={(e) => update({ topic: e.target.value })} placeholder="e.g. Simple Interest" />
            </Field>
            <Field label="Subtopic" htmlFor="qe-subtopic">
              <Input id="qe-subtopic" value={draft.subtopic ?? ''} onChange={(e) => update({ subtopic: e.target.value })} placeholder="e.g. Principal & Rate" />
            </Field>
            <Field label="Difficulty" htmlFor="qe-diff">
              <select
                id="qe-diff"
                className={SELECT_CLASS}
                value={draft.difficulty ?? 'medium'}
                onChange={(e) => update({ difficulty: e.target.value as DifficultyLevel })}
              >
                {DIFFICULTY_OPTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </Field>
            <Field label="Paper / section" htmlFor="qe-paper">
              <Input id="qe-paper" value={draft.paper ?? ''} onChange={(e) => update({ paper: e.target.value })} placeholder="e.g. Paper 1 / Section A" />
            </Field>
            <Field label="Class tag (optional)" htmlFor="qe-class">
              <Input id="qe-class" value={draft.class ?? ''} onChange={(e) => update({ class: e.target.value })} placeholder="e.g. SS 2 (optional)" />
            </Field>
            <Field label="Image URL (reference)" htmlFor="qe-img">
              <Input id="qe-img" value={draft.imageUrl ?? ''} onChange={(e) => update({ imageUrl: e.target.value })} placeholder="https://…" />
            </Field>
          </div>

          <Alert tone="info" title="About diagrams / image URLs on the current live engine">
            Live <code className="font-mono">start_exam</code> and <code className="font-mono">start_practice_test</code> return only <code className="font-mono">id</code>, <code className="font-mono">text</code> and <code className="font-mono">options</code>. An image URL is stored safely for future use and admin reference, but will not render inside the live CBT player unless the text also carries the necessary context. Prefer self-contained text questions until image delivery is enabled.
          </Alert>

          <Field label="Explanation (shown in review / learning, never during the exam)" htmlFor="qe-exp">
            <textarea
              id="qe-exp"
              rows={3}
              value={draft.explanation ?? ''}
              onChange={(e) => update({ explanation: e.target.value })}
              placeholder="Explain why the correct answer is right…"
              className={TEXTAREA_CLASS}
            />
          </Field>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase tracking-wide text-slate-600">Source, licensing & review provenance</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={questionSourceTone(draft.sourceType)}>{sourceLabel(draft.sourceType)}</Badge>
                <Badge tone={verificationTone(draft.verificationStatus, Boolean(draft.sourceType))}>
                  {verificationLabel(draft.verificationStatus, Boolean(draft.sourceType))}
                </Badge>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Source classification" htmlFor="qe-source">
                <select
                  id="qe-source"
                  className={SELECT_CLASS}
                  value={draft.sourceType ?? ''}
                  onChange={(e) => {
                    const val = e.target.value as SourceType | '';
                    if (!val) {
                      update({ sourceType: undefined, licenseStatus: undefined });
                      return;
                    }
                    const defaultLicense: LicenseStatus =
                      val === 'original_platform' || val === 'ai_assisted_draft'
                        ? 'not_required_original'
                        : draft.sourceType === val && draft.licenseStatus
                          ? draft.licenseStatus
                          : 'unverified';
                    update({ sourceType: val, licenseStatus: defaultLicense });
                  }}
                >
                  <option value="">— Leave unclassified (legacy) —</option>
                  {SOURCE_TYPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
              {draft.sourceType && (
                <Field label="Licence / permission status" htmlFor="qe-lic">
                  <select
                    id="qe-lic"
                    className={SELECT_CLASS}
                    value={draft.licenseStatus ?? 'unverified'}
                    onChange={(e) => update({ licenseStatus: e.target.value as LicenseStatus })}
                  >
                    {LICENSE_STATUS_OPTIONS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </select>
                </Field>
              )}
              {draft.sourceType && (
                <>
                  <Field label="Source name / licensor" htmlFor="qe-sname" hint={draft.sourceType === 'licensed_past_question' ? 'Required for licensed past questions' : 'Publisher, exam body or contributor name'}>
                    <Input id="qe-sname" value={draft.sourceName ?? ''} onChange={(e) => update({ sourceName: e.target.value })} placeholder="e.g. Licensed partner name or contributor" />
                  </Field>
                  <Field label="Source reference" htmlFor="qe-sref" hint="Agreement ref, official URL or internal reference">
                    <Input id="qe-sref" value={draft.sourceReference ?? ''} onChange={(e) => update({ sourceReference: e.target.value })} placeholder="e.g. Licence ref / document ID" />
                  </Field>
                </>
              )}
            </div>
            {draft.sourceType && SOURCE_TYPE_OPTIONS.find((s) => s.value === draft.sourceType) && (
              <p className="flex items-start gap-1.5 text-xs text-slate-500">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {SOURCE_TYPE_OPTIONS.find((s) => s.value === draft.sourceType)?.description}
              </p>
            )}
            {draft.reviewer && (
              <p className="text-xs text-slate-500">
                Last review: {draft.reviewer} {draft.reviewDate ? `on ${new Date(draft.reviewDate).toLocaleString()}` : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <span className="text-xs text-slate-500">Fields marked * are required to save</span>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="button" onClick={handleSave}>Save question</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
