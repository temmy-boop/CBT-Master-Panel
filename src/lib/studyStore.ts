/**
 * Browser-local study activity for demo CBT practice.
 * Real paid exam attempts and scores stay server-side in `practice_attempts`;
 * this store never contains answer keys or official records.
 */

export interface DemoAttemptRecord {
  id: string;
  examId: string;
  title: string;
  category: string;
  subject: string;
  score: number;
  total: number;
  answered: number;
  completedAt: string;
  wrongQuestionIds: string[];
}

export interface BookmarkRecord {
  key: string;
  examId: string;
  questionId: string;
  text: string;
  options: string[];
  correctOption: number;
  category: string;
  subject: string;
  savedAt: string;
}

export type LearningSessionMode = 'retry' | 'bookmarks' | 'subject' | 'random' | 'custom';

/**
 * Completed Learning Mode (Phase 6B) session summary.
 * Stores question identifiers and outcome keys ONLY — never answer text or answer keys
 * beyond what demo bookmarks already store locally.
 */
export interface LearningSessionRecord {
  id: string;
  mode: LearningSessionMode;
  title: string;
  category: string;
  subject: string | null;
  score: number;
  total: number;
  answered: number;
  durationSeconds: number;
  completedAt: string;
  questionKeys: string[];
  wrongKeys: string[];
  skippedKeys: string[];
}

const ATTEMPTS_KEY = 'cbt_demo_attempts';
const BOOKMARKS_KEY = 'cbt_study_bookmarks';
const LEARNING_SESSIONS_KEY = 'cbt_learning_sessions_v1';
const MAX_ATTEMPTS = 50;
const MAX_LEARNING_SESSIONS = 80;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode / quota); ignore safely.
  }
}

export function listDemoAttempts(): DemoAttemptRecord[] {
  return readJson<DemoAttemptRecord[]>(ATTEMPTS_KEY, []);
}

export function recordDemoAttempt(record: DemoAttemptRecord): void {
  const next = [record, ...listDemoAttempts()].slice(0, MAX_ATTEMPTS);
  writeJson(ATTEMPTS_KEY, next);
}

export function clearDemoAttempts(): void {
  writeJson(ATTEMPTS_KEY, []);
}

export function listBookmarks(): BookmarkRecord[] {
  return readJson<BookmarkRecord[]>(BOOKMARKS_KEY, []);
}

export function isBookmarked(examId: string, questionId: string): boolean {
  return listBookmarks().some((item) => item.examId === examId && item.questionId === questionId);
}

export function toggleBookmark(record: Omit<BookmarkRecord, 'key' | 'savedAt'>): boolean {
  const existing = listBookmarks();
  const found = existing.some((item) => item.examId === record.examId && item.questionId === record.questionId);
  const next = found
    ? existing.filter((item) => !(item.examId === record.examId && item.questionId === record.questionId))
    : [{ ...record, key: `${record.examId}:${record.questionId}`, savedAt: new Date().toISOString() }, ...existing];
  writeJson(BOOKMARKS_KEY, next);
  return !found;
}

export function removeBookmark(examId: string, questionId: string): void {
  writeJson(BOOKMARKS_KEY, listBookmarks().filter((item) => !(item.examId === examId && item.questionId === questionId)));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isLearningSessionRecord(value: unknown): value is LearningSessionRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.mode === 'string' &&
    typeof r.title === 'string' &&
    typeof r.category === 'string' &&
    (r.subject === null || typeof r.subject === 'string') &&
    typeof r.score === 'number' &&
    typeof r.total === 'number' &&
    typeof r.answered === 'number' &&
    typeof r.durationSeconds === 'number' &&
    typeof r.completedAt === 'string' &&
    isStringArray(r.questionKeys) &&
    isStringArray(r.wrongKeys) &&
    isStringArray(r.skippedKeys)
  );
}

export function listLearningSessions(): LearningSessionRecord[] {
  return readJson<unknown[]>(LEARNING_SESSIONS_KEY, []).filter(isLearningSessionRecord);
}

export function recordLearningSession(record: LearningSessionRecord): void {
  const existing = listLearningSessions().filter((item) => item.id !== record.id);
  writeJson(LEARNING_SESSIONS_KEY, [record, ...existing].slice(0, MAX_LEARNING_SESSIONS));
}

export function clearLearningSessions(): void {
  writeJson(LEARNING_SESSIONS_KEY, []);
}
