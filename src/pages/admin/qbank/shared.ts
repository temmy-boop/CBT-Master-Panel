import * as XLSX from 'xlsx';
import { EXAM_CATEGORIES, categoryLabel } from '@/lib/examCatalog';
import {
  SAMPLE_TEMPLATE_ROWS,
  SOURCE_TYPE_LABELS,
  TEMPLATE_HEADERS,
  downloadBlob,
  toCsv,
  type BankQuestion,
} from '@/lib/questionBank';
import type { PaperRecord } from '@/lib/questionBankStore';

export const PAPER_STATUS_OPTIONS = ['Draft', 'Published', 'Closed'] as const;
export type PaperStatus = (typeof PAPER_STATUS_OPTIONS)[number];

/** The 12 non-session practice/bank purpose codes permitted by exams_purpose_check. */
export const BANK_PURPOSE_OPTIONS: { code: string; label: string }[] = EXAM_CATEGORIES.map((c) => ({
  code: c.code,
  label: `${c.label} (${c.code})`,
}));

export const ALL_PURPOSE_LABELS: Record<string, string> = Object.fromEntries([
  ...Object.entries(Object.fromEntries(EXAM_CATEGORIES.map((c) => [c.code, c.label]))),
  ['ADMISSION', 'Admission CBT'],
  ['RECRUITMENT', 'Recruitment test'],
]);

export interface PaperFormState {
  id: string | null;
  title: string;
  subject: string;
  purpose: string;
  year: string;
  job_opening_id: string | null;
  class_level: string;
  duration: string;
  total_marks: string;
  pass_mark: string;
  status: string;
}

export function emptyPaperForm(overrides: Partial<PaperFormState> = {}): PaperFormState {
  return {
    id: null,
    title: '',
    subject: '',
    purpose: 'GENERIC',
    year: String(new Date().getFullYear()),
    job_opening_id: null,
    class_level: '',
    duration: '30',
    total_marks: '100',
    pass_mark: '50',
    status: 'Draft',
    ...overrides,
  };
}

export function paperToForm(paper: PaperRecord): PaperFormState {
  return {
    id: paper.id,
    title: paper.title,
    subject: paper.subject ?? '',
    purpose: paper.purpose || 'GENERIC',
    year: paper.year ? String(paper.year) : '',
    job_opening_id: paper.job_opening_id,
    class_level: paper.class_level ?? '',
    duration: String(paper.duration || 45),
    total_marks: String(paper.total_marks || 100),
    pass_mark: paper.pass_mark === null || paper.pass_mark === undefined ? '50' : String(paper.pass_mark),
    status: paper.status || 'Draft',
  };
}

export function validatePaperForm(form: PaperFormState, opts: { bankOnly?: boolean } = {}): string[] {
  const errors: string[] = [];
  if (form.title.trim().length < 3) errors.push('Paper title is required (minimum 3 characters).');

  const purpose = form.purpose || 'GENERIC';
  if (purpose === 'ADMISSION' || purpose === 'RECRUITMENT') {
    if (opts.bankOnly) errors.push('Choose one of the 12 practice/bank categories for new bank papers (ADMISSION and RECRUITMENT belong to their dedicated workflows).');
    if (purpose === 'RECRUITMENT' && !form.job_opening_id) {
      errors.push('Recruitment exams must keep their linked vacancy (job_opening_id).');
    }
  } else if (!BANK_PURPOSE_OPTIONS.some((p) => p.code === purpose)) {
    errors.push(`Purpose "${purpose}" is not allowed by the live exams_purpose_check constraint.`);
  }

  if (form.year.trim() !== '') {
    const y = Number(form.year.trim());
    if (!Number.isInteger(y) || y < 1980 || y > 2100) {
      errors.push('Year must be a whole number between 1980 and 2100, or left blank for a general paper.');
    }
  }

  const duration = Number(form.duration);
  if (!Number.isInteger(duration) || duration < 1 || duration > 600) {
    errors.push('Duration must be a whole number of minutes between 1 and 600.');
  }

  const totalMarks = Number(form.total_marks);
  if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > 100000) {
    errors.push('Total marks must be a positive number (up to 100,000).');
  }

  const passMark = Number(form.pass_mark);
  if (!Number.isFinite(passMark) || passMark < 0 || (Number.isFinite(totalMarks) && passMark > totalMarks)) {
    errors.push('Pass mark must be between 0 and the total marks.');
  }

  if (!PAPER_STATUS_OPTIONS.includes(form.status as PaperStatus)) {
    errors.push('Status must be Draft, Published or Closed.');
  }

  return errors;
}

/** Builds the exact jsonb payload expected by live `admin_save_exam(p jsonb)`. */
export function buildAdminSaveExamPayload(
  form: PaperFormState,
  questions: BankQuestion[],
  opts: { targetStatus?: string } = {},
): Record<string, unknown> {
  const purpose = form.purpose || 'GENERIC';
  // JSON round-trip strips undefined values and guarantees plain JSON objects for jsonb.
  const cleanQuestions = JSON.parse(JSON.stringify(questions)) as BankQuestion[];
  return {
    id: form.id || null,
    title: form.title.trim(),
    subject: form.subject.trim() || null,
    purpose,
    year: form.year.trim() === '' ? null : Number(form.year.trim()),
    job_opening_id: purpose === 'RECRUITMENT' ? form.job_opening_id : null,
    class_level: form.class_level.trim(),
    duration: Number(form.duration),
    total_marks: Number(form.total_marks),
    pass_mark: Number(form.pass_mark),
    status: opts.targetStatus ?? form.status,
    questions: cleanQuestions,
  };
}

export function statusTone(status: string): 'green' | 'amber' | 'slate' | 'blue' | 'red' {
  if (status === 'Published' || status === 'Open') return 'green';
  if (status === 'Draft') return 'amber';
  return 'slate';
}

export function verificationTone(v: string | undefined, classified: boolean): 'green' | 'amber' | 'red' | 'slate' {
  if (!classified) return 'slate';
  if (v === 'verified') return 'green';
  if (v === 'rejected') return 'red';
  return 'amber';
}

export function verificationLabel(v: string | undefined, classified: boolean): string {
  if (!classified) return 'Legacy / unclassified';
  if (v === 'verified') return 'Verified';
  if (v === 'rejected') return 'Rejected';
  return 'Pending review';
}

export function sourceLabel(sourceType: string | undefined): string {
  if (!sourceType) return 'Unclassified (legacy)';
  return SOURCE_TYPE_LABELS[sourceType] ?? sourceType;
}

export function questionSourceTone(sourceType: string | undefined): 'green' | 'amber' | 'blue' | 'red' | 'slate' {
  if (!sourceType) return 'slate';
  if (sourceType === 'ai_assisted_draft') return 'amber';
  if (sourceType === 'licensed_past_question' || sourceType === 'official_sample') return 'blue';
  return 'green';
}

/** Exportable flat rows for CSV (human-readable + re-importable with the mapper). */
export function questionsToCsvRows(questions: BankQuestion[]): Record<string, unknown>[] {
  return questions.map((q) => ({
    Question: q.text,
    'Option A': q.options[0] ?? '',
    'Option B': q.options[1] ?? '',
    'Option C': q.options[2] ?? '',
    'Option D': q.options[3] ?? '',
    'Option E': q.options[4] ?? '',
    'Option F': q.options[5] ?? '',
    Correct: Number.isInteger(q.correctOption) && q.correctOption >= 0 && q.correctOption < 6
      ? String.fromCharCode(65 + q.correctOption)
      : '',
    Topic: q.topic ?? '',
    Subtopic: q.subtopic ?? '',
    Difficulty: q.difficulty ?? '',
    Explanation: q.explanation ?? '',
    Paper: q.paper ?? '',
    Class: q.class ?? '',
    'Source Type': q.sourceType ?? '',
    'Source Name': q.sourceName ?? '',
    'Source Reference': q.sourceReference ?? '',
    'License Status': q.licenseStatus ?? '',
    'Image URL': q.imageUrl ?? '',
    Reviewer: q.reviewer ?? '',
    'Review Date': q.reviewDate ?? '',
  }));
}

export function downloadQuestionsCsv(questions: BankQuestion[], filename: string): void {
  const rows = questionsToCsvRows(questions);
  downloadBlob(toCsv(rows), filename, 'text/csv;charset=utf-8');
}

export function downloadQuestionsJson(questions: BankQuestion[], filename: string, paperTitle?: string): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    paperTitle: paperTitle ?? null,
    note: 'Admin export containing answer keys. correctOption is zero-based (0 = Option A). Store securely and never distribute to candidates.',
    count: questions.length,
    questions,
  };
  downloadBlob(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
}

export function downloadXlsxTemplate(): void {
  const ws = XLSX.utils.json_to_sheet(SAMPLE_TEMPLATE_ROWS, { header: [...TEMPLATE_HEADERS] });
  ws['!cols'] = [
    { wch: 48 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 },
    { wch: 9 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 40 },
    { wch: 22 }, { wch: 22 }, { wch: 28 }, { wch: 22 }, { wch: 28 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Questions');
  XLSX.writeFile(wb, 'question-bank-import-template.xlsx');
}

export function categoryDisplayLabel(purpose: string): string {
  return categoryLabel(purpose || 'GENERIC');
}

export function newManualQuestion(): BankQuestion {
  return {
    id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    text: '',
    options: ['', '', '', ''],
    correctOption: 0,
    difficulty: 'medium',
    sourceType: 'original_platform',
    licenseStatus: 'not_required_original',
    verificationStatus: 'pending_review',
    format: 'single_choice',
    revision: 1,
  };
}
