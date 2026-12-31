/**
 * Phase 6B (Learning & Practice Mode) and Phase 7 (Student Learning Centre)
 * pure domain logic on the existing database — no schema/RLS/RPC changes.
 *
 * SAFETY / GOVERNANCE RULES:
 * - Learning Mode uses ONLY free demo questions from `DEMO_EXAMS`, whose answers
 *   are already bundled client-side and shown in demo review.
 * - Paid/official exam questions and answer keys NEVER enter these helpers or
 *   localStorage (`studyStore`). Paid paper analytics use only aggregate counts
 *   and `best_score` returned by `practice_tests()`.
 * - Every metric is computed from real recorded activity. When there is no data,
 *   ratios/averages return `null` (rendered as "—"), never fabricated zeros.
 */

import { DEMO_EXAMS } from '@/data/demoExams';
import { categoryLabel } from '@/lib/examCatalog';
import type {
  BookmarkRecord,
  DemoAttemptRecord,
  LearningSessionMode,
  LearningSessionRecord,
} from '@/lib/studyStore';

export const DEMO_CATEGORY_BY_KIND: Record<string, string> = {
  WAEC: 'WAEC',
  NECO: 'NECO',
  'JAMB UTME': 'JAMB',
  BECE: 'BECE',
  NABTEB: 'NABTEB',
  GCE: 'GCE',
  'Common Entrance': 'COMMON_ENTRANCE',
  'Post-UTME': 'POST_UTME',
  'Job / Aptitude': 'JOB',
};

export interface PracticeSourceQuestion {
  key: string;
  examId: string;
  questionId: string;
  examTitle: string;
  category: string;
  subject: string;
  text: string;
  options: string[];
  correctOption: number;
  explanation?: string;
}

export interface PracticeQuestionItem {
  source: PracticeSourceQuestion;
  /** Display order of options (shuffled only when requested). */
  options: string[];
  /** Index into `options` of the correct answer. */
  correctIndex: number;
}

export interface MissedQuestionEntry {
  question: PracticeSourceQuestion;
  missCount: number;
  lastMissedAt: string;
  lastOutcomeAt: string;
}

export interface GroupPerformance {
  key: string;
  label: string;
  sessions: number;
  questionsPresented: number;
  questionsAnswered: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  scorePct: number;
}

export interface StudyStreakSummary {
  current: number;
  longest: number;
  activeDays: number;
  lastActiveDay: string | null;
  practisedToday: boolean;
}

export interface ActivityDayPoint {
  dateKey: string;
  label: string;
  weekday: string;
  sessions: number;
  questions: number;
}

export interface LearningAnalytics {
  sessionCount: number;
  demoSessionCount: number;
  learningSessionCount: number;
  meanScorePct: number | null;
  questionsPresented: number;
  questionsAnswered: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  byCategory: GroupPerformance[];
  bySubject: GroupPerformance[];
  bestSubjects: GroupPerformance[];
  weakestSubjects: GroupPerformance[];
  activity: ActivityDayPoint[];
  streak: StudyStreakSummary;
}

export interface RecentPracticeItem {
  id: string;
  kind: 'demo' | 'learning';
  mode?: LearningSessionMode;
  title: string;
  category: string;
  subject: string | null;
  score: number;
  total: number;
  answered: number;
  durationSeconds?: number;
  completedAt: string;
}

/* ------------------------------------------------------------------ *
 * Demo catalogue adapters (canonical text/options/correctOption)
 * ------------------------------------------------------------------ */

let cachedDemoQuestions: PracticeSourceQuestion[] | null = null;
let cachedByKey: Map<string, PracticeSourceQuestion> | null = null;

export function allDemoPracticeQuestions(): PracticeSourceQuestion[] {
  if (cachedDemoQuestions) return cachedDemoQuestions;
  const out: PracticeSourceQuestion[] = [];
  for (const exam of DEMO_EXAMS) {
    const category = DEMO_CATEGORY_BY_KIND[exam.kind] ?? 'GENERIC';
    for (const q of exam.questions) {
      if (!q || typeof q.id !== 'string' || !Array.isArray(q.options)) continue;
      const raw = q as unknown as Record<string, unknown>;
      const explanation = raw.explanation;
      out.push({
        key: `${exam.id}:${q.id}`,
        examId: exam.id,
        questionId: q.id,
        examTitle: exam.title,
        category,
        subject: exam.subject || 'General',
        text: q.text,
        options: [...q.options],
        correctOption: q.answer,
        ...(typeof explanation === 'string' && explanation.trim() ? { explanation } : {}),
      });
    }
  }
  cachedDemoQuestions = out;
  cachedByKey = new Map(out.map((q) => [q.key, q]));
  return out;
}

function questionLookup(): Map<string, PracticeSourceQuestion> {
  allDemoPracticeQuestions();
  return cachedByKey as Map<string, PracticeSourceQuestion>;
}

export function practiceFilterOptions(questions: PracticeSourceQuestion[] = allDemoPracticeQuestions()): {
  categories: { code: string; label: string }[];
  subjects: string[];
} {
  const catCodes = new Set<string>();
  const subjects = new Set<string>();
  for (const q of questions) {
    catCodes.add(q.category);
    if (q.subject) subjects.add(q.subject);
  }
  const categories = Array.from(catCodes)
    .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)))
    .map((code) => ({ code, label: categoryLabel(code) }));
  return { categories, subjects: Array.from(subjects).sort((a, b) => a.localeCompare(b)) };
}

/* ------------------------------------------------------------------ *
 * Deterministic RNG + shuffling
 * ------------------------------------------------------------------ */

export function createSeededRandom(seed?: string | number): () => number {
  if (seed === undefined || seed === null) return Math.random;
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = h >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWith<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = tmp;
  }
  return copy;
}

/* ------------------------------------------------------------------ *
 * Incorrect-answer revision centre (real outcomes only)
 * ------------------------------------------------------------------ */

interface OutcomePoint {
  correct: boolean;
  atMs: number;
  seq: number;
}

export interface MissedQuestionStats {
  /** Questions whose most recent recorded outcome was incorrect or skipped. */
  unresolved: MissedQuestionEntry[];
  /** Questions missed before whose most recent recorded outcome was correct. */
  resolved: MissedQuestionEntry[];
  totalMissEvents: number;
}

export function collectMissedQuestionStats(
  demoAttempts: readonly DemoAttemptRecord[],
  learningSessions: readonly LearningSessionRecord[],
): MissedQuestionStats {
  const byKey = questionLookup();
  const examById = new Map(DEMO_EXAMS.map((e) => [e.id, e]));
  const outcomes = new Map<string, OutcomePoint[]>();
  let seq = 0;

  const push = (key: string, correct: boolean, iso: string) => {
    const atMs = Date.parse(iso);
    if (!Number.isFinite(atMs)) return;
    const list = outcomes.get(key) ?? [];
    list.push({ correct, atMs, seq: seq++ });
    outcomes.set(key, list);
  };

  for (const a of Array.isArray(demoAttempts) ? demoAttempts : []) {
    if (!a || typeof a !== 'object' || typeof a.completedAt !== 'string') continue;
    const exam = examById.get(a.examId);
    if (!exam) continue;
    const wrongSet = new Set(Array.isArray(a.wrongQuestionIds) ? a.wrongQuestionIds : []);
    const totalQuestions = exam.questions.length;
    // Exam.tsx's submitDemo pushes every non-correct question (wrong AND skipped)
    // into wrongQuestionIds, so wrongSet.size === total - score even for partial runs.
    // Only treat non-wrong IDs as correct when wrongSet provably covers all non-correct
    // questions (or every question was answered); otherwise skip unknown outcomes
    // rather than mislabelling an unanswered question as mastered.
    const nonCorrectCovered =
      a.answered === a.total || wrongSet.size >= Math.max(0, totalQuestions - a.score);
    for (const q of exam.questions) {
      if (wrongSet.has(q.id)) {
        push(`${exam.id}:${q.id}`, false, a.completedAt);
      } else if (nonCorrectCovered) {
        push(`${exam.id}:${q.id}`, true, a.completedAt);
      }
    }
  }

  for (const s of Array.isArray(learningSessions) ? learningSessions : []) {
    if (!s || typeof s !== 'object' || typeof s.completedAt !== 'string') continue;
    if (!Array.isArray(s.questionKeys) || !Array.isArray(s.wrongKeys) || !Array.isArray(s.skippedKeys)) continue;
    const wrongSet = new Set(s.wrongKeys);
    const skippedSet = new Set(s.skippedKeys);
    for (const key of s.questionKeys) {
      if (!byKey.has(key)) continue;
      push(key, !wrongSet.has(key) && !skippedSet.has(key), s.completedAt);
    }
  }

  const unresolved: MissedQuestionEntry[] = [];
  const resolved: MissedQuestionEntry[] = [];
  let totalMissEvents = 0;

  for (const [key, points] of outcomes) {
    const question = byKey.get(key);
    if (!question || points.length === 0) continue;
    points.sort((a, b) => a.atMs - b.atMs || a.seq - b.seq);
    const misses = points.filter((p) => !p.correct);
    if (misses.length === 0) continue;
    const last = points[points.length - 1];
    if (!last) continue;
    const lastMissMs = misses.reduce((max, m) => Math.max(max, m.atMs), 0);
    totalMissEvents += misses.length;
    const entry: MissedQuestionEntry = {
      question,
      missCount: misses.length,
      lastMissedAt: new Date(lastMissMs).toISOString(),
      lastOutcomeAt: new Date(last.atMs).toISOString(),
    };
    if (last.correct) resolved.push(entry);
    else unresolved.push(entry);
  }

  unresolved.sort(
    (a, b) => b.lastMissedAt.localeCompare(a.lastMissedAt) || b.missCount - a.missCount || a.question.key.localeCompare(b.question.key),
  );
  resolved.sort((a, b) => b.lastOutcomeAt.localeCompare(a.lastOutcomeAt) || a.question.key.localeCompare(b.question.key));

  return { unresolved, resolved, totalMissEvents };
}

/* ------------------------------------------------------------------ *
 * Practice set builder (Phase 6B)
 * ------------------------------------------------------------------ */

export interface BuildPracticeInput {
  mode: LearningSessionMode;
  demoAttempts?: readonly DemoAttemptRecord[];
  learningSessions?: readonly LearningSessionRecord[];
  bookmarks?: readonly BookmarkRecord[];
  category?: string;
  subject?: string;
  examId?: string;
  count?: number | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  seed?: string | number;
  customKeys?: readonly string[];
}

export function buildPracticeSet(input: BuildPracticeInput): PracticeQuestionItem[] {
  const byKey = questionLookup();
  const category = input.category && input.category !== 'all' ? input.category : '';
  const subject = input.subject && input.subject !== 'all' ? input.subject : '';
  const examId = input.examId && input.examId !== 'all' ? input.examId : '';

  const matchesScope = (q: PracticeSourceQuestion) =>
    (!category || q.category === category) &&
    (!subject || q.subject === subject) &&
    (!examId || q.examId === examId);

  let pool: PracticeSourceQuestion[];

  if (input.customKeys && input.customKeys.length > 0) {
    const seen = new Set<string>();
    pool = [];
    for (const key of input.customKeys) {
      if (seen.has(key)) continue;
      seen.add(key);
      const q = byKey.get(key);
      if (q) pool.push(q);
    }
  } else if (input.mode === 'retry') {
    const stats = collectMissedQuestionStats(input.demoAttempts ?? [], input.learningSessions ?? []);
    pool = stats.unresolved.map((entry) => entry.question).filter(matchesScope);
  } else if (input.mode === 'bookmarks') {
    const sortedBookmarks = [...(input.bookmarks ?? [])].sort((a, b) =>
      String(b.savedAt).localeCompare(String(a.savedAt)),
    );
    const seen = new Set<string>();
    pool = [];
    for (const b of sortedBookmarks) {
      if (!b || typeof b.examId !== 'string' || typeof b.questionId !== 'string') continue;
      const key = `${b.examId}:${b.questionId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const q = byKey.get(key);
      if (q && matchesScope(q)) pool.push(q);
    }
  } else {
    pool = allDemoPracticeQuestions().filter(matchesScope);
  }

  const rng = createSeededRandom(input.seed);
  const shuffleQuestions = input.shuffleQuestions ?? input.mode === 'random';
  if (shuffleQuestions) pool = shuffleWith(pool, rng);

  if (typeof input.count === 'number' && Number.isFinite(input.count) && input.count > 0) {
    pool = pool.slice(0, Math.floor(input.count));
  }

  const shuffleOptions = Boolean(input.shuffleOptions);
  return pool.map((source) => {
    if (!shuffleOptions) {
      return { source, options: [...source.options], correctIndex: source.correctOption };
    }
    const order = shuffleWith(
      source.options.map((_, idx) => idx),
      rng,
    );
    return {
      source,
      options: order.map((idx) => source.options[idx] as string),
      correctIndex: order.indexOf(source.correctOption),
    };
  });
}

/* ------------------------------------------------------------------ *
 * Local calendar day & study streak helpers
 * ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;

function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function dayNumberToKey(dayNum: number): string {
  return new Date(dayNum * DAY_MS).toISOString().slice(0, 10);
}

export function localDayKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return dayNumberToKey(localDayNumber(d));
}

export function computeStudyStreaks(isoTimestamps: readonly string[], now: Date = new Date()): StudyStreakSummary {
  const daySet = new Set<number>();
  for (const iso of isoTimestamps) {
    if (typeof iso !== 'string') continue;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) daySet.add(localDayNumber(d));
  }
  const days = Array.from(daySet).sort((a, b) => a - b);
  if (days.length === 0) {
    return { current: 0, longest: 0, activeDays: 0, lastActiveDay: null, practisedToday: false };
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i += 1) {
    const prev = days[i - 1];
    const cur = days[i];
    if (prev !== undefined && cur !== undefined && cur === prev + 1) {
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }

  const todayNum = localDayNumber(now);
  let current = 0;
  let cursor: number | null = daySet.has(todayNum) ? todayNum : daySet.has(todayNum - 1) ? todayNum - 1 : null;
  while (cursor !== null && daySet.has(cursor)) {
    current += 1;
    cursor -= 1;
  }

  const lastDay = days[days.length - 1];
  return {
    current,
    longest,
    activeDays: days.length,
    lastActiveDay: lastDay === undefined ? null : dayNumberToKey(lastDay),
    practisedToday: daySet.has(todayNum),
  };
}

/* ------------------------------------------------------------------ *
 * Learning Centre analytics (filtered, exact)
 * ------------------------------------------------------------------ */

interface MutableGroup {
  key: string;
  label: string;
  sessions: number;
  questionsPresented: number;
  questionsAnswered: number;
  correct: number;
  incorrect: number;
  unanswered: number;
}

interface SessionSlice {
  id: string;
  kind: 'demo' | 'learning';
  completedMs: number;
  dateKey: string;
  total: number;
  score: number;
  durationSeconds: number;
  groups: MutableGroup[];
}

function makeGroup(key: string, label: string): MutableGroup {
  return { key, label, sessions: 0, questionsPresented: 0, questionsAnswered: 0, correct: 0, incorrect: 0, unanswered: 0 };
}

function finalizeGroup(g: MutableGroup): GroupPerformance {
  return {
    ...g,
    scorePct: g.questionsPresented > 0 ? Math.round((g.correct / g.questionsPresented) * 100) : 0,
  };
}

export interface LearningAnalyticsInput {
  demoAttempts: readonly DemoAttemptRecord[];
  learningSessions: readonly LearningSessionRecord[];
  category?: string;
  subject?: string;
  /** null/undefined = all time; 7 = today plus previous 6 local calendar days, etc. */
  days?: number | null;
  now?: Date;
}

export function computeLearningAnalytics(input: LearningAnalyticsInput): LearningAnalytics {
  const now = input.now ?? new Date();
  const category = input.category && input.category !== 'all' ? input.category : '';
  const subject = input.subject && input.subject !== 'all' ? input.subject : '';
  const byKey = questionLookup();
  const allTimestamps: string[] = [];

  const slices: SessionSlice[] = [];

  for (const a of Array.isArray(input.demoAttempts) ? input.demoAttempts : []) {
    if (!a || typeof a.completedAt !== 'string') continue;
    const completedMs = Date.parse(a.completedAt);
    if (!Number.isFinite(completedMs)) continue;
    allTimestamps.push(a.completedAt);

    const cat = a.category || 'GENERIC';
    const subj = a.subject || 'General';
    if (category && cat !== category) continue;
    if (subject && subj !== subject) continue;

    const total = Math.max(0, Math.round(Number(a.total) || 0));
    if (total <= 0) continue;
    const score = Math.min(total, Math.max(0, Math.round(Number(a.score) || 0)));
    const answered = Math.min(total, Math.max(score, Math.round(Number(a.answered) || 0)));
    const incorrect = Math.max(0, answered - score);
    const unanswered = Math.max(0, total - answered);
    const dayKey = dayNumberToKey(localDayNumber(new Date(completedMs)));

    const g = makeGroup(`${cat}||${subj}`, subj);
    g.sessions = 1;
    g.questionsPresented = total;
    g.questionsAnswered = answered;
    g.correct = score;
    g.incorrect = incorrect;
    g.unanswered = unanswered;

    slices.push({
      id: a.id || `${a.examId}:${a.completedAt}`,
      kind: 'demo',
      completedMs,
      dateKey: dayKey,
      total,
      score,
      durationSeconds: 0,
      groups: [g],
    });
  }

  for (const s of Array.isArray(input.learningSessions) ? input.learningSessions : []) {
    if (!s || typeof s.completedAt !== 'string' || !Array.isArray(s.questionKeys)) continue;
    const completedMs = Date.parse(s.completedAt);
    if (!Number.isFinite(completedMs)) continue;
    allTimestamps.push(s.completedAt);

    const wrongSet = new Set(Array.isArray(s.wrongKeys) ? s.wrongKeys : []);
    const skippedSet = new Set(Array.isArray(s.skippedKeys) ? s.skippedKeys : []);
    const sessionGroups = new Map<string, MutableGroup>();
    let sliceTotal = 0;
    let sliceScore = 0;

    for (const key of s.questionKeys) {
      const q = byKey.get(key);
      if (!q) continue;
      if (category && q.category !== category) continue;
      if (subject && q.subject !== subject) continue;

      const isSkipped = skippedSet.has(key);
      const isCorrect = !isSkipped && !wrongSet.has(key);

      sliceTotal += 1;
      if (isCorrect) sliceScore += 1;

      const gKey = `${q.category}||${q.subject}`;
      const group = sessionGroups.get(gKey) ?? makeGroup(gKey, q.subject);
      group.questionsPresented += 1;
      if (isSkipped) {
        group.unanswered += 1;
      } else {
        group.questionsAnswered += 1;
        if (isCorrect) group.correct += 1;
        else group.incorrect += 1;
      }
      sessionGroups.set(gKey, group);
    }

    if (sliceTotal === 0) continue;
    for (const g of sessionGroups.values()) g.sessions = 1;
    const dayKey = dayNumberToKey(localDayNumber(new Date(completedMs)));
    slices.push({
      id: s.id || `${s.completedAt}`,
      kind: 'learning',
      completedMs,
      dateKey: dayKey,
      total: sliceTotal,
      score: sliceScore,
      durationSeconds: Number.isFinite(s.durationSeconds) ? Math.max(0, s.durationSeconds) : 0,
      groups: Array.from(sessionGroups.values()),
    });
  }

  const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const hasDays = typeof input.days === 'number' && Number.isFinite(input.days) && input.days > 0;
  const cutoffMs = hasDays ? todayStartMs - (Math.floor(input.days as number) - 1) * DAY_MS : null;
  const filtered = cutoffMs === null ? slices : slices.filter((s) => s.completedMs >= cutoffMs);

  const demoSessionCount = filtered.filter((s) => s.kind === 'demo').length;
  const learningSessionCount = filtered.filter((s) => s.kind === 'learning').length;
  let questionsPresented = 0;
  let questionsAnswered = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let pctSum = 0;

  const catMap = new Map<string, MutableGroup>();
  const subjMap = new Map<string, MutableGroup>();

  for (const s of filtered) {
    questionsPresented += s.total;
    correctCount += s.score;
    pctSum += (s.score / s.total) * 100;

    const sessionCatIds = new Set<string>();
    for (const g of s.groups) {
      sessionCatIds.add(g.key.split('||')[0] ?? '');
    }

    for (const g of s.groups) {
      questionsAnswered += g.questionsAnswered;
      incorrectCount += g.incorrect;
      unansweredCount += g.unanswered;

      const catCode = g.key.split('||')[0] ?? '';
      const cAgg = catMap.get(catCode) ?? makeGroup(catCode, categoryLabel(catCode));
      cAgg.questionsPresented += g.questionsPresented;
      cAgg.questionsAnswered += g.questionsAnswered;
      cAgg.correct += g.correct;
      cAgg.incorrect += g.incorrect;
      cAgg.unanswered += g.unanswered;
      catMap.set(catCode, cAgg);

      const sAgg = subjMap.get(g.label) ?? makeGroup(g.label, g.label);
      sAgg.questionsPresented += g.questionsPresented;
      sAgg.questionsAnswered += g.questionsAnswered;
      sAgg.correct += g.correct;
      sAgg.incorrect += g.incorrect;
      sAgg.unanswered += g.unanswered;
      subjMap.set(g.label, sAgg);
    }

    // Count each distinct category once per session in category.sessions.
    for (const catCode of sessionCatIds) {
      const cAgg = catMap.get(catCode);
      if (cAgg) cAgg.sessions += 1;
    }
    const subjSeen = new Set(s.groups.map((g) => g.label));
    for (const label of subjSeen) {
      const sAgg = subjMap.get(label);
      if (sAgg) sAgg.sessions += 1;
    }
  }

  const byCategory = Array.from(catMap.values())
    .map(finalizeGroup)
    .sort((a, b) => a.scorePct - b.scorePct || b.questionsPresented - a.questionsPresented || a.label.localeCompare(b.label));

  const bySubject = Array.from(subjMap.values())
    .map(finalizeGroup)
    .sort((a, b) => b.scorePct - a.scorePct || b.questionsPresented - a.questionsPresented || a.label.localeCompare(b.label));

  const ascSubjects = [...bySubject].sort(
    (a, b) => a.scorePct - b.scorePct || b.questionsPresented - a.questionsPresented || a.label.localeCompare(b.label),
  );
  const weakestSubjects = ascSubjects.slice(0, Math.min(3, ascSubjects.length));
  const bestSubjects = bySubject.slice(0, Math.min(3, bySubject.length));

  const activityMap = new Map<string, { sessions: number; questions: number }>();
  for (const s of slices) {
    const entry = activityMap.get(s.dateKey) ?? { sessions: 0, questions: 0 };
    entry.sessions += 1;
    entry.questions += s.total;
    activityMap.set(s.dateKey, entry);
  }

  const activity: ActivityDayPoint[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const dateKey = dayNumberToKey(localDayNumber(dayDate));
    const agg = activityMap.get(dateKey) ?? { sessions: 0, questions: 0 };
    activity.push({
      dateKey,
      label: dayDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      weekday: dayDate.toLocaleDateString('en-GB', { weekday: 'short' }),
      sessions: agg.sessions,
      questions: agg.questions,
    });
  }

  return {
    sessionCount: filtered.length,
    demoSessionCount,
    learningSessionCount,
    meanScorePct: filtered.length > 0 ? Math.round(pctSum / filtered.length) : null,
    questionsPresented,
    questionsAnswered,
    correctCount,
    incorrectCount,
    unansweredCount,
    byCategory,
    bySubject,
    bestSubjects,
    weakestSubjects,
    activity,
    streak: computeStudyStreaks(allTimestamps, now),
  };
}

export function buildRecentPractice(
  demoAttempts: readonly DemoAttemptRecord[],
  learningSessions: readonly LearningSessionRecord[],
  limit = 8,
): RecentPracticeItem[] {
  const items: RecentPracticeItem[] = [];
  for (const a of Array.isArray(demoAttempts) ? demoAttempts : []) {
    if (!a || typeof a.completedAt !== 'string' || Number.isNaN(Date.parse(a.completedAt))) continue;
    items.push({
      id: a.id || `demo-${a.completedAt}`,
      kind: 'demo',
      title: a.title || 'Demo practice',
      category: a.category || 'GENERIC',
      subject: a.subject || null,
      score: a.score,
      total: a.total,
      answered: a.answered,
      completedAt: a.completedAt,
    });
  }
  for (const s of Array.isArray(learningSessions) ? learningSessions : []) {
    if (!s || typeof s.completedAt !== 'string' || Number.isNaN(Date.parse(s.completedAt))) continue;
    items.push({
      id: s.id || `learn-${s.completedAt}`,
      kind: 'learning',
      mode: s.mode,
      title: s.title || 'Learning Mode practice',
      category: s.category || 'MIXED',
      subject: s.subject || null,
      score: s.score,
      total: s.total,
      answered: s.answered,
      durationSeconds: s.durationSeconds,
      completedAt: s.completedAt,
    });
  }
  items.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  return items.slice(0, Math.max(0, limit));
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}
