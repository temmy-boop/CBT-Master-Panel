/**
 * RLS-aware paper assembly + browser-local caching & activity log.
 *
 * Live `exams_read` RLS allows school ADMIN / EXAM_OFFICER to SELECT only exams
 * tied to a session in their school or a job opening in their school. Practice
 * papers saved by `admin_save_exam` have `session_id = NULL` and therefore do not
 * come back in direct `.from('exams')` SELECTs for school admins, even though the
 * security-definer RPC returns the saved row to its caller.
 *
 * To avoid silent overwrites and "disappearing" papers:
 * - Rows visible via direct SELECT (`server_readable`) always take precedence.
 * - Rows saved earlier from this browser by this user (full server response)
 *   are kept in a clearly-labelled device-local cache (`device_copy`).
 * - Published papers reported by `practice_tests()` that are neither directly
 *   readable nor cached are shown as `catalogue_locked` (metadata only, never
 *   editable/overwritable from this screen without readable questions).
 */

import { coerceQuestion, type BankQuestion } from './questionBank';

export interface PaperRecord {
  id: string;
  title: string;
  subject: string | null;
  purpose: string;
  year: number | null;
  job_opening_id: string | null;
  class_level: string | null;
  duration: number;
  total_marks: number;
  pass_mark: number | null;
  questions: BankQuestion[];
  status: string;
  session_id: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export interface CataloguePaper {
  id: string;
  title: string;
  subject: string | null;
  category: string;
  year: number | null;
  class_level: string | null;
  duration: number;
  questions: number;
}

export type PaperOrigin = 'server_readable' | 'device_copy' | 'catalogue_locked';

export interface PaperViewItem {
  key: string;
  origin: PaperOrigin;
  editable: boolean;
  questionCount: number;
  paper?: PaperRecord;
  catalogue?: CataloguePaper;
  cachedAt?: string;
  title: string;
  subject: string | null;
  purpose: string;
  year: number | null;
  status: string;
}

export interface CachedPaperEntry {
  paper: PaperRecord;
  savedAt: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  kind: 'import' | 'save' | 'review' | 'copy' | 'export';
  summary: string;
  detail?: string;
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

function numOr(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function parsePaperRow(row: unknown): PaperRecord | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = strOrNull(r.id);
  if (!id) return null;

  const rawQuestions = Array.isArray(r.questions) ? r.questions : [];
  const seenIds = new Set<string>();
  const questions: BankQuestion[] = rawQuestions.map((q, idx) => {
    const coerced = coerceQuestion(q, idx);
    let uniqueId = coerced.id;
    let n = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${coerced.id}_${n}`;
      n += 1;
    }
    seenIds.add(uniqueId);
    return uniqueId === coerced.id ? coerced : { ...coerced, id: uniqueId };
  });

  return {
    id,
    title: strOrNull(r.title) ?? 'Untitled paper',
    subject: strOrNull(r.subject),
    purpose: strOrNull(r.purpose) ?? 'GENERIC',
    year: r.year === null || r.year === undefined || r.year === '' ? null : numOr(r.year, 0) || null,
    job_opening_id: strOrNull(r.job_opening_id),
    class_level: strOrNull(r.class_level),
    duration: numOr(r.duration, 45),
    total_marks: numOr(r.total_marks, 100),
    pass_mark: r.pass_mark === null || r.pass_mark === undefined ? null : numOr(r.pass_mark, 50),
    questions,
    status: strOrNull(r.status) ?? 'Draft',
    session_id: strOrNull(r.session_id),
    updated_at: strOrNull(r.updated_at),
    created_at: strOrNull(r.created_at),
  };
}

export function parseCataloguePaper(row: unknown): CataloguePaper | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = strOrNull(r.id);
  const title = strOrNull(r.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    subject: strOrNull(r.subject),
    category: strOrNull(r.category) ?? 'GENERIC',
    year: r.year === null || r.year === undefined ? null : numOr(r.year, 0) || null,
    class_level: strOrNull(r.class_level),
    duration: numOr(r.duration, 45),
    questions: numOr(r.questions, 0),
  };
}

export function mergePaperSources(input: {
  directExams: PaperRecord[];
  cached: CachedPaperEntry[];
  catalogue: CataloguePaper[];
}): PaperViewItem[] {
  const items: PaperViewItem[] = [];
  const directIds = new Set<string>();
  const coveredIds = new Set<string>();

  for (const paper of input.directExams) {
    directIds.add(paper.id);
    coveredIds.add(paper.id);
    items.push({
      key: `server_${paper.id}`,
      origin: 'server_readable',
      editable: true,
      questionCount: paper.questions.length,
      paper,
      title: paper.title,
      subject: paper.subject,
      purpose: paper.purpose,
      year: paper.year,
      status: paper.status,
    });
  }

  for (const entry of input.cached) {
    const { paper, savedAt } = entry;
    if (directIds.has(paper.id)) continue; // live server-readable data always wins
    coveredIds.add(paper.id);
    items.push({
      key: `cache_${paper.id}`,
      origin: 'device_copy',
      editable: true,
      questionCount: paper.questions.length,
      paper,
      cachedAt: savedAt,
      title: paper.title,
      subject: paper.subject,
      purpose: paper.purpose,
      year: paper.year,
      status: paper.status,
    });
  }

  for (const c of input.catalogue) {
    if (coveredIds.has(c.id)) continue;
    items.push({
      key: `cat_${c.id}`,
      origin: 'catalogue_locked',
      editable: false,
      questionCount: c.questions,
      catalogue: c,
      title: c.title,
      subject: c.subject,
      purpose: c.category,
      year: c.year,
      status: 'Published',
    });
  }

  return items.sort((a, b) => {
    const rank = (o: PaperOrigin) => (o === 'server_readable' ? 0 : o === 'device_copy' ? 1 : 2);
    if (rank(a.origin) !== rank(b.origin)) return rank(a.origin) - rank(b.origin);
    return a.title.localeCompare(b.title);
  });
}

/* ------------------------------------------------------------------ *
 * Browser-local persistence (device-local only, never a server audit log)
 * ------------------------------------------------------------------ */

const CACHE_PREFIX = 'cbt_qbank_paper_cache_v1_';
const LOG_PREFIX = 'cbt_qbank_activity_v1_';
const MAX_CACHED_PAPERS = 60;
const MAX_LOG_ENTRIES = 80;

function storageKey(prefix: string, userId: string): string {
  return `${prefix}${userId || 'anon'}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadCachedPapers(userId: string): CachedPaperEntry[] {
  const raw = readJson<unknown>(storageKey(CACHE_PREFIX, userId), []);
  if (!Array.isArray(raw)) return [];
  const out: CachedPaperEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const paper = parsePaperRow(r.paper);
    if (!paper) continue;
    out.push({
      paper,
      savedAt: typeof r.savedAt === 'string' ? r.savedAt : paper.updated_at ?? new Date(0).toISOString(),
    });
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function cachePaper(userId: string, paper: PaperRecord): { ok: boolean; entries: CachedPaperEntry[] } {
  const entries = loadCachedPapers(userId).filter((e) => e.paper.id !== paper.id);
  entries.unshift({ paper, savedAt: new Date().toISOString() });
  const trimmed = entries.slice(0, MAX_CACHED_PAPERS);
  const ok = writeJson(storageKey(CACHE_PREFIX, userId), trimmed);
  return { ok, entries: ok ? trimmed : entries };
}

export function pruneServerReadableFromCache(userId: string, serverReadableIds: Iterable<string>): CachedPaperEntry[] {
  const visible = new Set(serverReadableIds);
  const entries = loadCachedPapers(userId).filter((e) => !visible.has(e.paper.id));
  writeJson(storageKey(CACHE_PREFIX, userId), entries);
  return entries;
}

export function removeCachedPaper(userId: string, paperId: string): CachedPaperEntry[] {
  const entries = loadCachedPapers(userId).filter((e) => e.paper.id !== paperId);
  writeJson(storageKey(CACHE_PREFIX, userId), entries);
  return entries;
}

export function loadActivityLog(userId: string): ActivityEntry[] {
  const raw = readJson<unknown>(storageKey(LOG_PREFIX, userId), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is ActivityEntry => Boolean(x && typeof x === 'object' && 'summary' in x));
}

export function appendActivityLog(userId: string, entry: Omit<ActivityEntry, 'id' | 'at'>): ActivityEntry[] {
  const full: ActivityEntry = {
    ...entry,
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
  };
  const next = [full, ...loadActivityLog(userId)].slice(0, MAX_LOG_ENTRIES);
  writeJson(storageKey(LOG_PREFIX, userId), next);
  return next;
}

export function clearActivityLog(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey(LOG_PREFIX, userId));
  } catch {
    // Ignore storage quota or privacy-mode errors; browser cache is best-effort.
  }
}
