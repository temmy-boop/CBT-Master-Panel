import { describe, expect, it } from 'vitest';
import { DEMO_EXAMS } from '@/data/demoExams';
import {
  DEMO_CATEGORY_BY_KIND,
  allDemoPracticeQuestions,
  buildPracticeSet,
  buildRecentPractice,
  collectMissedQuestionStats,
  computeLearningAnalytics,
  computeStudyStreaks,
  formatDurationShort,
  practiceFilterOptions,
} from '@/lib/learningEngine';
import type { BookmarkRecord, DemoAttemptRecord, LearningSessionRecord } from '@/lib/studyStore';

const firstExam = DEMO_EXAMS[0]!;
const firstQ = firstExam.questions[0]!;
const secondQ = firstExam.questions[1]!;
const thirdQ = firstExam.questions[2]!;

function keyOf(examId: string, questionId: string): string {
  return `${examId}:${questionId}`;
}

function demoAttempt(overrides: Partial<DemoAttemptRecord> = {}): DemoAttemptRecord {
  return {
    id: `demo-${Math.random().toString(36).slice(2)}`,
    examId: firstExam.id,
    title: firstExam.title,
    category: DEMO_CATEGORY_BY_KIND[firstExam.kind] ?? 'GENERIC',
    subject: firstExam.subject,
    score: firstExam.questions.length - 1,
    total: firstExam.questions.length,
    answered: firstExam.questions.length,
    completedAt: '2026-12-30T10:00:00.000Z',
    wrongQuestionIds: [firstQ.id],
    ...overrides,
  };
}

function learningSession(overrides: Partial<LearningSessionRecord> = {}): LearningSessionRecord {
  return {
    id: `learn-${Math.random().toString(36).slice(2)}`,
    mode: 'random',
    title: 'Test learning session',
    category: 'MIXED',
    subject: null,
    score: 1,
    total: 1,
    answered: 1,
    durationSeconds: 45,
    completedAt: '2026-12-31T10:00:00.000Z',
    questionKeys: [keyOf(firstExam.id, firstQ.id)],
    wrongKeys: [],
    skippedKeys: [],
    ...overrides,
  };
}

function bookmarkFor(qid: string, overrides: Partial<BookmarkRecord> = {}): BookmarkRecord {
  const q = firstExam.questions.find((item) => item.id === qid);
  return {
    key: keyOf(firstExam.id, qid),
    examId: firstExam.id,
    questionId: qid,
    text: q?.text ?? 'Stale bookmark text',
    options: q ? [...q.options] : [],
    correctOption: q?.answer ?? 0,
    category: DEMO_CATEGORY_BY_KIND[firstExam.kind] ?? 'GENERIC',
    subject: firstExam.subject,
    savedAt: '2026-12-30T09:00:00.000Z',
    ...overrides,
  };
}

describe('learningEngine demo source & filters', () => {
  it('indexes every DEMO_EXAMS question under a unique canonical key with exact answer index', () => {
    const all = allDemoPracticeQuestions();
    const expectedCount = DEMO_EXAMS.reduce((sum, e) => sum + e.questions.length, 0);
    expect(all.length).toBe(expectedCount);
    expect(new Set(all.map((q) => q.key)).size).toBe(expectedCount);

    const waecExam = DEMO_EXAMS[0]!;
    const firstAll = all[0]!;
    expect(firstAll.examId).toBe(waecExam.id);
    expect(firstAll.options).toEqual(waecExam.questions[0]!.options);
    expect(firstAll.correctOption).toBe(waecExam.questions[0]!.answer);
    expect(firstAll.category).toBe(DEMO_CATEGORY_BY_KIND[waecExam.kind]);
  });

  it('exposes non-empty dynamic category and subject filter options', () => {
    const opts = practiceFilterOptions();
    expect(opts.categories.length).toBeGreaterThan(0);
    expect(opts.subjects.length).toBeGreaterThan(0);
    expect(opts.categories.every((c) => c.code && c.label)).toBe(true);
  });
});

describe('collectMissedQuestionStats', () => {
  it('marks a missed question unresolved, then resolved after a later correct Learning Mode answer', () => {
    const attempt = demoAttempt();
    const first = collectMissedQuestionStats([attempt], []);
    expect(first.unresolved.map((e) => e.question.questionId)).toEqual([firstQ.id]);
    expect(first.resolved).toHaveLength(0);
    expect(first.totalMissEvents).toBe(1);

    const second = collectMissedQuestionStats(
      [attempt],
      [
        learningSession({
          questionKeys: [keyOf(firstExam.id, firstQ.id)],
          wrongKeys: [],
          skippedKeys: [],
          completedAt: '2026-12-31T12:00:00.000Z',
        }),
      ],
    );
    expect(second.unresolved).toHaveLength(0);
    expect(second.resolved.map((e) => e.question.questionId)).toEqual([firstQ.id]);
  });

  it('treats a later skip as still unresolved rather than mastered', () => {
    const k = keyOf(firstExam.id, firstQ.id);
    const stats = collectMissedQuestionStats(
      [demoAttempt({ completedAt: '2026-12-28T10:00:00.000Z' })],
      [
        learningSession({ completedAt: '2026-12-29T10:00:00.000Z', wrongKeys: [], skippedKeys: [] }),
        learningSession({
          id: 'later-skip',
          completedAt: '2026-12-30T10:00:00.000Z',
          questionKeys: [k],
          wrongKeys: [],
          skippedKeys: [k],
        }),
      ],
    );
    expect(stats.unresolved.map((e) => e.question.key)).toEqual([k]);
    expect(stats.resolved).toHaveLength(0);
  });

  it('does not invent correct outcomes for legacy partial attempts with narrow wrongQuestionIds', () => {
    // Only 2 answered, score 2, wrongQuestionIds empty -> remaining 48 outcomes unknown, not correct.
    const narrow = demoAttempt({
      score: 2,
      answered: 2,
      wrongQuestionIds: [],
      total: firstExam.questions.length,
    });
    expect(collectMissedQuestionStats([narrow], [])).toEqual({
      unresolved: [],
      resolved: [],
      totalMissEvents: 0,
    });
  });

  it('recognizes real partial demo runs whose wrongQuestionIds cover wrong AND skipped questions', () => {
    const total = firstExam.questions.length;
    const allNonFirstIds = firstExam.questions.slice(1).map((q) => q.id);
    // Answered 1 (correct), skipped 49 -> wrongQuestionIds lists the 49 non-correct questions.
    const partial = demoAttempt({
      score: 1,
      answered: 1,
      total,
      wrongQuestionIds: allNonFirstIds,
    });
    const retrySet = buildPracticeSet({
      mode: 'retry',
      demoAttempts: [partial],
      count: null,
      shuffleQuestions: false,
    });
    expect(retrySet).toHaveLength(total - 1);
    expect(retrySet.every((item) => item.source.examId === firstExam.id)).toBe(true);
  });
});

describe('buildPracticeSet', () => {
  it('filters subject/exam pools dynamically and caps count without shuffling when disabled', () => {
    const scoped = buildPracticeSet({
      mode: 'subject',
      category: 'WAEC',
      examId: firstExam.id,
      count: 5,
      shuffleQuestions: false,
    });
    expect(scoped).toHaveLength(5);
    expect(scoped.map((i) => i.source.questionId)).toEqual(
      firstExam.questions.slice(0, 5).map((q) => q.id),
    );
  });

  it('shuffles options safely so correctIndex always points at the original correct option text', () => {
    const set = buildPracticeSet({
      mode: 'subject',
      examId: firstExam.id,
      shuffleQuestions: false,
      shuffleOptions: true,
      seed: 'option-seed-42',
      count: null,
    });
    expect(set.length).toBe(firstExam.questions.length);
    for (const item of set) {
      expect(item.options[item.correctIndex]).toBe(item.source.options[item.source.correctOption]);
      expect([...item.options].sort()).toEqual([...item.source.options].sort());
    }
    // Seeded shuffle changes option positions for at least some questions.
    expect(set.some((i) => i.correctIndex !== i.source.correctOption)).toBe(true);

    // Same seed reproduces the exact same option order.
    const again = buildPracticeSet({
      mode: 'subject',
      examId: firstExam.id,
      shuffleQuestions: false,
      shuffleOptions: true,
      seed: 'option-seed-42',
      count: null,
    });
    expect(again.map((i) => i.options)).toEqual(set.map((i) => i.options));
  });

  it('builds bookmark sets from canonical demo data even if stored correctOption was tampered', () => {
    const tampered = bookmarkFor(secondQ.id, { correctOption: 999 });
    const set = buildPracticeSet({
      mode: 'bookmarks',
      bookmarks: [tampered, bookmarkFor(secondQ.id), bookmarkFor('non-existent-q')],
      shuffleQuestions: false,
    });
    expect(set).toHaveLength(1);
    expect(set[0]!.source.questionId).toBe(secondQ.id);
    expect(set[0]!.correctIndex).toBe(secondQ.answer);
    expect(set[0]!.options[set[0]!.correctIndex]).toBe(secondQ.options[secondQ.answer]);
  });

  it('honours customKeys order, removes duplicates and ignores unknown keys', () => {
    const k2 = keyOf(firstExam.id, thirdQ.id);
    const k1 = keyOf(firstExam.id, firstQ.id);
    const set = buildPracticeSet({
      mode: 'custom',
      customKeys: [k2, 'unknown-key', k1, k2],
      shuffleQuestions: true,
      seed: 1,
    });
    expect(set.map((i) => i.source.key)).toEqual([k2, k1]);
  });
});

describe('computeStudyStreaks', () => {
  const now = new Date(2026, 11, 31, 15, 0, 0); // local Dec 31 2026 15:00
  const localIso = (dayOffset: number, hour = 9) =>
    new Date(2026, 11, 31 - dayOffset, hour, 0, 0).toISOString();

  it('returns zero state with null lastActiveDay when there is no activity', () => {
    expect(computeStudyStreaks([], now)).toEqual({
      current: 0,
      longest: 0,
      activeDays: 0,
      lastActiveDay: null,
      practisedToday: false,
    });
  });

  it('keeps a streak alive when last studied yesterday, and counts multiple sessions same day once', () => {
    const s = computeStudyStreaks(
      [localIso(2), localIso(1, 8), localIso(1, 20), localIso(9), localIso(10), localIso(11)],
      now,
    );
    expect(s.current).toBe(2);
    expect(s.longest).toBe(3); // days -11, -10, -9
    expect(s.activeDays).toBe(5);
    expect(s.practisedToday).toBe(false);
  });

  it('extends current streak to today when practised today and reports practisedToday true', () => {
    const s = computeStudyStreaks([localIso(2), localIso(1), localIso(0, 7)], now);
    expect(s.current).toBe(3);
    expect(s.practisedToday).toBe(true);
  });

  it('resets current streak to 0 when neither today nor yesterday had activity', () => {
    const s = computeStudyStreaks([localIso(3), localIso(2)], now);
    expect(s.current).toBe(0);
    expect(s.longest).toBe(2);
  });
});

describe('computeLearningAnalytics', () => {
  const now = new Date(2026, 11, 31, 15, 0, 0);

  it('returns null mean and zero counts (never fabricated %) when there are no sessions', () => {
    const a = computeLearningAnalytics({ demoAttempts: [], learningSessions: [], now });
    expect(a.sessionCount).toBe(0);
    expect(a.meanScorePct).toBeNull();
    expect(a.correctCount).toBe(0);
    expect(a.incorrectCount).toBe(0);
    expect(a.unansweredCount).toBe(0);
    expect(a.bySubject).toEqual([]);
    expect(a.byCategory).toEqual([]);
    expect(a.activity).toHaveLength(14);
    expect(a.activity.every((d) => d.questions === 0)).toBe(true);
  });

  it('computes learning session outcomes from keys (not trust stored score) and separates skipped from wrong', () => {
    const k1 = keyOf(firstExam.id, firstQ.id);
    const k2 = keyOf(firstExam.id, secondQ.id);
    const k3 = keyOf(firstExam.id, thirdQ.id);
    const a = computeLearningAnalytics({
      demoAttempts: [],
      learningSessions: [
        learningSession({
          score: 999, // intentionally bogus stored score — engine must derive from keys
          total: 999,
          questionKeys: [k1, k2, k3],
          wrongKeys: [k2],
          skippedKeys: [k3],
          completedAt: new Date(2026, 11, 31, 9).toISOString(),
        }),
      ],
      now,
    });
    expect(a.sessionCount).toBe(1);
    expect(a.questionsPresented).toBe(3);
    expect(a.questionsAnswered).toBe(2);
    expect(a.correctCount).toBe(1);
    expect(a.incorrectCount).toBe(1);
    expect(a.unansweredCount).toBe(1);
    expect(a.meanScorePct).toBe(33); // 1 of 3 presented
    expect(a.bySubject).toHaveLength(1);
    expect(a.bySubject[0]!.correct).toBe(1);
    expect(a.streak.practisedToday).toBe(true);
  });

  it('applies category, subject and days filters and returns null mean when filter matches nothing', () => {
    const oldIso = new Date(2026, 11, 1, 12).toISOString(); // 30 days ago
    const recentIso = new Date(2026, 11, 31, 12).toISOString();
    const recentExam = DEMO_EXAMS.find((e) => DEMO_CATEGORY_BY_KIND[e.kind] !== (DEMO_CATEGORY_BY_KIND[firstExam.kind]))!;
    const recentQ = recentExam.questions[0]!;

    const sessions: LearningSessionRecord[] = [
      learningSession({
        id: 'old-waec',
        completedAt: oldIso,
        questionKeys: [keyOf(firstExam.id, firstQ.id)],
        wrongKeys: [],
        skippedKeys: [],
      }),
      learningSession({
        id: 'recent-other',
        category: DEMO_CATEGORY_BY_KIND[recentExam.kind] ?? 'GENERIC',
        completedAt: recentIso,
        questionKeys: [keyOf(recentExam.id, recentQ.id)],
        wrongKeys: [keyOf(recentExam.id, recentQ.id)],
        skippedKeys: [],
      }),
    ];

    const last7 = computeLearningAnalytics({ demoAttempts: [], learningSessions: sessions, days: 7, now });
    expect(last7.sessionCount).toBe(1);
    expect(last7.correctCount).toBe(0); // only the wrong recent session is in 7d window
    // Streak is unfiltered by date range (computed from all timestamps).
    expect(last7.streak.activeDays).toBe(2);

    const catFiltered = computeLearningAnalytics({
      demoAttempts: [],
      learningSessions: sessions,
      category: 'DOES_NOT_EXIST_CAT',
      now,
    });
    expect(catFiltered.sessionCount).toBe(0);
    expect(catFiltered.meanScorePct).toBeNull();

    const subjectMatch = computeLearningAnalytics({
      demoAttempts: [],
      learningSessions: sessions,
      subject: recentExam.subject,
      now,
    });
    expect(subjectMatch.sessionCount).toBe(1);
    expect(subjectMatch.correctCount).toBe(0);
    expect(subjectMatch.incorrectCount).toBe(1);
  });

  it('aggregates demo attempts with exact answered/wrong/unanswered and builds recent feed', () => {
    const a = computeLearningAnalytics({
      demoAttempts: [
        demoAttempt({ id: 'd1', score: 40, total: 50, answered: 44, completedAt: '2026-12-31T08:00:00.000Z' }),
      ],
      learningSessions: [],
      now,
    });
    expect(a.correctCount).toBe(40);
    expect(a.incorrectCount).toBe(4);
    expect(a.unansweredCount).toBe(6);
    expect(a.meanScorePct).toBe(80);

    const recent = buildRecentPractice(
      [demoAttempt({ id: 'older', completedAt: '2026-12-30T08:00:00.000Z' })],
      [learningSession({ id: 'newer', completedAt: '2026-12-31T08:00:00.000Z' })],
      1,
    );
    expect(recent).toHaveLength(1);
    expect(recent[0]!.id).toBe('newer');
    expect(recent[0]!.kind).toBe('learning');
  });
});

describe('formatDurationShort', () => {
  it('formats seconds and minutes cleanly', () => {
    expect(formatDurationShort(0)).toBe('0s');
    expect(formatDurationShort(5)).toBe('5s');
    expect(formatDurationShort(65)).toBe('1m 5s');
  });
});
