import { describe, expect, it } from 'vitest';
import {
  analyzeImportRows,
  approveQuestions,
  buildInitialMapping,
  checkPublishReadiness,
  computeGovernanceSummary,
  csvToObjects,
  detectColumnMapping,
  detectDelimiter,
  failedRowsCsv,
  includedQuestions,
  isLicenseCleared,
  parseCorrectOption,
  parseCsvRows,
  parseJsonPayload,
  questionFingerprint,
  rowToQuestion,
  serializeQuestionToRaw,
  templateCsv,
  templateJson,
  toCsv,
  validateBuiltQuestion,
  type BankQuestion,
  type ColumnMapping,
} from '@/lib/questionBank';
import { EXAM_MANAGER_ROLES } from '@/auth/role';

const baseMapping: ColumnMapping = {
  text: 'Question',
  optionA: 'Option A',
  optionB: 'Option B',
  optionC: 'Option C',
  optionD: 'Option D',
  optionE: 'Option E',
  optionF: 'Option F',
  correct: 'Correct',
  topic: 'Topic',
  subtopic: null,
  difficulty: 'Difficulty',
  explanation: 'Explanation',
  paper: null,
  className: null,
  imageUrl: 'Image URL',
  sourceType: 'Source Type',
  sourceName: 'Source Name',
  sourceReference: null,
  licenseStatus: 'License Status',
};

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    Question: 'If 3 books cost ₦1,200, what is the cost of 5 books?',
    'Option A': '₦1,500',
    'Option B': '₦2,000',
    'Option C': '₦2,400',
    'Option D': '₦3,000',
    Correct: 'B',
    Topic: 'Proportion',
    Difficulty: 'medium',
    Explanation: 'One book is ₦400, so five books cost ₦2,000.',
    'Source Type': 'original_platform',
    'License Status': 'not_required_original',
    'Image URL': '',
    ...overrides,
  };
}

describe('EXAM_MANAGER_ROLES', () => {
  it('matches the server-side admin_save_exam staff requirement exactly', () => {
    expect([...EXAM_MANAGER_ROLES].sort()).toEqual(['ADMIN', 'EXAM_OFFICER', 'SUPER_ADMIN']);
    expect(EXAM_MANAGER_ROLES).not.toContain('REGISTRAR');
    expect(EXAM_MANAGER_ROLES).not.toContain('FINANCE');
  });
});

describe('CSV parsing and serialisation', () => {
  it('handles RFC 4180 quotes, escaped quotes, embedded newlines, CRLF and BOM', () => {
    const csv = '\uFEFFQuestion,Option A,Option B,Correct\r\n"Solve: ""x + y"", and\nfinish",10,20,A\r\n"Plain, with comma",1,2,B\r\n';
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(3);
    expect(rows[1]?.[0]).toBe('Solve: "x + y", and\nfinish');
    const { headers, rows: objs } = csvToObjects(csv);
    expect(headers).toEqual(['Question', 'Option A', 'Option B', 'Correct']);
    expect(objs).toHaveLength(2);
    expect(objs[0]?.Question).toBe('Solve: "x + y", and\nfinish');
  });

  it('detects semicolon and tab delimiters when commas are absent', () => {
    expect(detectDelimiter('Question;Option A;Option B')).toBe(';');
    expect(detectDelimiter('Question\tOption A\tOption B')).toBe('\t');
    expect(detectDelimiter('Question,Option A;still one field')).toBe(',');
  });

  it('round-trips special characters, naira signs and quotes through toCsv -> csvToObjects', () => {
    const original = [
      { q: 'What is "profit"?, explain\nbriefly', a: '₦1,200.50', b: '  padded  ' },
    ];
    const csv = toCsv(original, ['q', 'a', 'b']);
    const back = csvToObjects(csv);
    expect(back.rows[0]).toEqual({ q: 'What is "profit"?, explain\nbriefly', a: '₦1,200.50', b: 'padded' });
  });

  it('deduplicates repeated header names without losing columns', () => {
    const { headers, rows } = csvToObjects('Question,Question\nFirst,Second');
    expect(headers).toEqual(['Question', 'Question_2']);
    expect(rows[0]).toEqual({ Question: 'First', Question_2: 'Second' });
  });
});

describe('column mapping', () => {
  it('maps common header aliases without collisions', () => {
    const m = detectColumnMapping(['Prompt', 'Choice 1', 'Choice 2', 'Choice 3', 'Choice 4', 'Answer', 'Topic']);
    expect(m.text).toBe('Prompt');
    expect(m.optionA).toBe('Choice 1');
    expect(m.optionD).toBe('Choice 4');
    expect(m.correct).toBe('Answer');
    expect(m.topic).toBe('Topic');
  });

  it('recognises native JSON text/options/correctOption structure', () => {
    const sample = { text: 'Sample?', options: ['a', 'b'], correctOption: 0, topic: 'Basics' };
    const m = buildInitialMapping(Object.keys(sample), sample);
    expect(m.text).toBe('text');
    expect(m.optionA).toBeNull();
    expect(m.correct).toBeNull();
    const res = rowToQuestion(sample, m);
    expect(res.errors).toEqual([]);
    expect(res.question.correctOption).toBe(0);
  });
});

describe('parseCorrectOption', () => {
  const opts = ['Red', 'Green', 'Blue', 'Yellow'];
  it('parses letters, option prefixes and 1-based numbers', () => {
    expect(parseCorrectOption('A', opts).index).toBe(0);
    expect(parseCorrectOption('d', opts).index).toBe(3);
    expect(parseCorrectOption('Option C', opts).index).toBe(2);
    expect(parseCorrectOption('B.', opts).index).toBe(1);
    expect(parseCorrectOption('2', opts).index).toBe(1);
    expect(parseCorrectOption('0', opts).index).toBe(0);
    expect(parseCorrectOption('Green', opts).index).toBe(1);
  });

  it('handles explicit zero-based numeric mode for native JSON', () => {
    expect(parseCorrectOption(0, opts, { zeroBasedNumeric: true }).index).toBe(0);
    expect(parseCorrectOption(3, opts, { zeroBasedNumeric: true }).index).toBe(3);
    expect(parseCorrectOption(4, opts, { zeroBasedNumeric: true }).index).toBeNull();
  });

  it('rejects out-of-range and ambiguous answers', () => {
    expect(parseCorrectOption('E', opts).index).toBeNull();
    expect(parseCorrectOption(5, opts).index).toBeNull();
    expect(parseCorrectOption('', opts).index).toBeNull();
    expect(parseCorrectOption('Red', ['Red', 'red', 'Blue']).index).toBeNull();
  });
});

describe('row validation and provenance governance', () => {
  it('produces clean valid questions from well-formed rows', () => {
    const { question, errors } = rowToQuestion(makeRow(), baseMapping);
    expect(errors).toEqual([]);
    expect(question.correctOption).toBe(1);
    expect(question.verificationStatus).toBe('pending_review');
    expect(question.sourceType).toBe('original_platform');
  });

  it('rejects interior empty option slots, short questions, bad URLs and bad image protocols', () => {
    const res = rowToQuestion(
      makeRow({ Question: 'Hi', 'Option B': '', 'Option C': 'Later', 'Image URL': 'ftp://files/img.png' }),
      baseMapping,
    );
    expect(res.errors.join(' ')).toContain('Option B is empty');
    expect(res.errors.join(' ')).toContain('minimum 3 characters');
    expect(res.errors.join(' ')).toContain('http:// or https://');
  });

  it('supports True/False 2-option questions with a warning', () => {
    const row = makeRow({ 'Option C': '', 'Option D': '', Correct: 'A' });
    const res = rowToQuestion(row, baseMapping);
    expect(res.errors).toEqual([]);
    expect(res.question.options).toHaveLength(2);
    expect(res.question.format).toBe('true_false');
    expect(res.warnings.some((w) => w.includes('True/False'))).toBe(true);
  });

  it('never trusts a file claiming verified status and forces pending_review', () => {
    const res = rowToQuestion(makeRow({ verificationStatus: 'verified' }), baseMapping);
    expect(res.question.verificationStatus).toBe('pending_review');
    expect(res.warnings.some((w) => w.includes('File claimed "verified"'))).toBe(true);
  });

  it('never marks licensed past questions as licence-cleared without a licence and blocks publishing', () => {
    const unlicensed: BankQuestion = {
      id: 'q1',
      text: 'Claimed historical question',
      options: ['a', 'b', 'c', 'd'],
      correctOption: 0,
      sourceType: 'licensed_past_question',
      licenseStatus: 'unverified',
      verificationStatus: 'verified',
      reviewer: 'Test Reviewer',
    };
    expect(isLicenseCleared(unlicensed)).toBe(false);
    const readiness = checkPublishReadiness([unlicensed]);
    expect(readiness.ok).toBe(false);
    expect(readiness.licenseBlockedCount).toBe(1);

    const licensed = { ...unlicensed, licenseStatus: 'licensed' as const, sourceName: 'Exam Body Licence 2026' };
    expect(isLicenseCleared(licensed)).toBe(true);
    expect(checkPublishReadiness([licensed]).ok).toBe(true);
  });

  it('blocks AI-assisted drafts from publishing until human review, and legacy items are advisory only', () => {
    const aiDraft: BankQuestion = {
      id: 'ai1',
      text: 'AI drafted question',
      options: ['a', 'b', 'c', 'd'],
      correctOption: 1,
      sourceType: 'ai_assisted_draft',
      licenseStatus: 'not_required_original',
      verificationStatus: 'pending_review',
    };
    const legacy: BankQuestion = { id: 'l1', text: 'Old question', options: ['a', 'b'], correctOption: 0 };
    expect(checkPublishReadiness([aiDraft]).ok).toBe(false);
    expect(checkPublishReadiness([legacy]).ok).toBe(true);
    expect(checkPublishReadiness([legacy]).legacyCount).toBe(1);

    const approved = approveQuestions([aiDraft], new Set(['ai1']), 'Mrs. Adeyemi');
    expect(approved[0]?.verificationStatus).toBe('verified');
    expect(approved[0]?.reviewer).toBe('Mrs. Adeyemi');
    expect(approved[0]?.sourceType).toBe('ai_assisted_draft');
    expect(checkPublishReadiness(approved).ok).toBe(true);
  });

  it('warns when original platform text claims past-question wording, never relabelling it', () => {
    const res = rowToQuestion(makeRow({ Question: 'WAEC 2019 past question: what is 2+2?' }), baseMapping);
    expect(res.question.sourceType).toBe('original_platform');
    expect(res.warnings.some((w) => w.includes('past question'))).toBe(true);
  });

  it('warns when licence is not required for original/teacher content and rejects licence for unverified sources', () => {
    expect(isLicenseCleared({ ...makeQuestion(), sourceType: 'teacher_contributed', licenseStatus: 'not_required_original' })).toBe(true);
    expect(isLicenseCleared({ ...makeQuestion(), sourceType: 'official_sample', licenseStatus: 'not_required_original' })).toBe(false);
  });

  it('does not invent provenance on legacy questions when approving', () => {
    const legacy: BankQuestion = { id: 'leg', text: 'Legacy question', options: ['x', 'y'], correctOption: 1 };
    const [out] = approveQuestions([legacy], new Set(['leg']), 'Admin Reviewer');
    expect(out?.sourceType).toBeUndefined();
    expect(out?.verificationStatus).toBe('verified');
    expect(() => approveQuestions([legacy], new Set(['leg']), '   ')).toThrow(/reviewer name/i);
  });
});

function makeQuestion(): BankQuestion {
  return { id: 'q', text: 'Question text', options: ['a', 'b', 'c', 'd'], correctOption: 0 };
}

describe('duplicates, batch analysis and row corrections', () => {
  it('flags in-file and existing-paper duplicates and excludes them by default', () => {
    const existingQ = rowToQuestion(makeRow(), baseMapping).question;
    const rows = [
      makeRow(),
      makeRow({ Question: 'If 3 books cost ₦1,200 — what is the cost of 5 books?!' }),
      makeRow({ Question: 'Completely different question about photosynthesis', Topic: 'Biology' }),
    ];

    const againstExisting = analyzeImportRows(rows, baseMapping, {
      existingQuestions: [{ question: existingQ, examTitle: '__same_exam__' }],
    });
    expect(againstExisting[0]?.status).toBe('duplicate');
    expect(againstExisting[0]?.included).toBe(false);
    expect(againstExisting[0]?.duplicateSource).toBe('Existing question in target paper');
    expect(againstExisting[1]?.isDuplicate).toBe(true);
    expect(againstExisting[2]?.isDuplicate).toBe(false);
    expect(includedQuestions(againstExisting)).toHaveLength(1);

    const inFileOnly = analyzeImportRows(rows.slice(0, 2), baseMapping);
    expect(inFileOnly[0]?.isDuplicate).toBe(false);
    expect(inFileOnly[1]?.isDuplicate).toBe(true);
    expect(inFileOnly[1]?.duplicateSource).toBe('Row 1 in this file');
    expect(inFileOnly[1]?.included).toBe(false);

    const withDupes = analyzeImportRows(rows, baseMapping, { includeDuplicates: true });
    expect(includedQuestions(withDupes)).toHaveLength(3);
  });

  it('warns on identical stems with differing options without hiding them as duplicates', () => {
    const rows = [
      makeRow(),
      makeRow({ 'Option A': '₦500', 'Option B': '₦600' }),
    ];
    const analyzed = analyzeImportRows(rows, baseMapping);
    expect(analyzed[1]?.isDuplicate).toBe(false);
    expect(analyzed[1]?.warnings.some((w) => w.includes('Same question wording as row 1'))).toBe(true);
  });

  it('ensures unique question ids in includedQuestions', () => {
    const rows = [makeRow(), makeRow({ Question: 'Unique second question?' })];
    if (rows[0]) Object.assign(rows[0], { id: 'same-id' });
    if (rows[1]) Object.assign(rows[1], { id: 'same-id' });
    const included = includedQuestions(analyzeImportRows(rows, baseMapping));
    expect(included).toHaveLength(2);
    expect(included[0]?.id).not.toBe(included[1]?.id);
  });

  it('round-trips corrected error rows back through validation cleanly', () => {
    const broken = makeRow({ 'Option B': '', Correct: 'Z' });
    const firstPass = analyzeImportRows([broken], baseMapping);
    expect(firstPass[0]?.status).toBe('error');

    const fixed = serializeQuestionToRaw(
      {
        ...firstPass[0]!.question,
        options: ['₦1,500', '₦2,000', '₦2,400', '₦3,000'],
        correctOption: 1,
      },
      baseMapping,
    );
    const secondPass = analyzeImportRows([fixed], baseMapping);
    expect(secondPass[0]?.errors).toEqual([]);
    expect(secondPass[0]?.question.correctOption).toBe(1);
    expect(secondPass[0]?.question.options[1]).toBe('₦2,000');
  });

  it('exports failed and duplicate rows to CSV with error details', () => {
    const analyzed = analyzeImportRows(
      [makeRow({ Correct: 'Z' }), makeRow()],
      baseMapping,
    );
    const csv = failedRowsCsv(analyzed, baseMapping);
    const { rows } = csvToObjects(csv);
    expect(rows).toHaveLength(2);
    expect(String(rows[0]?.['Import Errors'])).toContain('not a valid option');
    expect(String(rows[1]?.['Import Warnings'])).toContain('Duplicate');
  });
});

describe('JSON payloads, summaries and templates', () => {
  it('parses JSON arrays and {questions: []} wrappers and rejects malformed payloads', () => {
    expect(parseJsonPayload('[{"text":"Q1?","options":["a","b"],"correctOption":1}]').rows).toHaveLength(1);
    expect(parseJsonPayload('{"questions":[{"text":"Q2?"}]}').rows).toHaveLength(1);
    expect(() => parseJsonPayload('{"nope": 1}')).toThrow(/questions/i);
    expect(() => parseJsonPayload('[broken')).toThrow(/could not be parsed/i);
    expect(() => parseJsonPayload('["not an object"]')).toThrow(/object/i);
  });

  it('ships CSV and JSON templates that import with zero errors and verified sample keys', () => {
    const csvData = csvToObjects(templateCsv());
    const csvAnalyzed = analyzeImportRows(csvData.rows, buildInitialMapping(csvData.headers, csvData.rows[0]));
    expect(csvAnalyzed).toHaveLength(2);
    expect(csvAnalyzed.every((r) => r.errors.length === 0)).toBe(true);
    expect(csvAnalyzed[0]?.question.options[csvAnalyzed[0]?.question.correctOption ?? -1]).toBe('₦100');
    expect(csvAnalyzed[1]?.question.options[csvAnalyzed[1]?.question.correctOption ?? -1]).toBe('Quick');

    const jsonData = parseJsonPayload(templateJson());
    const jsonAnalyzed = analyzeImportRows(
      jsonData.rows,
      buildInitialMapping(jsonData.headers, jsonData.rows[0]),
    );
    expect(jsonAnalyzed.every((r) => r.errors.length === 0)).toBe(true);
    expect(jsonAnalyzed[0]?.question.correctOption).toBe(1);
    expect(questionFingerprint('Hello, World!', ['A', 'B'])).toBe(questionFingerprint('hello world', ['a', 'b']));
  });

  it('summarises governance counts and validates built questions directly', () => {
    const qs: BankQuestion[] = [
      { ...makeQuestion(), id: '1', topic: 'Algebra', sourceType: 'original_platform', verificationStatus: 'verified', reviewer: 'R', difficulty: 'easy' },
      { ...makeQuestion(), id: '2', topic: 'Algebra', sourceType: 'ai_assisted_draft', verificationStatus: 'pending_review', difficulty: 'hard' },
      { ...makeQuestion(), id: '3', text: '  ', options: ['', 'b'], correctOption: 5 },
    ];
    const summary = computeGovernanceSummary(qs);
    expect(summary.total).toBe(3);
    expect(summary.verified).toBe(1);
    expect(summary.aiDrafts).toBe(1);
    expect(summary.pendingApproval).toBe(1);
    expect(summary.topTopics[0]).toEqual({ topic: 'Algebra', count: 2 });
    expect(validateBuiltQuestion(qs[2]!).errors.length).toBeGreaterThan(0);
  });
});

describe('wizard in-memory review stamps and patches', () => {
  it('ignores reviewer/verified fields inside uploaded rows unless reviewStamps are supplied by UI', () => {
    const sneaky = makeRow({ reviewer: 'Hacker', verificationStatus: 'verified', reviewDate: '2020-01-01' });
    const plain = analyzeImportRows([sneaky], baseMapping);
    expect(plain[0]?.question.verificationStatus).toBe('pending_review');

    const patched = analyzeImportRows([sneaky], baseMapping, {
      questionPatches: { 1: { topic: 'Algebra', sourceType: 'original_platform', licenseStatus: 'not_required_original' } },
      reviewStamps: { 1: { reviewer: 'Mrs. Real Reviewer', reviewDate: '2026-12-31T00:00:00.000Z' } },
    });
    expect(patched[0]?.question.topic).toBe('Algebra');
    expect(patched[0]?.question.verificationStatus).toBe('verified');
    expect(patched[0]?.question.reviewer).toBe('Mrs. Real Reviewer');
  });
});

describe('structural row patches and ID-safe merge', () => {
  it('lets a full structural patch clear a previous correct-answer parse error', () => {
    const broken = makeRow({ Correct: 'Z' });
    const pass1 = analyzeImportRows([broken], baseMapping);
    expect(pass1[0]?.errors.length).toBeGreaterThan(0);

    const pass2 = analyzeImportRows([broken], baseMapping, {
      questionPatches: { 1: { text: broken.Question, options: [broken['Option A'], broken['Option B'], broken['Option C'], broken['Option D']], correctOption: 1 } },
    });
    expect(pass2[0]?.errors).toEqual([]);
    expect(pass2[0]?.question.correctOption).toBe(1);
  });

  it('mergeQuestionsUnique never overwrites existing question ids on append', async () => {
    const { mergeQuestionsUnique } = await import('@/lib/questionBank');
    const existing = [makeQuestion()];
    existing[0]!.id = 'dup-id';
    const incoming = [{ ...makeQuestion(), id: 'dup-id', text: 'Incoming one' }, { ...makeQuestion(), id: 'dup-id', text: 'Incoming two' }];
    const merged = mergeQuestionsUnique(existing, incoming);
    expect(merged).toHaveLength(3);
    expect(merged[0]?.text).toBe('Question text');
    expect(new Set(merged.map((q) => q.id)).size).toBe(3);
  });
});

describe('cross-paper copy planning', () => {
  it('assigns fresh IDs, skips target duplicates by default, and preserves provenance', async () => {
    const { planCrossPaperCopy } = await import('@/lib/questionBank');
    const selected = [
      { ...makeQuestion(), id: 'same-id-1', sourceType: 'original_platform' as const, verificationStatus: 'verified' as const, reviewer: 'Mrs. A', topic: 'Algebra' },
      { ...makeQuestion(), id: 'same-id-2' }, // duplicate fingerprint of first
    ];
    const plan = planCrossPaperCopy([], selected);
    expect(plan.copied).toHaveLength(1);
    expect(plan.skippedDuplicateCount).toBe(1);
    expect(plan.copied[0]?.id).not.toBe('same-id-1');
    expect(plan.copied[0]?.sourceType).toBe('original_platform');
    expect(plan.copied[0]?.reviewer).toBe('Mrs. A');
    expect(plan.copied[0]?.topic).toBe('Algebra');

    const withDupes = planCrossPaperCopy([], selected, { allowDuplicates: true });
    expect(withDupes.copied).toHaveLength(2);
    expect(new Set(withDupes.copied.map((q) => q.id)).size).toBe(2);
  });
});

describe('serializeQuestionToRaw round-trips', () => {
  it('preserves a 5th option added into an unmapped column slot after binding its fallback key', async () => {
    const { serializeQuestionToRaw, rowToQuestion } = await import('@/lib/questionBank');
    const mapping = buildInitialMapping(['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct']);
    const edited = {
      ...makeQuestion(),
      text: 'How many states are in Nigeria?',
      options: ['12', '24', '30', '36', '37'],
      correctOption: 4,
    };
    const raw = serializeQuestionToRaw(edited, mapping);
    expect(raw.optionE).toBe('37');
    // Simulate the wizard auto-binding fallback keys written by the editor.
    const rebound = { ...mapping, optionE: 'optionE' };
    const back = rowToQuestion({ ...raw }, rebound);
    expect(back.errors).toEqual([]);
    expect(back.question.options).toEqual(['12', '24', '30', '36', '37']);
    expect(back.question.correctOption).toBe(4);
  });

  it('round-trips native JSON options array and zero-based numeric correctOption', async () => {
    const { serializeQuestionToRaw, rowToQuestion } = await import('@/lib/questionBank');
    const sample = { text: 'Native question?', options: ['one', 'two', 'three'], correctOption: 2 };
    const mapping = buildInitialMapping(['text', 'options', 'correctOption'], sample);
    expect(mapping.correct).toBeNull();
    const edited = {
      ...makeQuestion(),
      text: 'Native edited question?',
      options: ['alpha', 'beta', 'gamma'],
      correctOption: 0,
    };
    const raw = { ...sample, ...serializeQuestionToRaw(edited, mapping) };
    const back = rowToQuestion(raw, mapping);
    expect(back.errors).toEqual([]);
    expect(back.question.options).toEqual(['alpha', 'beta', 'gamma']);
    expect(back.question.correctOption).toBe(0);
  });

  it('round-trips a mapped column literally named correctOption using letters without zero-based misread', async () => {
    const { serializeQuestionToRaw, rowToQuestion } = await import('@/lib/questionBank');
    const mapping = { ...buildInitialMapping(['Question', 'Option A', 'Option B', 'correctOption']), correct: 'correctOption' };
    const edited = { ...makeQuestion(), options: ['first', 'second', 'third'], correctOption: 2 };
    const raw = serializeQuestionToRaw(edited, mapping);
    expect(raw.optionC).toBe('third');
    const back = rowToQuestion(raw, { ...mapping, optionC: 'optionC' });
    expect(back.errors).toEqual([]);
    expect(back.question.correctOption).toBe(2);
  });
});
