import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  checkRowCount,
  planImportMerge,
  sheetsFromWorkbookBuffer,
  tabularFromText,
  validateImportFileMeta,
} from '@/lib/questionImportFile';
import { analyzeImportRows, buildInitialMapping, type BankQuestion } from '@/lib/questionBank';

describe('import file guards', () => {
  it('rejects ZIP bundles with an honest storage-stage explanation', () => {
    const msg = validateImportFileMeta({ name: 'waec-bundle.zip', size: 1000 });
    expect(msg).toContain('ZIP');
    expect(msg).toContain('storage');
  });

  it('rejects unknown extensions, empty files and files over 5 MB', () => {
    expect(validateImportFileMeta({ name: 'quiz.pdf', size: 2000 })).toContain('Unsupported file type');
    expect(validateImportFileMeta({ name: 'quiz.csv', size: 0 })).toBe('That file is empty.');
    expect(validateImportFileMeta({ name: 'quiz.xlsx', size: 6 * 1024 * 1024 })).toContain('5 MB');
    expect(validateImportFileMeta({ name: 'quiz.json', size: 2048 })).toBeNull();
  });

  it('enforces the 2,000-row batch guard with explicit opt-in slicing', () => {
    const rows = Array.from({ length: 2100 }, (_, i) => ({ Question: `Q${i}` }));
    const blocked = checkRowCount(rows, false);
    expect(blocked.error).toContain('2,100');
    expect(blocked.rows).toHaveLength(0);

    const sliced = checkRowCount(rows, true);
    expect(sliced.error).toBeNull();
    expect(sliced.sliced).toBe(true);
    expect(sliced.rows).toHaveLength(2000);
  });
});

describe('tabular and workbook parsing', () => {
  it('parses CSV text, TSV text and JSON question payloads into headers and clean rows', () => {
    const csv = tabularFromText('q.csv', 'Question,Option A,Option B,Correct\n"2 + 2?",3,4,B\n');
    expect(csv.headers).toEqual(['Question', 'Option A', 'Option B', 'Correct']);
    expect(csv.rows).toHaveLength(1);
    expect(csv.rows[0]?.Question).toBe('2 + 2?');

    const tsv = tabularFromText('q.tsv', 'Question\tOption A\tOption B\tCorrect\nCapital of Nigeria?\tLagos\tAbuja\tB');
    expect(tsv.rows[0]?.['Option B']).toBe('Abuja');

    const json = tabularFromText('q.json', JSON.stringify({ questions: [{ text: 'Hi there?', options: ['y', 'n'], correctOption: 1 }] }));
    expect(json.rows).toHaveLength(1);
    expect(json.headers).toContain('text');
  });

  it('reads multi-sheet XLSX workbooks with deduplicated headers and blank-row removal', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Question', 'Option A', 'Option B', 'Correct'],
        ['1+1?', '1', '2', 'B'],
        [],
        ['2+2?', '4', '5', 'A'],
      ]),
      'Math',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Question', 'Question', 'Correct'],
        ['Dup header test?', 'alt', 'B'],
      ]),
      'English',
    );
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const sheets = sheetsFromWorkbookBuffer(buf);
    expect(sheets.map((s) => s.name)).toEqual(['Math', 'English']);
    expect(sheets[0]?.rows).toHaveLength(2); // blank row skipped
    expect(sheets[0]?.rows[0]?.Correct).toBe('B');
    expect(sheets[1]?.headers).toEqual(['Question', 'Question (2)', 'Correct']);
  });
});

describe('planImportMerge append safety', () => {
  it('appends only selected non-error rows, assigns collision-free IDs, and keeps provenance/review honest', () => {
    const existing: BankQuestion[] = [
      { id: 'shared-id', text: 'Existing Q', options: ['1', '2'], correctOption: 0 },
    ];
    const rows = [
      { id: 'shared-id', Question: 'New Q 1', 'Option A': 'a', 'Option B': 'b', Correct: 'B' },
      { id: 'shared-id', Question: 'Broken Q', 'Option A': '', 'Option B': '', Correct: 'Z' },
      { id: 'shared-id', Question: 'New Q 2', 'Option A': 'x', 'Option B': 'y', Correct: 'A' },
    ];
    const mapping = buildInitialMapping(['id', 'Question', 'Option A', 'Option B', 'Correct'], rows[0]);
    const analyzed = analyzeImportRows(rows, mapping);
    expect(analyzed[1]?.status).toBe('error');

    // User selects rows 0 and 2, while row 1 has errors and can never be imported.
    const selectedRows = new Set([1, 3]);
    const plan = planImportMerge(
      existing,
      analyzed,
      (r) => selectedRows.has(r.rowNumber) && r.errors.length === 0,
    );
    expect(plan.merged).toHaveLength(3); // 1 existing + 2 imported
    expect(plan.added).toHaveLength(2);
    expect(plan.skippedCount).toBe(1);
    expect(plan.errorCount).toBe(1);
    expect(new Set(plan.merged.map((q) => q.id)).size).toBe(3);
    expect(plan.merged[0]?.text).toBe('Existing Q');
    expect(plan.merged[0]?.correctOption).toBe(0);
    expect(plan.added.every((q) => q.correctOption >= 0)).toBe(true);
    expect(plan.added[0]?.correctOption).toBe(1); // 'B' -> index 1
  });
});

  it('unimportedRowsCsv exports only skipped rows with reasons and original raw cells', async () => {
    const { unimportedRowsCsv } = await import('@/lib/questionImportFile');
    const rows = [
      { Question: 'Valid imported?', 'Option A': '1', 'Option B': '2', Correct: 'A' },
      { Question: 'Bad row?', 'Option A': '', 'Option B': '', Correct: 'Z' },
      { Question: 'Unticked?', 'Option A': 'x', 'Option B': 'y', Correct: 'B' },
    ];
    const mapping = buildInitialMapping(['Question', 'Option A', 'Option B', 'Correct'], rows[0]);
    const analyzed = analyzeImportRows(rows, mapping);
    const csv = unimportedRowsCsv(analyzed, new Set([1]));
    const back = tabularFromText('skip.csv', csv);
    expect(back.rows).toHaveLength(2);
    expect(back.rows.map((r) => r['Skip Reason'])).toEqual(['Validation error', 'Excluded by admin']);
    expect(back.rows[0]?.Question).toBe('Bad row?');
  });
