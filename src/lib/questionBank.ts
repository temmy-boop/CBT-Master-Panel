/**
 * Question Bank & Import Engine domain logic (Phase 3, 4, 5).
 *
 * Pure, browser-independent helpers so validation, provenance governance and
 * duplicate detection can be unit-tested without touching Supabase.
 *
 * Storage model on the existing DB (no schema changes):
 * - Questions live inside `exams.questions` JSONB and are saved via `admin_save_exam`.
 * - `submit_exam` and `submit_practice_test` grade ONLY `id` + `correctOption`.
 * - `start_exam` and `start_practice_test` project ONLY `id`, `text`, `options`,
 *   so provenance/explanation metadata is never sent to candidates during a test.
 */

import { EXAM_CATEGORIES, categoryLabel } from './examCatalog';

export type SourceType =
  | 'original_platform'
  | 'licensed_past_question'
  | 'official_sample'
  | 'teacher_contributed'
  | 'ai_assisted_draft';

export type LicenseStatus =
  | 'not_required_original'
  | 'licensed'
  | 'public_domain'
  | 'permission_pending'
  | 'unverified';

export type VerificationStatus = 'pending_review' | 'verified' | 'rejected';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type BankQuestion = {
  id: string;
  text: string;
  options: string[];
  correctOption: number;
  class?: string;
  paper?: string;
  topic?: string;
  subtopic?: string;
  difficulty?: DifficultyLevel;
  explanation?: string;
  imageUrl?: string;
  format?: 'single_choice' | 'true_false';
  sourceType?: SourceType;
  sourceName?: string;
  sourceReference?: string;
  licenseStatus?: LicenseStatus;
  licenseNotes?: string;
  attribution?: string;
  verificationStatus?: VerificationStatus;
  reviewer?: string;
  reviewDate?: string;
  createdAt?: string;
  updatedAt?: string;
  revision?: number;
} & Record<string, unknown>;

export const SOURCE_TYPE_OPTIONS: { value: SourceType; label: string; description: string }[] = [
  { value: 'original_platform', label: 'Original platform question', description: 'Independently written for this platform; never label as past questions.' },
  { value: 'licensed_past_question', label: 'Licensed past question', description: 'Historical past question used under a verified licence or permission.' },
  { value: 'official_sample', label: 'Official sample question', description: 'Officially published sample from the exam body with permission/source noted.' },
  { value: 'teacher_contributed', label: 'Teacher-contributed', description: 'Contributed by a teacher or tutor with permission to publish.' },
  { value: 'ai_assisted_draft', label: 'AI-assisted draft', description: 'Draft content that must remain unpublished until human review approval.' },
];

export const SOURCE_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  SOURCE_TYPE_OPTIONS.map((item) => [item.value, item.label]),
);

export const LICENSE_STATUS_OPTIONS: { value: LicenseStatus; label: string }[] = [
  { value: 'not_required_original', label: 'Original / owned by platform (no external licence needed)' },
  { value: 'licensed', label: 'Licensed / permission granted' },
  { value: 'public_domain', label: 'Public domain' },
  { value: 'permission_pending', label: 'Permission pending' },
  { value: 'unverified', label: 'Licence unverified' },
];

export const LICENSE_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  LICENSE_STATUS_OPTIONS.map((item) => [item.value, item.label]),
);

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  pending_review: 'Awaiting human review',
  verified: 'Verified by reviewer',
  rejected: 'Rejected',
};

export const DIFFICULTY_OPTIONS: { value: DifficultyLevel; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

/** Practice categories accepted by the live exams.purpose CHECK constraint. */
export const QUESTION_BANK_PURPOSES: readonly string[] = EXAM_CATEGORIES.map((item) => item.code);

export const MIN_YEAR = 1980;
export const MAX_YEAR = 2100;
export const MAX_IMPORT_ROWS = 2000;
export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB browser-only guard

export function makeId(prefix = 'q'): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}_${uuid.replace(/-/g, '').slice(0, 16)}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function clean(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/* ------------------------------------------------------------------ *
 * CSV parsing / serialisation (RFC 4180 quotes, embedded newlines, BOM)
 * ------------------------------------------------------------------ */

export function detectDelimiter(text: string): string {
  const sample = text.replace(/^\uFEFF/, '').slice(0, 8000);
  const firstLineEnd = sample.search(/\r?\n/);
  const firstLine = firstLineEnd >= 0 ? sample.slice(0, firstLineEnd) : sample;
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = 0;
  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i += 1) {
      const ch = firstLine[i];
      if (ch === '"') {
        if (inQuotes && firstLine[i + 1] === '"') i += 1;
        else inQuotes = !inQuotes;
      } else if (ch === delim && !inQuotes) {
        count += 1;
      }
    }
    if (count > bestCount) {
      best = delim;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsvRows(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface TabularData {
  headers: string[];
  rows: Record<string, unknown>[];
}

export function csvToObjects(text: string): TabularData {
  const matrix = parseCsvRows(text);
  const first = matrix[0];
  if (!first) return { headers: [], rows: [] };
  const rawHeaders = first.map((h) => h.trim().replace(/^\uFEFF/, ''));
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h, index) => {
    const base = h || `Column ${index + 1}`;
    const count = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: Record<string, unknown>[] = [];
  for (const r of matrix.slice(1)) {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, i) => {
      obj[header] = (r[i] ?? '').trim();
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? Array.from(rows.reduce<Set<string>>((set, r) => {
    Object.keys(r).forEach((k) => set.add(k));
    return set;
  }, new Set<string>()));
  const lines = [
    cols.map(escapeCsvCell).join(','),
    ...rows.map((r) => cols.map((c) => escapeCsvCell(r[c])).join(',')),
  ];
  // BOM so Microsoft Excel on Windows opens UTF-8 characters correctly.
  return `\uFEFF${lines.join('\r\n')}`;
}

/* ------------------------------------------------------------------ *
 * Column mapping
 * ------------------------------------------------------------------ */

export type TargetField =
  | 'text'
  | 'optionA'
  | 'optionB'
  | 'optionC'
  | 'optionD'
  | 'optionE'
  | 'optionF'
  | 'correct'
  | 'topic'
  | 'subtopic'
  | 'difficulty'
  | 'explanation'
  | 'paper'
  | 'className'
  | 'imageUrl'
  | 'sourceType'
  | 'sourceName'
  | 'sourceReference'
  | 'licenseStatus';

export const TARGET_FIELDS: { key: TargetField; label: string; required?: boolean }[] = [
  { key: 'text', label: 'Question text', required: true },
  { key: 'optionA', label: 'Option A' },
  { key: 'optionB', label: 'Option B' },
  { key: 'optionC', label: 'Option C' },
  { key: 'optionD', label: 'Option D' },
  { key: 'optionE', label: 'Option E (optional)' },
  { key: 'optionF', label: 'Option F (optional)' },
  { key: 'correct', label: 'Correct answer', required: true },
  { key: 'topic', label: 'Topic' },
  { key: 'subtopic', label: 'Subtopic' },
  { key: 'difficulty', label: 'Difficulty' },
  { key: 'explanation', label: 'Explanation' },
  { key: 'paper', label: 'Paper / section' },
  { key: 'className', label: 'Class level (question tag)' },
  { key: 'imageUrl', label: 'Image URL (admin reference)' },
  { key: 'sourceType', label: 'Source classification' },
  { key: 'sourceName', label: 'Source name' },
  { key: 'sourceReference', label: 'Source reference' },
  { key: 'licenseStatus', label: 'Licence status' },
];

export type ColumnMapping = Record<TargetField, string | null>;

export function emptyMapping(): ColumnMapping {
  return Object.fromEntries(TARGET_FIELDS.map((f) => [f.key, null])) as ColumnMapping;
}

function headerKey(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<TargetField, string[]> = {
  text: ['question', 'questiontext', 'text', 'prompt', 'stem', 'questioncontent', 'content'],
  optionA: ['optiona', 'option1', 'choicea', 'choice1', 'opta', 'a', 'option_1'],
  optionB: ['optionb', 'option2', 'choiceb', 'choice2', 'optb', 'b', 'option_2'],
  optionC: ['optionc', 'option3', 'choicec', 'choice3', 'optc', 'c', 'option_3'],
  optionD: ['optiond', 'option4', 'choiced', 'choice4', 'optd', 'd', 'option_4'],
  optionE: ['optione', 'option5', 'choicee', 'choice5', 'opte', 'e', 'option_5'],
  optionF: ['optionf', 'option6', 'choicef', 'choice6', 'optf', 'f', 'option_6'],
  correct: ['correct', 'correctanswer', 'answer', 'answerkey', 'correctoption', 'correctletter', 'key', 'ans'],
  topic: ['topic', 'topicname'],
  subtopic: ['subtopic', 'subtopicname'],
  difficulty: ['difficulty', 'difficultylevel', 'level'],
  explanation: ['explanation', 'rationale', 'solution', 'reason', 'note', 'notes'],
  paper: ['paper', 'section', 'paperlabel'],
  className: ['class', 'classlevel', 'classname', 'grade'],
  imageUrl: ['imageurl', 'image', 'imagepath', 'diagramurl', 'diagram', 'attachmenturl'],
  sourceType: ['sourcetype', 'sourceclassification', 'sourcecategory', 'provenance'],
  sourceName: ['sourcename', 'source', 'publisher'],
  sourceReference: ['sourcereference', 'sourceref', 'reference', 'ref', 'citation'],
  licenseStatus: ['licensestatus', 'licencestatus', 'license', 'licence', 'copyrightstatus', 'copyright'],
};

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const mapping = emptyMapping();
  const normalized = headers.map((h) => ({ raw: h, key: headerKey(h) }));
  const used = new Set<string>();

  for (const field of TARGET_FIELDS) {
    const aliases = HEADER_ALIASES[field.key];
    const exact = normalized.find((h) => aliases.includes(h.key) && !used.has(h.raw));
    if (exact) {
      mapping[field.key] = exact.raw;
      used.add(exact.raw);
      continue;
    }
    // Prefix fallback like "option a text" or "question text"
    const prefix = normalized.find(
      (h) =>
        !used.has(h.raw) &&
        aliases.some((a) => a.length >= 4 && h.key.startsWith(a) && h.key.length <= a.length + 8),
    );
    if (prefix) {
      mapping[field.key] = prefix.raw;
      used.add(prefix.raw);
    }
  }

  return mapping;
}

/* ------------------------------------------------------------------ *
 * Correct answer & enum parsing
 * ------------------------------------------------------------------ */

export function parseCorrectOption(
  raw: unknown,
  options: string[],
  opts: { zeroBasedNumeric?: boolean } = {},
): { index: number | null; error?: string } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { index: null, error: 'Correct answer is missing.' };
  }

  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) return { index: null, error: `Correct answer "${raw}" must be a whole letter or number.` };
    if (opts.zeroBasedNumeric) {
      if (raw >= 0 && raw < options.length) return { index: raw };
      return { index: null, error: `Correct index ${raw} is out of range for ${options.length} options.` };
    }
    if (raw === 0) return { index: 0 };
    if (raw >= 1 && raw <= options.length) return { index: raw - 1 };
    return { index: null, error: `Correct answer "${raw}" is out of range for ${options.length} options.` };
  }

  const s = String(raw).trim();
  if (!s) return { index: null, error: 'Correct answer is missing.' };

  const letterCandidate = s.replace(/^option\s+/i, '').replace(/\.$/, '').trim().toUpperCase();
  if (/^[A-H]$/.test(letterCandidate)) {
    const idx = letterCandidate.charCodeAt(0) - 65;
    if (idx >= options.length) {
      return { index: null, error: `Correct answer "${letterCandidate}" has no matching option (only ${options.length} options found).` };
    }
    return { index: idx };
  }

  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n === 0) return { index: 0 };
    if (n >= 1 && n <= options.length) return { index: n - 1 };
    return { index: null, error: `Correct answer number "${s}" is out of range for ${options.length} options.` };
  }

  const matches = options
    .map((opt, idx) => ({ opt: opt.trim().toLowerCase(), idx }))
    .filter((o) => o.opt.length > 0 && o.opt === s.toLowerCase());
  const onlyMatch = matches[0];
  if (matches.length === 1 && onlyMatch) return { index: onlyMatch.idx };
  if (matches.length > 1) return { index: null, error: `Correct answer text "${s}" matches more than one option.` };

  return { index: null, error: `Correct answer "${s}" is not a valid option letter (A–${String.fromCharCode(64 + options.length)}) or exact option text.` };
}

export function parseSourceType(raw: unknown, fallback: SourceType = 'original_platform'): SourceType {
  const s = clean(raw).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  if (['original platform', 'original platform question', 'original platform created', 'original', 'platform', 'original practice', 'platform created'].includes(s)) return 'original_platform';
  if (['licensed past question', 'licensed past questions', 'past question', 'past questions', 'licensed past'].includes(s)) return 'licensed_past_question';
  if (['official sample', 'official sample question', 'official sample questions', 'sample'].includes(s)) return 'official_sample';
  if (['teacher contributed', 'teacher', 'contributed', 'teacher tutor contributed'].includes(s)) return 'teacher_contributed';
  if (['ai assisted draft', 'ai draft', 'ai assisted', 'ai generated', 'ai'].includes(s)) return 'ai_assisted_draft';
  if ((SOURCE_TYPE_OPTIONS as { value: string }[]).some((o) => o.value === clean(raw))) return clean(raw) as SourceType;
  return fallback;
}

export function parseLicenseStatus(raw: unknown, sourceType: SourceType): LicenseStatus {
  const s = clean(raw).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) {
    return sourceType === 'original_platform' || sourceType === 'ai_assisted_draft'
      ? 'not_required_original'
      : 'unverified';
  }
  if (['licensed', 'licensed permission granted', 'licence', 'permission granted', 'permitted'].includes(s)) return 'licensed';
  if (['public domain', 'publicdomain'].includes(s)) return 'public_domain';
  if (['not required original', 'original owned by platform (no external licence needed)', 'original', 'owned', 'not required', 'platform owned'].includes(s)) return 'not_required_original';
  if (['permission pending', 'pending', 'awaiting permission'].includes(s)) return 'permission_pending';
  if (['licence unverified', 'license unverified', 'unverified', 'unknown'].includes(s)) return 'unverified';
  return sourceType === 'original_platform' ? 'not_required_original' : 'unverified';
}

export function parseDifficulty(raw: unknown): { value: DifficultyLevel; warning?: string } {
  const s = clean(raw).toLowerCase();
  if (!s) return { value: 'medium' };
  if (['easy', 'basic', '1'].includes(s)) return { value: 'easy' };
  if (['medium', 'average', 'moderate', '2'].includes(s)) return { value: 'medium' };
  if (['hard', 'difficult', '3'].includes(s)) return { value: 'hard' };
  return { value: 'medium', warning: `Unrecognized difficulty "${clean(raw)}" — set to medium.` };
}

/* ------------------------------------------------------------------ *
 * Fingerprinting & duplicate detection
 * ------------------------------------------------------------------ */

export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function questionFingerprint(text: string, options: string[]): string {
  const normText = normalizeQuestionText(text);
  const normOptions = options.map((o) => normalizeQuestionText(o)).join('|');
  return `${normText}::${normOptions}`;
}

/* ------------------------------------------------------------------ *
 * Raw row -> BankQuestion mapping & validation
 * ------------------------------------------------------------------ */

export interface RawRowResult {
  question: BankQuestion;
  errors: string[];
  warnings: string[];
}

function cellAt(row: Record<string, unknown>, header: string | null | undefined): unknown {
  if (!header) return undefined;
  return row[header];
}

export function normalizeBankQuestion(raw: unknown): BankQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const text = clean(r.text);
  const options = Array.isArray(r.options) ? r.options.map((o) => clean(o)) : [];
  const correctNum = typeof r.correctOption === 'number' ? r.correctOption : Number(r.correctOption);
  if (!text || options.length < 2 || !Number.isInteger(correctNum) || correctNum < 0 || correctNum >= options.length) {
    return null;
  }
  const base: BankQuestion = {
    ...(r as BankQuestion),
    id: clean(r.id) || makeId('legacy'),
    text,
    options,
    correctOption: correctNum,
  };
  if (base.topic !== undefined) base.topic = clean(base.topic) || undefined;
  if (base.difficulty !== undefined) {
    const d = clean(base.difficulty).toLowerCase();
    base.difficulty = d === 'easy' || d === 'hard' ? d : 'medium';
  }
  if (base.revision !== undefined) base.revision = Number(base.revision) || 1;
  return base;
}

export function rowToQuestion(
  row: Record<string, unknown>,
  mapping: ColumnMapping,
  defaultSourceType: SourceType = 'original_platform',
): RawRowResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const text = clean(cellAt(row, mapping.text));
  const nativeOptions = !mapping.optionA && Array.isArray(row.options) ? row.options.map((o) => clean(o)) : null;
  const rawOptions = nativeOptions ?? [
    clean(cellAt(row, mapping.optionA)),
    clean(cellAt(row, mapping.optionB)),
    clean(cellAt(row, mapping.optionC)),
    clean(cellAt(row, mapping.optionD)),
    clean(cellAt(row, mapping.optionE)),
    clean(cellAt(row, mapping.optionF)),
  ];

  // Drop trailing empty option slots only; interior gaps remain validation errors.
  const options = [...rawOptions];
  while (options.length > 0 && options[options.length - 1] === '') options.pop();

  const correctHeader = mapping.correct ?? '';
  const zeroBasedNumeric =
    correctHeader === 'correctOption' ||
    (!mapping.correct && typeof row.correctOption === 'number');
  const correctRaw = mapping.correct ? cellAt(row, mapping.correct) : row.correctOption;
  const parsedCorrect = parseCorrectOption(correctRaw, options, { zeroBasedNumeric });
  if (parsedCorrect.error) errors.push(parsedCorrect.error);

  const sourceType = mapping.sourceType
    ? parseSourceType(cellAt(row, mapping.sourceType), defaultSourceType)
    : defaultSourceType;
  const defaultLicense: LicenseStatus =
    sourceType === 'original_platform' || sourceType === 'ai_assisted_draft'
      ? 'not_required_original'
      : 'unverified';
  const licenseStatus = mapping.licenseStatus
    ? parseLicenseStatus(cellAt(row, mapping.licenseStatus), sourceType)
    : defaultLicense;
  const diff = parseDifficulty(cellAt(row, mapping.difficulty));

  const claimedVerification = row['verificationStatus'] ?? row['Verification Status'] ?? row['verification_status'];
  const fileClaimedVerified = /^(verified|approved)$/i.test(clean(claimedVerification));

  const explanation = clean(cellAt(row, mapping.explanation));
  const topic = clean(cellAt(row, mapping.topic));
  const subtopic = clean(cellAt(row, mapping.subtopic));
  const sourceName = clean(cellAt(row, mapping.sourceName));
  const sourceReference = clean(cellAt(row, mapping.sourceReference));
  const paper = clean(cellAt(row, mapping.paper));
  const classTag = clean(cellAt(row, mapping.className));
  const imageUrl = clean(cellAt(row, mapping.imageUrl));

  const now = new Date().toISOString();
  const nativeId = clean(row.id);

  const question: BankQuestion = {
    id: nativeId || makeId('q'),
    text,
    options,
    correctOption: parsedCorrect.index ?? 0,
    format: options.length === 2 ? 'true_false' : 'single_choice',
    ...(topic ? { topic } : {}),
    ...(subtopic ? { subtopic } : {}),
    difficulty: diff.value,
    ...(explanation ? { explanation } : {}),
    ...(paper ? { paper } : {}),
    ...(classTag ? { class: classTag } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    sourceType,
    ...(sourceName ? { sourceName } : {}),
    ...(sourceReference ? { sourceReference } : {}),
    licenseStatus,
    verificationStatus: 'pending_review',
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };

  const structural = validateBuiltQuestion(question);
  errors.push(...structural.errors);
  if (diff.warning) warnings.push(diff.warning);
  warnings.push(...structural.warnings.filter((w) => !w.startsWith('Unrecognized difficulty')));
  if (fileClaimedVerified) {
    warnings.push('File claimed "verified" — all imports start as pending human review inside this portal.');
  }

  return { question, errors: Array.from(new Set(errors)), warnings: Array.from(new Set(warnings)) };
}

/** Shared structural & governance checks for imported, corrected or manually edited questions. */
export function validateBuiltQuestion(question: BankQuestion): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const text = question.text.trim();
  const options = question.options.map((o) => o.trim());
  const lastNonEmpty = options.reduce((last, o, i) => (o !== '' ? i : last), -1);
  const effective = options.slice(0, lastNonEmpty + 1);

  if (text.length < 3) errors.push('Question text is missing or too short (minimum 3 characters).');
  if (text.length > 3000) errors.push('Question text exceeds 3,000 characters.');
  if (effective.length < 2) errors.push('At least 2 non-empty options are required (single-choice or True/False).');
  if (effective.length > 6) errors.push('A maximum of 6 options (A–F) is supported by the current CBT engine.');

  const firstEmpty = effective.findIndex((o) => o === '');
  if (firstEmpty >= 0) errors.push(`Option ${String.fromCharCode(65 + firstEmpty)} is empty while later options are filled.`);
  if (effective.length >= 2 && effective.length < 4) warnings.push(`${effective.length}-option question (True/False format).`);

  const seenOpt = new Set<string>();
  let dupOpt = false;
  for (const opt of effective.filter(Boolean)) {
    const key = normalizeQuestionText(opt);
    if (key && seenOpt.has(key)) dupOpt = true;
    seenOpt.add(key);
  }
  if (dupOpt) warnings.push('Two or more options have identical text.');

  if (!Number.isInteger(question.correctOption) || question.correctOption < 0 || question.correctOption >= effective.length) {
    errors.push('Correct answer must point to one of the filled options.');
  }

  if (!question.topic?.trim()) warnings.push('Topic is not set — add a topic for topic-based analytics.');
  if (!question.explanation?.trim()) warnings.push('No explanation provided for learning review.');
  if (question.sourceType === 'ai_assisted_draft') {
    warnings.push('AI-assisted draft: must remain unpublished until approved by a human reviewer.');
  }
  if (question.sourceType === 'licensed_past_question' && !question.sourceName?.trim()) {
    warnings.push('Licensed past question is missing Source name / licensor details.');
  }
  if (question.sourceType === 'original_platform' && /past question/i.test(text)) {
    warnings.push('Question text mentions "past question" but source is Original platform question.');
  }
  if (question.imageUrl?.trim()) {
    try {
      const u = new URL(question.imageUrl.trim());
      if (u.protocol !== 'https:' && u.protocol !== 'http:') errors.push('Image URL must use http:// or https://.');
      else if (u.protocol === 'http:') warnings.push('Image URL uses insecure http://; prefer https://.');
    } catch {
      errors.push('Image URL is not a valid URL.');
    }
  }

  return { errors: Array.from(new Set(errors)), warnings: Array.from(new Set(warnings)) };
}

/* ------------------------------------------------------------------ *
 * Duplicate detection & batch analysis
 * ------------------------------------------------------------------ */

export type RowStatus = 'valid' | 'warning' | 'duplicate' | 'error';

export interface AnalyzedRow {
  rowNumber: number; // 1-based data row number in the source file
  raw: Record<string, unknown>;
  question: BankQuestion;
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  duplicateSource?: string;
  included: boolean;
  status: RowStatus;
}

export interface AnalyzeOptions {
  existingQuestions?: { question: BankQuestion; examTitle: string }[];
  defaultSourceType?: SourceType;
  includeDuplicates?: boolean;
  /** In-memory UI patches keyed by 1-based data row number (never read from uploaded cells). */
  questionPatches?: Record<number, Partial<BankQuestion>>;
  /** In-memory human review stamps keyed by 1-based data row number (never read from uploaded cells). */
  reviewStamps?: Record<number, { reviewer: string; reviewDate: string }>;
}

export function analyzeImportRows(
  rows: Record<string, unknown>[],
  mapping: ColumnMapping,
  opts: AnalyzeOptions = {},
): AnalyzedRow[] {
  const existingMap = new Map<string, string>();
  for (const item of opts.existingQuestions ?? []) {
    existingMap.set(questionFingerprint(item.question.text, item.question.options), item.examTitle);
  }
  const batchFirstRow = new Map<string, number>();
  const stemFirstRow = new Map<string, number>();
  const includeDuplicates = Boolean(opts.includeDuplicates);

  return rows.map((raw, i) => {
    const rowNumber = i + 1;
    const initial = rowToQuestion(raw, mapping, opts.defaultSourceType);
    let question = initial.question;
    const errors = [...initial.errors];
    let warnings = [...initial.warnings];

    const patch = opts.questionPatches?.[rowNumber];
    if (patch) {
      question = { ...question, ...patch };
      const builtCheck = validateBuiltQuestion(question);
      const touchesStructure =
        patch.correctOption !== undefined || patch.text !== undefined || patch.options !== undefined;
      if (touchesStructure) {
        // Trusted in-memory editor supplied full structural fields: re-validate from scratch.
        errors.splice(0, errors.length, ...builtCheck.errors);
      }
      warnings = builtCheck.warnings;
    }

    const stamp = opts.reviewStamps?.[rowNumber];
    if (stamp && stamp.reviewer.trim()) {
      question = {
        ...question,
        verificationStatus: 'verified',
        reviewer: stamp.reviewer.trim(),
        reviewDate: stamp.reviewDate,
        updatedAt: stamp.reviewDate,
      };
    }

    const fp = questionFingerprint(question.text, question.options);
    const stem = normalizeQuestionText(question.text);
    let isDuplicate = false;
    let duplicateSource: string | undefined;

    if (question.text.trim().length >= 3 && optionsComplete(question.options)) {
      const priorRow = batchFirstRow.get(fp);
      if (priorRow !== undefined) {
        isDuplicate = true;
        duplicateSource = `Row ${priorRow} in this file`;
      } else {
        const existingTitle = existingMap.get(fp);
        if (existingTitle) {
          isDuplicate = true;
          duplicateSource = existingTitle === '__same_exam__' ? 'Existing question in target paper' : `Already in "${existingTitle}"`;
        } else {
          batchFirstRow.set(fp, i + 1);
          const priorStemRow = stemFirstRow.get(stem);
          if (priorStemRow !== undefined) {
            warnings.push(`Same question wording as row ${priorStemRow}, but options differ — check whether this is intentional.`);
          } else {
            stemFirstRow.set(stem, i + 1);
          }
        }
      }
    }

    const status: RowStatus =
      errors.length > 0 ? 'error' : isDuplicate ? 'duplicate' : warnings.length > 0 ? 'warning' : 'valid';
    const included = status !== 'error' && (status !== 'duplicate' || includeDuplicates);

    return {
      rowNumber,
      raw,
      question,
      errors,
      warnings,
      isDuplicate,
      duplicateSource,
      included,
      status,
    };
  });
}

function optionsComplete(options: string[]): boolean {
  return options.length >= 2 && options.every((o) => o.trim() !== '');
}

export function includedQuestions(analyzed: AnalyzedRow[]): BankQuestion[] {
  const seenIds = new Set<string>();
  const out: BankQuestion[] = [];
  for (const row of analyzed) {
    if (!row.included || row.errors.length > 0) continue;
    // Guarantee unique IDs within the paper even if a JSON file repeated an id.
    let id = row.question.id;
    while (seenIds.has(id)) id = makeId('q');
    seenIds.add(id);
    out.push({ ...row.question, id });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Phase 4 governance: licensing & human-review gates
 * ------------------------------------------------------------------ */

export function isLicenseCleared(q: BankQuestion): boolean {
  if (!q.sourceType) return true; // legacy question, no external claim introduced here
  if (q.licenseStatus === 'licensed' || q.licenseStatus === 'public_domain') return true;
  if (q.licenseStatus === 'not_required_original') {
    return (
      q.sourceType === 'original_platform' ||
      q.sourceType === 'teacher_contributed' ||
      q.sourceType === 'ai_assisted_draft'
    );
  }
  return false;
}

export interface PublishReadiness {
  ok: boolean;
  totalImportedOrClassified: number;
  legacyCount: number;
  unverifiedCount: number;
  aiUnverifiedCount: number;
  licenseBlockedCount: number;
  rejectedCount: number;
  messages: string[];
}

export function checkPublishReadiness(questions: BankQuestion[]): PublishReadiness {
  let legacyCount = 0;
  let totalImportedOrClassified = 0;
  let unverifiedCount = 0;
  let aiUnverifiedCount = 0;
  let licenseBlockedCount = 0;
  let rejectedCount = 0;

  for (const q of questions) {
    if (!q.sourceType) {
      legacyCount += 1;
      continue;
    }
    totalImportedOrClassified += 1;
    if (q.verificationStatus !== 'verified' || !q.reviewer?.trim()) {
      unverifiedCount += 1;
      if (q.sourceType === 'ai_assisted_draft') aiUnverifiedCount += 1;
    }
    if (q.verificationStatus === 'rejected') rejectedCount += 1;
    if (!isLicenseCleared(q)) licenseBlockedCount += 1;
  }

  const messages: string[] = [];
  if (unverifiedCount > 0) messages.push(`${unverifiedCount} classified question(s) still need human review approval before publishing.`);
  if (aiUnverifiedCount > 0) messages.push(`${aiUnverifiedCount} AI-assisted draft(s) cannot be published until reviewed by an authorized human.`);
  if (rejectedCount > 0) messages.push(`${rejectedCount} rejected question(s) are included — remove or replace them before publishing.`);
  if (licenseBlockedCount > 0) messages.push(`${licenseBlockedCount} question(s) have unverified or pending licence permission.`);
  if (legacyCount > 0) messages.push(`${legacyCount} pre-existing question(s) have no provenance metadata (advisory only, not blocked).`);

  return {
    ok: unverifiedCount === 0 && rejectedCount === 0 && licenseBlockedCount === 0,
    totalImportedOrClassified,
    legacyCount,
    unverifiedCount,
    aiUnverifiedCount,
    licenseBlockedCount,
    rejectedCount,
    messages,
  };
}

export interface GovernanceSummary {
  total: number;
  bySource: Record<string, number>;
  byVerification: Record<string, number>;
  byDifficulty: Record<string, number>;
  pendingApproval: number;
  verified: number;
  aiDrafts: number;
  missingTopic: number;
  topTopics: { topic: string; count: number }[];
}

export function computeGovernanceSummary(questions: BankQuestion[]): GovernanceSummary {
  const bySource: Record<string, number> = {};
  const byVerification: Record<string, number> = {};
  const byDifficulty: Record<string, number> = {};
  const topicCounts = new Map<string, number>();
  let pendingApproval = 0;
  let verified = 0;
  let aiDrafts = 0;
  let missingTopic = 0;

  for (const q of questions) {
    const s = q.sourceType ? SOURCE_TYPE_LABELS[q.sourceType] ?? q.sourceType : 'Legacy / unclassified';
    bySource[s] = (bySource[s] ?? 0) + 1;
    const v = q.sourceType ? q.verificationStatus ?? 'pending_review' : 'legacy';
    byVerification[v] = (byVerification[v] ?? 0) + 1;
    const d = q.difficulty ?? 'medium';
    byDifficulty[d] = (byDifficulty[d] ?? 0) + 1;
    if (q.verificationStatus === 'verified' && q.reviewer) verified += 1;
    else if (q.sourceType) pendingApproval += 1;
    if (q.sourceType === 'ai_assisted_draft') aiDrafts += 1;
    if (q.topic?.trim()) topicCounts.set(q.topic.trim(), (topicCounts.get(q.topic.trim()) ?? 0) + 1);
    else missingTopic += 1;
  }

  const topTopics = Array.from(topicCounts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
    .slice(0, 10);

  return {
    total: questions.length,
    bySource,
    byVerification,
    byDifficulty,
    pendingApproval,
    verified,
    aiDrafts,
    missingTopic,
    topTopics,
  };
}

export function approveQuestions(questions: BankQuestion[], ids: Set<string>, reviewer: string): BankQuestion[] {
  const now = new Date().toISOString();
  const cleanReviewer = reviewer.trim();
  if (!cleanReviewer) throw new Error('Enter the reviewer name before approving questions.');
  return questions.map((q) => {
    if (!ids.has(q.id)) return q;
    return {
      ...q,
      ...(q.licenseStatus ? {} : { licenseStatus: q.sourceType === 'original_platform' || !q.sourceType ? 'not_required_original' : 'unverified' }),
      verificationStatus: 'verified',
      reviewer: cleanReviewer,
      reviewDate: now,
      updatedAt: now,
      revision: (q.revision ?? 1) + 1,
    };
  });
}

/* ------------------------------------------------------------------ *
 * Downloadable templates & failed-row exports (never fake past questions)
 * ------------------------------------------------------------------ */

export const TEMPLATE_HEADERS = [
  'Question',
  'Option A',
  'Option B',
  'Option C',
  'Option D',
  'Correct',
  'Topic',
  'Subtopic',
  'Difficulty',
  'Explanation',
  'Source Type',
  'Source Name',
  'Source Reference',
  'License Status',
  'Image URL',
];

export const SAMPLE_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    Question: '[Template sample] A shop sells 3 pens at ₦50 each. How much will 2 pens cost?',
    'Option A': '₦50',
    'Option B': '₦100',
    'Option C': '₦150',
    'Option D': '₦200',
    Correct: 'B',
    Topic: 'Simple Proportion',
    Subtopic: 'Unit Rate',
    Difficulty: 'easy',
    Explanation: 'Each pen costs ₦50, so 2 pens cost 2 × ₦50 = ₦100. Replace this template sample with your own reviewed question before publishing.',
    'Source Type': 'original_platform',
    'Source Name': '',
    'Source Reference': 'Original template sample — replace before publishing',
    'License Status': 'not_required_original',
    'Image URL': '',
  },
  {
    Question: '[Template sample] Choose the word nearest in meaning to "rapid".',
    'Option A': 'Slow',
    'Option B': 'Quick',
    'Option C': 'Late',
    'Option D': 'Heavy',
    Correct: 'B',
    Topic: 'English Lexis',
    Subtopic: 'Synonyms',
    Difficulty: 'easy',
    Explanation: '"Quick" is nearest in meaning to "rapid". Replace this template sample with your own reviewed question before publishing.',
    'Source Type': 'original_platform',
    'Source Name': '',
    'Source Reference': 'Original template sample — replace before publishing',
    'License Status': 'not_required_original',
    'Image URL': '',
  },
];

export function templateCsv(): string {
  return toCsv(SAMPLE_TEMPLATE_ROWS, TEMPLATE_HEADERS);
}

export function templateJson(): string {
  return JSON.stringify(
    {
      note: 'Original sample template only. Replace rows with your own verified or properly licensed questions. correctOption is the zero-based index (0 = Option A). sourceType: original_platform | licensed_past_question | official_sample | teacher_contributed | ai_assisted_draft.',
      questions: SAMPLE_TEMPLATE_ROWS.map((r) => ({
        text: r.Question ?? '',
        options: [r['Option A'] ?? '', r['Option B'] ?? '', r['Option C'] ?? '', r['Option D'] ?? ''],
        correctOption: 1,
        topic: r.Topic,
        subtopic: r.Subtopic,
        difficulty: r.Difficulty,
        explanation: r.Explanation,
        sourceType: 'original_platform',
        licenseStatus: 'not_required_original',
      })),
    },
    null,
    2,
  );
}

export function failedRowsCsv(analyzed: AnalyzedRow[], mapping: ColumnMapping): string {
  const mappedCols = TARGET_FIELDS.map((f) => mapping[f.key]).filter((c): c is string => Boolean(c));
  const extraCols = new Set<string>();
  for (const r of analyzed) {
    for (const k of Object.keys(r.raw)) extraCols.add(k);
  }
  const allRawCols = Array.from(new Set([...mappedCols, ...Array.from(extraCols)]));
  const headers = ['Import Row', ...allRawCols, 'Import Errors', 'Import Warnings'];
  const rows = analyzed
    .filter((r) => r.status === 'error' || r.status === 'duplicate')
    .map((r) => {
      const out: Record<string, unknown> = { 'Import Row': r.rowNumber };
      for (const c of allRawCols) out[c] = r.raw[c] ?? '';
      out['Import Errors'] = r.errors.join(' | ');
      out['Import Warnings'] = [r.isDuplicate ? `Duplicate: ${r.duplicateSource ?? 'existing record'}` : '', ...r.warnings].filter(Boolean).join(' | ');
      return out;
    });
  return toCsv(rows, headers);
}

export function downloadBlob(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function categoryOptionsFromData(codes: Iterable<string>): { code: string; label: string }[] {
  const set = new Set<string>(codes);
  return Array.from(set)
    .filter(Boolean)
    .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)))
    .map((code) => ({ code, label: categoryLabel(code) }));
}

/* ------------------------------------------------------------------ *
 * Native JSON payloads & inline row correction round-trip
 * ------------------------------------------------------------------ */

export function parseJsonPayload(text: string): TabularData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('That JSON file could not be parsed. Check for missing commas or unclosed brackets.');
  }

  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)) {
    list = (parsed as { questions: unknown[] }).questions;
  } else {
    throw new Error('JSON must be an array of question objects, or an object with a "questions" array.');
  }

  if (list.length === 0) return { headers: [], rows: [] };
  const rows: Record<string, unknown>[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Every item in a JSON import must be an object.');
    }
    rows.push({ ...(item as Record<string, unknown>) });
  }
  const headerSet = new Set<string>();
  for (const r of rows) Object.keys(r).forEach((k) => headerSet.add(k));
  return { headers: Array.from(headerSet), rows };
}

/** Builds a starting mapping, understanding native {text, options[], correctOption} JSON items. */
export function buildInitialMapping(headers: string[], sampleRow?: Record<string, unknown>): ColumnMapping {
  const mapping = detectColumnMapping(headers);
  const hasNativeOptions = Array.isArray(sampleRow?.options) && !headers.some((h) => ['optiona', 'option1', 'choicea', 'choice1'].includes(headerKey(h)));
  if (hasNativeOptions && mapping.optionA === null) {
    mapping.optionB = null;
    mapping.optionC = null;
    mapping.optionD = null;
    mapping.optionE = null;
    mapping.optionF = null;
  }
  if (headers.includes('correctOption') && typeof sampleRow?.correctOption === 'number') {
    mapping.correct = null; // rowToQuestion reads row.correctOption as zero-based integer
  } else if (!mapping.correct && headers.includes('correctOption')) {
    mapping.correct = 'correctOption';
  }
  if (!mapping.text && headers.includes('text')) mapping.text = 'text';
  if (!mapping.text && headers.includes('question')) mapping.text = 'question';

  const optionalNative = (field: TargetField, keys: string[]) => {
    if (mapping[field]) return;
    const found = keys.find((k) => headers.includes(k));
    if (found) mapping[field] = found;
  };
  optionalNative('topic', ['topic']);
  optionalNative('subtopic', ['subtopic']);
  optionalNative('difficulty', ['difficulty']);
  optionalNative('explanation', ['explanation']);
  optionalNative('paper', ['paper']);
  optionalNative('className', ['class', 'classLevel']);
  optionalNative('imageUrl', ['imageUrl']);
  optionalNative('sourceType', ['sourceType']);
  optionalNative('sourceName', ['sourceName']);
  optionalNative('sourceReference', ['sourceReference']);
  optionalNative('licenseStatus', ['licenseStatus']);

  return mapping;
}

/** Serializes a corrected BankQuestion back into raw row form compatible with the active mapping. */
export function serializeQuestionToRaw(question: BankQuestion, mapping: ColumnMapping): Record<string, unknown> {
  const cleanOpts = [...question.options];
  while (cleanOpts.length > 0 && cleanOpts[cleanOpts.length - 1] === '') cleanOpts.pop();
  const raw: Record<string, unknown> = { id: question.id };

  if (mapping.text) raw[mapping.text] = question.text;
  else raw.text = question.text;

  if (mapping.optionA) {
    for (let i = 0; i < 6; i += 1) {
      const field = (['optionA', 'optionB', 'optionC', 'optionD', 'optionE', 'optionF'] as TargetField[])[i];
      if (!field) continue;
      const value = cleanOpts[i] ?? '';
      if (mapping[field]) {
        raw[mapping[field] as string] = value;
      } else if (value !== '') {
        // Option slot filled in the editor without a mapped spreadsheet column:
        // write under its field key so the caller can bind it into the mapping.
        raw[field] = value;
      }
    }
  } else {
    raw.options = cleanOpts;
  }

  const letter = String.fromCharCode(65 + (question.correctOption >= 0 ? question.correctOption : 0));
  if (mapping.correct) raw[mapping.correct] = letter;
  else raw.correctOption = question.correctOption;

  const writeField = (field: TargetField, fallbackKey: string, value: string | undefined) => {
    const key = mapping[field] ?? fallbackKey;
    if (value !== undefined && value !== '') raw[key] = value;
  };
  writeField('topic', 'topic', question.topic ?? '');
  writeField('subtopic', 'subtopic', question.subtopic ?? '');
  writeField('difficulty', 'difficulty', question.difficulty ?? 'medium');
  writeField('explanation', 'explanation', question.explanation ?? '');
  writeField('paper', 'paper', question.paper ?? '');
  writeField('className', 'class', question.class ?? '');
  writeField('imageUrl', 'imageUrl', question.imageUrl ?? '');
  if (question.sourceType) writeField('sourceType', 'sourceType', question.sourceType);
  writeField('sourceName', 'sourceName', question.sourceName ?? '');
  writeField('sourceReference', 'sourceReference', question.sourceReference ?? '');
  if (question.licenseStatus) writeField('licenseStatus', 'licenseStatus', question.licenseStatus);

  return raw;
}

export function shortHash(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i += 1) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

/**
 * Losslessly coerces a stored JSONB question into BankQuestion shape.
 * Unlike strict import validation, this NEVER drops an existing question:
 * unknown fields are preserved and any structural issues remain visible via
 * validateBuiltQuestion so staff must explicitly fix or remove them.
 */
export function coerceQuestion(raw: unknown, index = 0): BankQuestion {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const text = clean(r.text ?? (typeof raw === 'string' ? raw : ''));
  const options = Array.isArray(r.options) ? r.options.map((o) => clean(o)) : [];
  const rawCorrect = typeof r.correctOption === 'number' ? r.correctOption : Number(r.correctOption);
  const correctOption =
    Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < Math.max(options.length, 1)
      ? rawCorrect
      : 0;
  return {
    ...(r as BankQuestion),
    id: clean(r.id) || `legacy_${index}_${shortHash(`${text}|${options.join('|')}`)}`,
    text,
    options,
    correctOption,
  };
}

export function mergeQuestionsUnique(
  existing: BankQuestion[],
  incoming: BankQuestion[],
): BankQuestion[] {
  const used = new Set(existing.map((q) => q.id));
  const fresh = incoming.map((q) => {
    let id = q.id?.trim() || makeId('q');
    while (used.has(id)) id = makeId('q');
    used.add(id);
    return { ...q, id };
  });
  return [...existing, ...fresh];
}

export function importReportCsv(rows: AnalyzedRow[], mapping: ColumnMapping): string {
  const headers = [
    'Row', 'Status', 'Included', 'Question', 'Correct Letter', 'Topic', 'Difficulty',
    'Source Type', 'License Status', 'Verification Status', 'Reviewer',
    'Duplicate Of', 'Errors', 'Warnings',
  ];
  const out = rows.map((r) => {
    const hasKeyError = r.errors.some((e) => /correct/i.test(e));
    const correctLetter = !hasKeyError && r.question.correctOption >= 0 && r.question.correctOption < r.question.options.length
      ? String.fromCharCode(65 + r.question.correctOption)
      : '';
    return {
      Row: r.rowNumber,
      Status: r.status,
      Included: r.included ? 'Yes' : 'No',
      Question: r.question.text || String(r.raw[mapping.text ?? ''] ?? ''),
      'Correct Letter': correctLetter,
      Topic: r.question.topic ?? '',
      Difficulty: r.question.difficulty ?? '',
      'Source Type': r.question.sourceType ?? '',
      'License Status': r.question.licenseStatus ?? '',
      'Verification Status': r.question.verificationStatus ?? '',
      Reviewer: r.question.reviewer ?? '',
      'Duplicate Of': r.duplicateSource ?? '',
      Errors: r.errors.join(' | '),
      Warnings: r.warnings.join(' | '),
    };
  });
  return toCsv(out, headers);
}

export interface CrossPaperCopyPlan {
  merged: BankQuestion[];
  copied: BankQuestion[];
  skippedDuplicateCount: number;
}

/**
 * Clones selected questions from other papers into a target paper.
 * - Generates fresh question IDs so grading by `id` never collides.
 * - Preserves provenance (source, licence, reviewer, reviewDate) and never
 *   invents or upgrades provenance.
 * - By default skips fingerprints already present in the target paper.
 */
export function planCrossPaperCopy(
  existing: BankQuestion[],
  selected: BankQuestion[],
  opts: { allowDuplicates?: boolean } = {},
): CrossPaperCopyPlan {
  const targetFingerprints = new Set(existing.map((q) => questionFingerprint(q.text, q.options)));
  const batchSeen = new Set<string>();
  const toCopy: BankQuestion[] = [];
  let skippedDuplicateCount = 0;

  for (const q of selected) {
    const fp = questionFingerprint(q.text, q.options);
    if (!opts.allowDuplicates && (targetFingerprints.has(fp) || batchSeen.has(fp))) {
      skippedDuplicateCount += 1;
      continue;
    }
    batchSeen.add(fp);
    toCopy.push({ ...q, id: makeId('q'), options: [...q.options] });
  }

  const merged = mergeQuestionsUnique(existing, toCopy);
  return { merged, copied: merged.slice(existing.length), skippedDuplicateCount };
}
