import { beforeEach, describe, expect, it } from 'vitest';
import {
  appendActivityLog,
  cachePaper,
  loadActivityLog,
  loadCachedPapers,
  mergePaperSources,
  parseCataloguePaper,
  parsePaperRow,
  pruneServerReadableFromCache,
  removeCachedPaper,
  type PaperRecord,
} from '@/lib/questionBankStore';

function makePaper(id: string, title = `Paper ${id}`, extra: Partial<PaperRecord> = {}): PaperRecord {
  return {
    id,
    title,
    subject: 'Mathematics',
    purpose: 'WAEC',
    year: 2025,
    job_opening_id: null,
    class_level: null,
    duration: 30,
    total_marks: 100,
    pass_mark: 50,
    questions: [{ id: `${id}_q1`, text: `Question in ${title}?`, options: ['a', 'b', 'c', 'd'], correctOption: 2 }],
    status: 'Published',
    session_id: null,
    ...extra,
  };
}

describe('parsePaperRow lossless conversion', () => {
  it('preserves unknown question metadata fields and never silently drops malformed questions', () => {
    const parsed = parsePaperRow({
      id: '11111111-1111-1111-1111-111111111111',
      title: 'Test paper',
      purpose: 'JAMB',
      year: 2024,
      duration: 45,
      total_marks: 100,
      status: 'Draft',
      session_id: null,
      questions: [
        { id: 'a', text: 'Good?', options: ['1', '2'], correctOption: 1, topic: 'Maths', customField: 'keep-me' },
        { id: 'a', text: 'Duplicate id question', options: ['x', 'y'], correctOption: 0 },
        { text: 'Missing id and bad correct', options: ['only one'], correctOption: 99 },
        null,
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.questions).toHaveLength(4); // nothing silently dropped
    expect(parsed!.questions[0]?.customField).toBe('keep-me');
    expect(parsed!.questions[0]?.topic).toBe('Maths');
    const ids = parsed!.questions.map((q) => q.id);
    expect(new Set(ids).size).toBe(4); // all ids unique
    expect(parsed!.questions[2]?.correctOption).toBe(0); // safe fallback, question retained
  });

  it('parses catalogue metadata and rejects rows without an id', () => {
    expect(parsePaperRow({ title: 'No id' })).toBeNull();
    const c = parseCataloguePaper({ id: 'p1', title: 'WAEC 2024', category: 'WAEC', questions: 12, year: 2024 });
    expect(c?.questions).toBe(12);
    expect(c?.category).toBe('WAEC');
  });
});

describe('mergePaperSources RLS visibility and overwrite protection', () => {
  it('prioritises server-readable rows, then device copies, then locked catalogue metadata', () => {
    const pServer = makePaper('s1', 'Server visible');
    const pCache = makePaper('c1', 'Device copy', { status: 'Draft' });
    const items = mergePaperSources({
      directExams: [pServer],
      cached: [{ paper: pCache, savedAt: '2026-12-31T10:00:00.000Z' }],
      catalogue: [
        { id: 's1', title: 'Stale catalogue title for s1', subject: null, category: 'WAEC', year: 2025, class_level: null, duration: 30, questions: 99 },
        { id: 'c1', title: 'Catalogue entry for cached paper', subject: null, category: 'WAEC', year: 2025, class_level: null, duration: 30, questions: 1 },
        { id: 'locked1', title: 'RLS locked published paper', subject: 'English', category: 'JAMB', year: 2024, class_level: null, duration: 20, questions: 12 },
      ],
    });

    expect(items).toHaveLength(3);
    expect(items[0]?.origin).toBe('server_readable');
    expect(items[0]?.title).toBe('Server visible');
    expect(items[0]?.questionCount).toBe(1); // not catalogue's 99

    expect(items[1]?.origin).toBe('device_copy');
    expect(items[1]?.editable).toBe(true);
    expect(items[1]?.cachedAt).toBe('2026-12-31T10:00:00.000Z');

    expect(items[2]?.origin).toBe('catalogue_locked');
    expect(items[2]?.editable).toBe(false);
    expect(items[2]?.questionCount).toBe(12);
    expect(items[2]?.paper).toBeUndefined(); // never fabricate an editable paper from locked metadata
  });
});

describe('browser-local cache and activity history', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('caches papers per user, updates existing entries and prunes when server-readable', () => {
    const uid = 'user-1';
    const p1 = makePaper('p1', 'First');
    cachePaper(uid, p1);
    cachePaper(uid, makePaper('p2', 'Second'));
    cachePaper(uid, makePaper('p1', 'First updated'));

    let entries = loadCachedPapers(uid);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.paper.title).toBe('First updated'); // newest first
    expect(loadCachedPapers('other-user')).toHaveLength(0); // user isolation

    entries = pruneServerReadableFromCache(uid, ['p1']);
    expect(entries.map((e) => e.paper.id)).toEqual(['p2']);
    expect(loadCachedPapers(uid)).toHaveLength(1);

    removeCachedPaper(uid, 'p2');
    expect(loadCachedPapers(uid)).toHaveLength(0);
  });

  it('records activity newest-first and recovers gracefully from corrupted localStorage', () => {
    const uid = 'user-log';
    appendActivityLog(uid, { kind: 'import', summary: 'Imported 5 questions' });
    appendActivityLog(uid, { kind: 'save', summary: 'Saved draft' });
    const log = loadActivityLog(uid);
    expect(log).toHaveLength(2);
    expect(log[0]?.summary).toBe('Saved draft');
    expect(log[0]?.id).toBeTruthy();
    expect(log[0]?.at).toBeTruthy();

    window.localStorage.setItem('cbt_qbank_activity_v1_user-log', '{corrupt json');
    expect(loadActivityLog(uid)).toEqual([]);
  });
});
