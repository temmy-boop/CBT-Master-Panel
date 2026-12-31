import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import type { FlashTone } from '@/components/ui/Flash';
import {
  LICENSE_STATUS_OPTIONS,
  MAX_FILE_BYTES,
  SOURCE_TYPE_OPTIONS,
  TARGET_FIELDS,
  analyzeImportRows,
  buildInitialMapping,
  checkPublishReadiness,
  downloadBlob,
  importReportCsv,
  isLicenseCleared,
  serializeQuestionToRaw,
  templateCsv,
  templateJson,
  type BankQuestion,
  type ColumnMapping,
  type LicenseStatus,
  type SourceType,
  type TargetField,
} from '@/lib/questionBank';
import {
  checkRowCount,
  planImportMerge,
  sheetsFromWorkbookBuffer,
  tabularFromText,
  unimportedRowsCsv,
  validateImportFileMeta,
  type ImportSheetData,
} from '@/lib/questionImportFile';
import { type PaperRecord, type PaperViewItem } from '@/lib/questionBankStore';
import {
  BANK_PURPOSE_OPTIONS,
  buildAdminSaveExamPayload,
  categoryDisplayLabel,
  downloadQuestionsCsv,
  downloadXlsxTemplate,
  emptyPaperForm,
  paperToForm,
  questionSourceTone,
  sourceLabel,
  validatePaperForm,
  type PaperFormState,
} from './shared';
import { QuestionEditorModal } from './QuestionEditorModal';

const SELECT_CLASS =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

const STEPS = [
  { n: 1, label: 'Upload & target' },
  { n: 2, label: 'Column mapping' },
  { n: 3, label: 'Preview & fix' },
  { n: 4, label: 'Review & approve' },
  { n: 5, label: 'Receipt & export' },
] as const;

interface ImportReceipt {
  paperId: string;
  paperTitle: string;
  requestedStatus: string;
  savedStatus: string;
  autoDrafted: boolean;
  addedCount: number;
  existingCountBefore: number;
  totalAfter: number;
  skippedCount: number;
  errorCount: number;
  duplicateAddedCount: number;
  targetMode: 'new' | 'existing';
  reportCsv: string;
  unimportedCsv: string;
  addedQuestions: BankQuestion[];
  warnings: string[];
}

export function ImportWizard({
  papers,
  defaultReviewer,
  onSaveExam,
  onOpenPaper,
  onNotify,
}: {
  papers: PaperViewItem[];
  defaultReviewer: string;
  onSaveExam: (
    payload: Record<string, unknown>,
    meta: { kind: 'import' | 'save'; summary: string; detail?: string },
  ) => Promise<PaperRecord>;
  onOpenPaper: (paperId: string) => void;
  onNotify: (tone: FlashTone, text: string) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<ImportSheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [allowSlice, setAllowSlice] = useState(false);
  const [rowCountBlocked, setRowCountBlocked] = useState<string | null>(null);

  const [mapping, setMapping] = useState<ColumnMapping>(() => buildInitialMapping([]));
  const [defaultSourceType, setDefaultSourceType] = useState<SourceType>('original_platform');
  const [includeDuplicates, setIncludeDuplicates] = useState(false);

  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [newPaper, setNewPaper] = useState<PaperFormState>(() =>
    emptyPaperForm({ year: '', duration: '30', purpose: 'PRACTICE' }),
  );
  const [targetKey, setTargetKey] = useState<string>('');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // Row-level UI state keyed by 1-based data row number.
  const [includeOverrides, setIncludeOverrides] = useState<Record<number, boolean>>({});
  const [patches, setPatches] = useState<Record<number, Partial<BankQuestion>>>({});
  const [reviewStamps, setReviewStamps] = useState<Record<number, { reviewer: string; reviewDate: string }>>({});

  // Step 3 & 4 view state.
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'warning' | 'duplicate' | 'error'>('all');
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [fixingRow, setFixingRow] = useState<{ rowNumber: number; question: BankQuestion } | null>(null);

  // Step 4 governance state.
  const [reviewer, setReviewer] = useState(defaultReviewer);
  const [bulkChecked, setBulkChecked] = useState<Set<number>>(new Set());
  const [bulkSource, setBulkSource] = useState<SourceType | ''>('');
  const [bulkLicense, setBulkLicense] = useState<LicenseStatus | ''>('');
  const [desiredStatus, setDesiredStatus] = useState<'Draft' | 'Published'>('Draft');
  const [saving, setSaving] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const editableTargets = useMemo(
    () =>
      papers.filter(
        (p) => p.editable && p.paper && p.paper.purpose !== 'ADMISSION' && p.paper.purpose !== 'RECRUITMENT',
      ),
    [papers],
  );

  const targetItem = useMemo(
    () => editableTargets.find((p) => p.key === targetKey) ?? null,
    [editableTargets, targetKey],
  );
  const targetPaper = targetItem?.paper ?? null;

  const currentSheet = sheets[activeSheet] ?? null;
  const sheetRows = useMemo(() => {
    if (!currentSheet) return [];
    return checkRowCount(currentSheet.rows, allowSlice).rows;
  }, [currentSheet, allowSlice]);

  const existingQuestionsForTarget = useMemo(() => {
    if (targetMode !== 'existing' || !targetPaper) return [];
    return targetPaper.questions.map((q) => ({ question: q, examTitle: '__same_exam__' }));
  }, [targetMode, targetPaper]);

  const analyzed = useMemo(() => {
    return analyzeImportRows(sheetRows, mapping, {
      defaultSourceType,
      includeDuplicates,
      existingQuestions: existingQuestionsForTarget,
      questionPatches: patches,
      reviewStamps,
    });
  }, [sheetRows, mapping, defaultSourceType, includeDuplicates, existingQuestionsForTarget, patches, reviewStamps]);

  const isRowIncluded = useCallback(
    (r: (typeof analyzed)[number]): boolean => {
      if (r.errors.length > 0) return false;
      return includeOverrides[r.rowNumber] ?? r.included;
    },
    [includeOverrides],
  );

  const includedRowNumbers = useMemo(
    () => new Set(analyzed.filter((r) => isRowIncluded(r)).map((r) => r.rowNumber)),
    [analyzed, isRowIncluded],
  );

  const plan = useMemo(
    () => planImportMerge(targetMode === 'existing' ? targetPaper?.questions ?? [] : [], analyzed, isRowIncluded),
    [targetMode, targetPaper, analyzed, isRowIncluded],
  );

  const targetReadiness = useMemo(() => checkPublishReadiness(plan.merged), [plan.merged]);
  const batchReadiness = useMemo(() => checkPublishReadiness(plan.added), [plan.added]);
  const effectiveStatus: 'Draft' | 'Published' =
    desiredStatus === 'Published' && targetReadiness.ok && plan.merged.length > 0 ? 'Published' : 'Draft';
  const autoDrafted = desiredStatus === 'Published' && effectiveStatus === 'Draft';

  const counts = useMemo(() => {
    let valid = 0, warning = 0, duplicate = 0, error = 0;
    for (const r of analyzed) {
      if (r.status === 'valid') valid += 1;
      else if (r.status === 'warning') warning += 1;
      else if (r.status === 'duplicate') duplicate += 1;
      else error += 1;
    }
    return { valid, warning, duplicate, error, total: analyzed.length, included: includedRowNumbers.size };
  }, [analyzed, includedRowNumbers]);

  const filteredPreview = useMemo(
    () => analyzed.filter((r) => (previewFilter === 'all' ? true : r.status === previewFilter)),
    [analyzed, previewFilter],
  );

  const sampleRow = useMemo(() => sheetRows[0] ?? {}, [sheetRows]);
  const mappingBlockers = useMemo(() => {
    const missing: string[] = [];
    if (!mapping.text && !sampleRow.text) missing.push('Question text column');
    const hasNativeOptions = Array.isArray(sampleRow.options);
    if (!mapping.optionA && !hasNativeOptions) missing.push('Option A column (or JSON options array)');
    if (!mapping.correct && sampleRow.correctOption === undefined) missing.push('Correct answer column');
    return missing;
  }, [mapping, sampleRow]);

  /* -------------------- File loading -------------------- */

  async function loadFile(file: File) {
    setUploadError(null);
    setStepError(null);
    setReceipt(null);

    const metaError = validateImportFileMeta(file);
    if (metaError) {
      setUploadError(metaError);
      return;
    }

    setReadingFile(true);
    try {
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      let loadedSheets: ImportSheetData[] = [];

      if (ext === '.xlsx' || ext === '.xls') {
        const buf = await file.arrayBuffer();
        loadedSheets = sheetsFromWorkbookBuffer(buf);
        if (loadedSheets.length === 0) {
          setUploadError('No non-empty worksheets were found in this Excel workbook.');
          return;
        }
      } else {
        const text = await file.text();
        loadedSheets = [{ name: file.name, ...tabularFromText(file.name, text) }];
      }

      const nonEmpty = loadedSheets.filter((s) => s.rows.length > 0);
      if (nonEmpty.length === 0) {
        setUploadError('No data rows were found below the header row. Check that the first row contains column headings.');
        return;
      }

      // Drop empty sheets from picker so users cannot select a blank tab.
      setSheets(nonEmpty);
      setActiveSheet(0);
      setFileName(file.name);
      setAllowSlice(false);
      const firstRows = nonEmpty[0]?.rows ?? [];
      const firstCheck = checkRowCount(firstRows, false);
      setRowCountBlocked(firstCheck.error);
      const initialRows = firstCheck.rows.length > 0 ? firstCheck.rows : firstRows.slice(0, 2000);
      setMapping(buildInitialMapping(nonEmpty[0]?.headers ?? [], initialRows[0]));
      resetRowState();

      if (firstCheck.error) {
        // Keep loaded but require explicit slice confirmation in Step 1 before Next.
        setUploadError(firstCheck.error);
      } else {
        onNotify('success', `Loaded ${firstRows.length.toLocaleString()} rows from ${file.name}.`);
      }

      // Prefill new paper subject from common filename words only if user has not typed one.
      setNewPaper((prev) =>
        prev.title.trim()
          ? prev
          : {
              ...prev,
              title: file.name
                .replace(/\.(csv|tsv|txt|xlsx|xls|json)$/i, '')
                .replace(/[_-]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 120),
            },
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setReadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function resetRowState() {
    setIncludeOverrides({});
    setPatches({});
    setReviewStamps({});
    setBulkChecked(new Set());
    setPreviewFilter('all');
    setVisibleLimit(80);
  }

  function switchSheet(index: number) {
    const next = sheets[index];
    if (!next) return;
    setActiveSheet(index);
    setAllowSlice(false);
    const chk = checkRowCount(next.rows, false);
    setRowCountBlocked(chk.error);
    setUploadError(chk.error);
    setMapping(buildInitialMapping(next.headers, chk.rows[0] ?? next.rows[0]));
    resetRowState();
  }

  function applySliceOptIn() {
    setAllowSlice(true);
    setRowCountBlocked(null);
    setUploadError(null);
    const sliced = checkRowCount(currentSheet?.rows ?? [], true).rows;
    setMapping((prev) => (prev.text ? prev : buildInitialMapping(currentSheet?.headers ?? [], sliced[0])));
    resetRowState();
    onNotify('info', 'Loaded the first 2,000 rows. Upload remaining rows as a separate batch afterwards.');
  }

  /* -------------------- Step navigation -------------------- */

  function goNextFrom1() {
    setStepError(null);
    if (sheets.length === 0 || sheetRows.length === 0) {
      setStepError('Upload a CSV, Excel (.xlsx/.xls) or JSON question file first.');
      return;
    }
    if (rowCountBlocked) {
      setStepError('Resolve the row-count limit above (split the file or load the first 2,000 rows) before continuing.');
      return;
    }
    if (targetMode === 'new') {
      const errs = validatePaperForm(newPaper, { bankOnly: true });
      if (errs.length > 0) {
        setStepError(errs[0] ?? 'Check new paper details.');
        return;
      }
    } else {
      if (!targetPaper || !targetItem) {
        setStepError('Choose an existing paper to add questions to, or create a new paper.');
        return;
      }
      if (targetItem.origin === 'device_copy' && !confirmOverwrite) {
        setStepError('Confirm the device-copy overwrite checkbox before importing into this paper.');
        return;
      }
    }
    setStep(2);
  }

  function goNextFrom2() {
    setStepError(null);
    if (mappingBlockers.length > 0) {
      setStepError(`Map the following required fields before previewing: ${mappingBlockers.join(', ')}.`);
      return;
    }
    setStep(3);
  }

  /* -------------------- Inline row fix -------------------- */

  function handleRowFixed(updated: BankQuestion) {
    if (!fixingRow || !currentSheet) return;
    const rowIndex = fixingRow.rowNumber - 1;
    const originalRaw = currentSheet.rows[rowIndex];
    if (!originalRaw) return;

    const nextRaw = { ...originalRaw, ...serializeQuestionToRaw(updated, mapping) };
    const nextMapping = { ...mapping };
    // Bind fallback columns written by serializeQuestionToRaw if they were not mapped yet.
    const autoBind: [TargetField, string][] = [
      ['text', 'text'],
      ['optionA', 'optionA'],
      ['optionB', 'optionB'],
      ['optionC', 'optionC'],
      ['optionD', 'optionD'],
      ['optionE', 'optionE'],
      ['optionF', 'optionF'],
      ['topic', 'topic'],
      ['subtopic', 'subtopic'],
      ['difficulty', 'difficulty'],
      ['explanation', 'explanation'],
      ['paper', 'paper'],
      ['className', 'class'],
      ['imageUrl', 'imageUrl'],
      ['sourceType', 'sourceType'],
      ['sourceName', 'sourceName'],
      ['sourceReference', 'sourceReference'],
      ['licenseStatus', 'licenseStatus'],
    ];
    for (const [field, key] of autoBind) {
      if (!nextMapping[field] && nextRaw[key] !== undefined && nextRaw[key] !== '') {
        nextMapping[field] = key;
      }
    }
    if (!nextMapping.optionA && Array.isArray(nextRaw.options)) {
      nextMapping.optionB = null;
      nextMapping.optionC = null;
      nextMapping.optionD = null;
      nextMapping.optionE = null;
      nextMapping.optionF = null;
    }
    const updatedRows = currentSheet.rows.map((r, i) => (i === rowIndex ? nextRaw : r));
    const updatedSheets = sheets.map((s, i) => (i === activeSheet ? { ...s, rows: updatedRows } : s));
    setSheets(updatedSheets);
    setMapping(nextMapping);
    // Content edits invalidate previous approvals for this row.
    setReviewStamps((prev) => {
      const next = { ...prev };
      delete next[fixingRow.rowNumber];
      return next;
    });
    setPatches((prev) => {
      const next = { ...prev };
      delete next[fixingRow.rowNumber];
      return next;
    });
    setIncludeOverrides((prev) => {
      const next = { ...prev };
      delete next[fixingRow.rowNumber];
      return next;
    });
    onNotify('success', `Row ${fixingRow.rowNumber} updated — errors and duplicates were recalculated.`);
  }

  /* -------------------- Step 4 governance actions -------------------- */

  function applyBulkSource() {
    if (!bulkSource || bulkChecked.size === 0) return;
    const defaultLicense: LicenseStatus =
      bulkSource === 'original_platform' || bulkSource === 'ai_assisted_draft' ? 'not_required_original' : 'unverified';
    const rowsToClearStamps = new Set<number>();
    setPatches((prev) => {
      const next = { ...prev };
      for (const rn of bulkChecked) {
        const r = analyzed.find((x) => x.rowNumber === rn);
        if (!r) continue;
        next[rn] = {
          ...next[rn],
          sourceType: bulkSource,
          licenseStatus: bulkLicense || (r.question.sourceType === bulkSource && r.question.licenseStatus ? r.question.licenseStatus : defaultLicense),
          sourceName: r.question.sourceName,
        };
        rowsToClearStamps.add(rn);
      }
      return next;
    });
    setReviewStamps((prev) => {
      const next = { ...prev };
      for (const rn of rowsToClearStamps) delete next[rn];
      return next;
    });
    setBulkSource('');
    onNotify('info', 'Source classification applied to selected rows; prior approvals for those rows were reset for re-review.');
  }

  function applyBulkLicense() {
    if (!bulkLicense || bulkChecked.size === 0) return;
    setPatches((prev) => {
      const next = { ...prev };
      for (const rn of bulkChecked) {
        next[rn] = { ...next[rn], licenseStatus: bulkLicense };
      }
      return next;
    });
    setBulkLicense('');
    onNotify('success', 'Licence status updated on selected rows.');
  }

  function approveRows(rowsToApprove: number[]) {
    const name = reviewer.trim();
    if (!name) {
      setCommitError('Enter your reviewer name before approving questions.');
      onNotify('warning', 'Reviewer name is required to approve questions.');
      return;
    }
    const validNumbers = new Set(rowsToApprove);
    const eligible = analyzed.filter((r) => validNumbers.has(r.rowNumber) && r.errors.length === 0 && isRowIncluded(r));
    if (eligible.length === 0) {
      onNotify('info', 'No selected valid (included) rows to approve.');
      return;
    }
    const now = new Date().toISOString();
    setReviewStamps((prev) => {
      const next = { ...prev };
      for (const r of eligible) {
        next[r.rowNumber] = { reviewer: name, reviewDate: now };
      }
      return next;
    });
    setCommitError(null);
    onNotify('success', `${eligible.length} question(s) recorded as verified by ${name}.`);
  }

  function clearAllApprovals() {
    setReviewStamps({});
    onNotify('info', 'All import review approvals cleared — rows are back to pending review.');
  }

  /* -------------------- Commit -------------------- */

  async function handleCommit() {
    setCommitError(null);
    if (plan.added.length === 0) {
      setCommitError('Select at least 1 valid row to import (all selected rows currently have errors or are excluded).');
      return;
    }
    if (targetMode === 'existing' && targetItem?.origin === 'device_copy' && !confirmOverwrite) {
      setCommitError('Confirm the device-copy overwrite checkbox in Step 1 before saving.');
      return;
    }

    const form: PaperFormState =
      targetMode === 'new'
        ? { ...newPaper, id: null, status: effectiveStatus }
        : targetPaper
          ? { ...paperToForm(targetPaper), status: effectiveStatus }
          : { ...newPaper, id: null, status: effectiveStatus };

    const formErrors = validatePaperForm(form, { bankOnly: true });
    if (formErrors.length > 0) {
      setCommitError(formErrors[0] ?? 'Check paper settings.');
      return;
    }

    // Final safety net: never send structural errors to live grading engine.
    const badExisting = (targetMode === 'existing' ? targetPaper?.questions ?? [] : []).filter((q) => {
      const opts = q.options;
      if (opts.length < 2) return true;
      return q.correctOption < 0 || q.correctOption >= opts.length;
    });
    if (badExisting.length > 0) {
      setCommitError(
        `The target paper contains ${badExisting.length} pre-existing question(s) with invalid options/answer keys. Open the paper in the Question Bank editor to fix them before appending.`,
      );
      return;
    }

    setSaving(true);
    try {
      const payload = buildAdminSaveExamPayload(form, plan.merged, { targetStatus: effectiveStatus });
      const saved = await onSaveExam(payload, {
        kind: 'import',
        summary: `Imported ${plan.added.length} question(s) into “${form.title}” (${savedStatusLabel(effectiveStatus)})`,
        detail: `${plan.skippedCount} skipped, ${plan.errorCount} errors in source`,
      });
      setReceipt({
        paperId: saved.id,
        paperTitle: saved.title,
        requestedStatus: desiredStatus,
        savedStatus: saved.status,
        autoDrafted: desiredStatus !== saved.status,
        addedCount: plan.added.length,
        existingCountBefore: targetMode === 'existing' ? targetPaper?.questions.length ?? 0 : 0,
        totalAfter: saved.questions.length,
        skippedCount: plan.skippedCount,
        errorCount: plan.errorCount,
        duplicateAddedCount: plan.duplicateAddedCount,
        targetMode,
        reportCsv: importReportCsv(analyzed, mapping),
        unimportedCsv: unimportedRowsCsv(analyzed, includedRowNumbers),
        addedQuestions: plan.added,
        warnings: targetReadiness.messages.filter((m) => !m.includes('advisory only')),
      });
      setStep(5);
      onNotify(
        'success',
        `Imported ${plan.added.length} question(s) into “${saved.title}” (${saved.status}).`,
      );
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : 'Import save failed.');
      onNotify('error', 'Could not save imported questions. See the error message on screen.');
    } finally {
      setSaving(false);
    }
  }

  function resetForAnotherImport() {
    setStep(1);
    setReceipt(null);
    setCommitError(null);
    setStepError(null);
    setUploadError(null);
    setFileName('');
    setSheets([]);
    setActiveSheet(0);
    resetRowState();
    setDesiredStatus('Draft');
    setConfirmOverwrite(false);
  }

  /* -------------------- Render helpers -------------------- */

  const selectedSourceInfo = SOURCE_TYPE_OPTIONS.find((s) => s.value === defaultSourceType);
  const usedColumnsCount = Object.values(mapping).filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Stepper */}
      <Card className="p-4">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STEPS.map((s) => {
            const active = step === s.n;
            const done = step > s.n;
            return (
              <li key={s.n}>
                <button
                  type="button"
                  disabled={s.n > 1 && !currentSheet && s.n < 5}
                  onClick={() => {
                    if (s.n < step && s.n < 5) {
                      setStepError(null);
                      setStep(s.n as 1 | 2 | 3 | 4);
                    }
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                    active
                      ? 'border-plum bg-plum text-white shadow-sm'
                      : done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                      active ? 'bg-white text-plum' : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.n}
                  </span>
                  <span className="leading-tight">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </Card>

      {stepError && <Alert tone="error" title="Before continuing">{stepError}</Alert>}

      {/* -------------------- STEP 1 -------------------- */}
      {step === 1 && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="space-y-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <Upload className="h-5 w-5 text-plum" /> 1. Choose a question file
                </h3>
                <Badge tone="slate">Max {(MAX_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB · 2,000 rows/batch</Badge>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadFile(f);
                }}
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition ${
                  dragOver ? 'border-plum bg-lilac/60' : 'border-slate-300 bg-slate-50 hover:border-plum/40'
                }`}
              >
                <FileSpreadsheet className="mx-auto h-10 w-10 text-plum" />
                <p className="mt-3 text-sm font-bold text-slate-800">Drop your .csv, .xlsx, .xls or .json file here</p>
                <p className="mt-1 text-xs text-slate-500">Supports comma, semicolon and tab delimiters, quoted fields, and native JSON option arrays.</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xls,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void loadFile(f);
                  }}
                />
                <Button type="button" className="mt-4" variant="secondary" loading={readingFile} onClick={() => fileInputRef.current?.click()}>
                  Browse files
                </Button>
              </div>

              {uploadError && !rowCountBlocked && <Alert tone="error" title="File could not be used">{uploadError}</Alert>}
              {rowCountBlocked && (
                <Alert tone="warning" title="Too many rows for one browser batch">
                  <p>{rowCountBlocked}</p>
                  <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={applySliceOptIn}>
                    Load first 2,000 rows only
                  </Button>
                </Alert>
              )}

              {currentSheet && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-black">Loaded: {fileName}</span>
                    <Badge tone="green">{currentSheet.rows.length.toLocaleString()} rows</Badge>
                  </div>
                  {sheets.length > 1 && (
                    <div className="mt-3 max-w-sm">
                      <Field label="Worksheet (sheet tab)" htmlFor="wiz-sheet">
                        <select id="wiz-sheet" className={SELECT_CLASS} value={activeSheet} onChange={(e) => switchSheet(Number(e.target.value))}>
                          {sheets.map((s, idx) => (
                            <option key={s.name} value={idx}>
                              {s.name} ({s.rows.length} rows)
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                  )}
                  <p className="mt-2 text-emerald-800">Columns found ({currentSheet.headers.length}): {currentSheet.headers.slice(0, 12).join(', ')}{currentSheet.headers.length > 12 ? '…' : ''}</p>
                </div>
              )}

              <Alert tone="info" title="ZIP media bundles & image URLs on the live CBT engine">
                ZIP archives with embedded diagrams are not unpacked here because server media-storage tables are not enabled on this database stage. Upload the extracted CSV/Excel/JSON file. Also, live <code className="font-mono">start_exam</code> / <code className="font-mono">start_practice_test</code> return only text and options — so keep stems self-contained.
              </Alert>
            </Card>

            <Card className="space-y-4">
              <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                <Download className="h-5 w-5 text-plum" /> Download templates
              </h3>
              <p className="text-xs text-slate-500">
                Includes 2 clearly labelled original sample questions showing columns, answer letters and provenance. Replace with your own content — never relabel original questions as past questions.
              </p>
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => downloadXlsxTemplate()}
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Excel template (.xlsx)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => downloadBlob(templateCsv(), 'question-bank-template.csv', 'text/csv;charset=utf-8')}
                >
                  <FileText className="h-4 w-4 text-blue-600" /> CSV template (.csv)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => downloadBlob(templateJson(), 'question-bank-template.json', 'application/json;charset=utf-8')}
                >
                  <FileText className="h-4 w-4 text-amber-600" /> JSON template (.json)
                </Button>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-700">Accepted correct-answer formats:</p>
                <p>Letters <code className="font-mono">A</code>–<code className="font-mono">F</code>, 1-based numbers <code className="font-mono">1</code>–<code className="font-mono">6</code>, or exact option text. Native JSON <code className="font-mono">correctOption</code> numbers are zero-based (<code className="font-mono">0</code> = A).</p>
              </div>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="space-y-4">
              <h3 className="text-base font-black text-slate-900">Default source classification</h3>
              <Field label="For rows without a Source Type column" htmlFor="wiz-source-default" hint={selectedSourceInfo?.description}>
                <select
                  id="wiz-source-default"
                  className={SELECT_CLASS}
                  value={defaultSourceType}
                  onChange={(e) => setDefaultSourceType(e.target.value as SourceType)}
                >
                  {SOURCE_TYPE_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </Field>
              <p className="text-xs text-slate-500">
                Imports always start as <strong>pending human review</strong> — even if a file claims “verified”. Only human reviewers signed in here can approve, and publishing requires licence clearance.
              </p>
            </Card>

            <Card className="space-y-4">
              <h3 className="text-base font-black text-slate-900">2. Where should these questions go?</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`cursor-pointer rounded-xl border p-3 ${targetMode === 'new' ? 'border-plum bg-lilac/50' : 'border-slate-200'}`}>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                    <input type="radio" name="targetMode" checked={targetMode === 'new'} onChange={() => setTargetMode('new')} />
                    <PlusCircle className="h-4 w-4 text-plum" /> New paper
                  </div>
                  <p className="mt-1 pl-6 text-xs text-slate-500">Create a fresh draft/published paper from this import.</p>
                </label>
                <label className={`cursor-pointer rounded-xl border p-3 ${targetMode === 'existing' ? 'border-plum bg-lilac/50' : 'border-slate-200'}`}>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                    <input type="radio" name="targetMode" checked={targetMode === 'existing'} onChange={() => setTargetMode('existing')} />
                    <Layers className="h-4 w-4 text-plum" /> Existing paper
                  </div>
                  <p className="mt-1 pl-6 text-xs text-slate-500">Append to questions already on an editable paper.</p>
                </label>
              </div>

              {targetMode === 'new' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Paper title *" htmlFor="wiz-title">
                      <Input id="wiz-title" value={newPaper.title} onChange={(e) => setNewPaper((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. JAMB Economics — Demand & Supply Set 1" />
                    </Field>
                  </div>
                  <Field label="Subject" htmlFor="wiz-subject">
                    <Input id="wiz-subject" value={newPaper.subject} onChange={(e) => setNewPaper((p) => ({ ...p, subject: e.target.value }))} placeholder="e.g. Economics" />
                  </Field>
                  <Field label="Category" htmlFor="wiz-purpose">
                    <select id="wiz-purpose" className={SELECT_CLASS} value={newPaper.purpose} onChange={(e) => setNewPaper((p) => ({ ...p, purpose: e.target.value }))}>
                      {BANK_PURPOSE_OPTIONS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Year (optional)" htmlFor="wiz-year" hint="Leave blank for a general paper">
                    <Input id="wiz-year" value={newPaper.year} onChange={(e) => setNewPaper((p) => ({ ...p, year: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) }))} placeholder="e.g. 2025" />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Minutes" htmlFor="wiz-dur">
                      <Input id="wiz-dur" value={newPaper.duration} onChange={(e) => setNewPaper((p) => ({ ...p, duration: e.target.value.replace(/[^0-9]/g, '') }))} />
                    </Field>
                    <Field label="Class (opt.)" htmlFor="wiz-class">
                      <Input id="wiz-class" value={newPaper.class_level} onChange={(e) => setNewPaper((p) => ({ ...p, class_level: e.target.value }))} placeholder="SS 3" />
                    </Field>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <Field label="Choose editable paper" htmlFor="wiz-existing-paper">
                    <select
                      id="wiz-existing-paper"
                      className={SELECT_CLASS}
                      value={targetKey}
                      onChange={(e) => {
                        const key = e.target.value;
                        setTargetKey(key);
                        setConfirmOverwrite(false);
                        const chosen = editableTargets.find((p) => p.key === key);
                        setDesiredStatus(chosen?.paper?.status === 'Published' ? 'Published' : 'Draft');
                      }}
                    >
                      <option value="">— Select a paper —</option>
                      {editableTargets.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.title} [{categoryDisplayLabel(p.purpose)} · {p.questionCount} Qs · {p.status}]{p.origin === 'device_copy' ? ' · device copy' : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {editableTargets.length === 0 && (
                    <p className="text-xs text-amber-700">No editable papers are currently visible. Create a new paper here, or save a paper on this device first.</p>
                  )}
                  {targetPaper && targetItem && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                      <p className="font-bold text-slate-800">Append mode: existing {targetPaper.questions.length} question(s) are kept.</p>
                      <p className="text-slate-600">Duplicate rows matching this paper are flagged and excluded by default. Target status today: <Badge tone="blue">{targetPaper.status}</Badge></p>
                      {targetItem.origin === 'device_copy' && (
                        <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 font-semibold text-amber-900">
                          <input type="checkbox" checked={confirmOverwrite} onChange={(e) => setConfirmOverwrite(e.target.checked)} className="mt-0.5" />
                          This paper is loaded from a device copy (RLS-hidden on SELECT). I confirm overwriting its server copy with this merged question list.
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>

          <div className="flex justify-end">
            <Button type="button" onClick={goNextFrom1}>
              Next: Map columns <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* -------------------- STEP 2 -------------------- */}
      {step === 2 && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900">2. Map file columns to question fields</h3>
              <p className="text-xs text-slate-500">
                {fileName} · {sheetRows.length.toLocaleString()} rows · {usedColumnsCount} columns mapped
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {sheets.length > 1 && (
                <select className={`${SELECT_CLASS} w-56`} value={activeSheet} onChange={(e) => switchSheet(Number(e.target.value))} aria-label="Choose worksheet">
                  {sheets.map((s, idx) => (
                    <option key={s.name} value={idx}>{s.name} ({s.rows.length} rows)</option>
                  ))}
                </select>
              )}
              <Button type="button" size="sm" variant="secondary" onClick={() => { setMapping(buildInitialMapping(currentSheet?.headers ?? [], sheetRows[0])); resetRowState(); onNotify('info', 'Auto-detected columns again.'); }}>
                <RefreshCw className="h-3.5 w-3.5" /> Auto-detect again
              </Button>
            </div>
          </div>

          {mappingBlockers.length > 0 && (
            <Alert tone="warning" title="Required fields still unmapped">
              Please map: {mappingBlockers.join(', ')}.
            </Alert>
          )}

          {!mapping.optionA && Array.isArray(sampleRow.options) && (
            <Alert tone="info" title="Native JSON structure detected">
              Options are read from each row’s <code className="font-mono">options</code> array and the correct answer from zero-based <code className="font-mono">correctOption</code> (<code className="font-mono">0</code> = A). You can still map topic, explanation and provenance fields below.
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TARGET_FIELDS.map((field) => {
              const selectedCol = mapping[field.key];
              const sampleVal = selectedCol ? sampleRow[selectedCol] : undefined;
              const previewText =
                sampleVal === undefined || sampleVal === null
                  ? ''
                  : Array.isArray(sampleVal)
                    ? `[${sampleVal.length} options]`
                    : String(sampleVal);
              return (
                <div key={field.key} className="rounded-xl border border-slate-200 p-3">
                  <Field
                    label={`${field.label}${field.required ? ' *' : ''}`}
                    htmlFor={`map-${field.key}`}
                  >
                    <select
                      id={`map-${field.key}`}
                      className={SELECT_CLASS}
                      value={selectedCol ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        setMapping((prev) => {
                          const next = { ...prev, [field.key]: val };
                          // If user maps correctOption column as correct answer and values are strings like "0"/"1", parseCorrectOption handles them; for numeric JSON buildInitialMapping leaves mapping.correct null.
                          return next;
                        });
                        // Changing mapping re-evaluates from raw rows; clear row-specific patches/stamps to avoid stale overrides.
                        resetRowState();
                      }}
                    >
                      <option value="">— Not mapped —</option>
                      {(currentSheet?.headers ?? []).map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </Field>
                  {selectedCol && (
                    <p className="mt-1.5 truncate text-[11px] text-slate-500" title={previewText}>
                      Sample: {previewText ? previewText.slice(0, 60) : <em>(empty in first row)</em>}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-500">
            Note: changing the column mapping clears row-level manual fixes/approvals for this batch so nothing is applied to the wrong column. Uploaded “verificationStatus / reviewer” cells are always ignored.
          </p>

          <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button type="button" onClick={goNextFrom2}>
              Next: Preview {sheetRows.length.toLocaleString()} rows <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* -------------------- STEP 3 -------------------- */}
      {step === 3 && (
        <div className="space-y-5">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900">3. Preview, duplicates & inline correction</h3>
                <p className="text-xs text-slate-500">
                  {counts.included} of {counts.total} rows currently selected to import. Rows with structural errors must be fixed before they can be selected.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setStep(2)}>Back to mapping</Button>
                <Button type="button" onClick={() => setStep(4)} disabled={counts.included === 0}>
                  Next: Review & approve ({counts.included}) <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <FilterPill label="All rows" count={counts.total} active={previewFilter === 'all'} onClick={() => { setPreviewFilter('all'); setVisibleLimit(80); }} tone="slate" />
              <FilterPill label="Valid (no warnings)" count={counts.valid} active={previewFilter === 'valid'} onClick={() => { setPreviewFilter('valid'); setVisibleLimit(80); }} tone="green" />
              <FilterPill label="With warnings" count={counts.warning} active={previewFilter === 'warning'} onClick={() => { setPreviewFilter('warning'); setVisibleLimit(80); }} tone="amber" />
              <FilterPill label="Duplicates" count={counts.duplicate} active={previewFilter === 'duplicate'} onClick={() => { setPreviewFilter('duplicate'); setVisibleLimit(80); }} tone="blue" />
              <FilterPill label="Errors" count={counts.error} active={previewFilter === 'error'} onClick={() => { setPreviewFilter('error'); setVisibleLimit(80); }} tone="red" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeDuplicates}
                  onChange={(e) => {
                    setIncludeDuplicates(e.target.checked);
                    setIncludeOverrides({});
                  }}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Include duplicate rows in import by default
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const next = { ...includeOverrides };
                    for (const r of filteredPreview) if (r.errors.length === 0) next[r.rowNumber] = true;
                    setIncludeOverrides(next);
                  }}
                >
                  Include all shown (fixable)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const next = { ...includeOverrides };
                    for (const r of filteredPreview) next[r.rowNumber] = false;
                    setIncludeOverrides(next);
                  }}
                >
                  Exclude all shown
                </Button>
              </div>
            </div>

            {analyzed.some((r) => r.warnings.some((w) => w.startsWith('File claimed "verified"'))) && (
              <Alert tone="info" title="File verification claims were ignored">
                Some rows contained a “verified” field. Every imported question starts as <strong>pending human review</strong> until an authorized staff member approves it in Step 4.
              </Alert>
            )}

            <div className="space-y-3">
              {filteredPreview.length === 0 ? (
                <p className="rounded-xl bg-slate-50 py-8 text-center text-sm text-slate-500">No rows match this filter.</p>
              ) : (
                filteredPreview.slice(0, visibleLimit).map((r) => {
                  const included = isRowIncluded(r);
                  const isStamped = Boolean(reviewStamps[r.rowNumber]);
                  return (
                    <div
                      key={r.rowNumber}
                      className={`rounded-xl border p-4 ${r.status === 'error' ? 'border-rose-200 bg-rose-50/30' : included ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-75'}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={included}
                            disabled={r.errors.length > 0}
                            onChange={(e) => setIncludeOverrides((prev) => ({ ...prev, [r.rowNumber]: e.target.checked }))}
                            className="h-4 w-4 rounded border-slate-300"
                            aria-label={`Include row ${r.rowNumber}`}
                          />
                          <span className="text-xs font-black text-slate-600">Row {r.rowNumber}</span>
                          <StatusBadge status={r.status} />
                          <Badge tone={questionSourceTone(r.question.sourceType)}>{sourceLabel(r.question.sourceType)}</Badge>
                          {isStamped && <Badge tone="green">Approved by {reviewStamps[r.rowNumber]?.reviewer}</Badge>}
                          {r.question.topic && <Badge tone="blue">{r.question.topic}</Badge>}
                        </div>
                        <div className="flex items-center gap-2">
                          {r.isDuplicate && (
                            <span className="text-[11px] font-semibold text-amber-700">{r.duplicateSource}</span>
                          )}
                          <Button type="button" size="sm" variant="secondary" onClick={() => setFixingRow({ rowNumber: r.rowNumber, question: { ...r.question, options: [...r.question.options] } })}>
                            {r.status === 'error' ? 'Fix row errors' : 'Edit row'}
                          </Button>
                        </div>
                      </div>

                      <p className="mt-2 text-sm font-semibold text-slate-900">{r.question.text || <em className="text-rose-600">(No question text — map or fill Question text)</em>}</p>
                      {r.question.options.length > 0 && (
                        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                          {r.question.options.map((opt, oi) => {
                            const ok = oi === r.question.correctOption && !r.errors.some((e) => /correct/i.test(e));
                            return (
                              <div key={oi} className={`rounded-lg px-2.5 py-1.5 text-xs ${ok ? 'bg-emerald-50 font-semibold text-emerald-800' : 'bg-slate-50 text-slate-700'}`}>
                                {String.fromCharCode(65 + oi)}. {opt || <em className="text-rose-500">(empty)</em>} {ok ? '✓' : ''}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {r.errors.length > 0 && (
                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs font-semibold text-rose-600">
                          {r.errors.map((e) => <li key={e}>{e}</li>)}
                        </ul>
                      )}
                      {r.warnings.length > 0 && (
                        <p className="mt-1.5 text-[11px] text-amber-700">{r.warnings.join(' · ')}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {filteredPreview.length > visibleLimit && (
              <div className="text-center">
                <Button type="button" variant="secondary" onClick={() => setVisibleLimit((n) => n + 100)}>
                  Show 100 more ({filteredPreview.length - visibleLimit} remaining)
                </Button>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
              <Button type="button" variant="secondary" onClick={() => setStep(2)}>
                <ArrowLeft className="h-4 w-4" /> Back: Column mapping
              </Button>
              <Button type="button" onClick={() => setStep(4)} disabled={counts.included === 0}>
                Next: Review & approve ({counts.included} selected) <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* -------------------- STEP 4 -------------------- */}
      {step === 4 && (
        <div className="space-y-5">
          <Card className="space-y-4">
            <h3 className="text-base font-black text-slate-900">4. Human review, licensing & publish decision</h3>
            <p className="text-xs text-slate-500">
              Review content accuracy before approving. Original platform questions never need external licences; licensed past questions must show <strong>Licensed</strong> or <strong>Public domain</strong> licence status; AI drafts require explicit human approval.
            </p>

            {commitError && <Alert tone="error" title="Import could not be completed">{commitError}</Alert>}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-black uppercase tracking-wide text-slate-600">A. This import batch ({plan.added.length} questions to be added)</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-white p-2.5 shadow-xs">
                    <p className="text-xl font-black text-plum">{plan.added.length}</p>
                    <p className="text-[11px] font-semibold text-slate-500">To import</p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 shadow-xs">
                    <p className="text-xl font-black text-emerald-700">{batchReadiness.totalImportedOrClassified - batchReadiness.unverifiedCount}</p>
                    <p className="text-[11px] font-semibold text-slate-500">Approved above</p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 shadow-xs">
                    <p className="text-xl font-black text-amber-700">{batchReadiness.licenseBlockedCount}</p>
                    <p className="text-[11px] font-semibold text-slate-500">Licence blocked</p>
                  </div>
                </div>

                <Field label="Reviewer full name (stamped on approval)" htmlFor="wiz-reviewer">
                  <Input id="wiz-reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Type your full name" />
                </Field>

                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => approveRows(analyzed.filter((r) => isRowIncluded(r) && r.errors.length === 0).map((r) => r.rowNumber))}>
                      <ShieldCheck className="h-4 w-4" /> Approve all {counts.included} selected rows
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={bulkChecked.size === 0}
                      onClick={() => approveRows(Array.from(bulkChecked))}
                    >
                      Approve ticked rows ({bulkChecked.size})
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={clearAllApprovals}>Clear approvals</Button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    “Approve all” stamps only rows with no structural errors that are currently ticked to import. It never invents a licence — check licence-cleared status below too.
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-black uppercase tracking-wide text-slate-600">B. Bulk provenance on ticked rows</p>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={analyzed.filter((r) => r.errors.length === 0).every((r) => bulkChecked.has(r.rowNumber))}
                    onChange={(e) => {
                      if (e.target.checked) setBulkChecked(new Set(analyzed.filter((r) => r.errors.length === 0).map((r) => r.rowNumber)));
                      else setBulkChecked(new Set());
                    }}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Tick all valid rows for bulk editing ({bulkChecked.size} ticked)
                </label>

                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[180px] flex-1">
                    <Field label="Source type" htmlFor="wiz-bulk-src">
                      <select id="wiz-bulk-src" className={SELECT_CLASS} value={bulkSource} onChange={(e) => setBulkSource(e.target.value as SourceType | '')}>
                        <option value="">— Choose source —</option>
                        {SOURCE_TYPE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={applyBulkSource} disabled={!bulkSource || bulkChecked.size === 0}>Apply</Button>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[180px] flex-1">
                    <Field label="Licence status" htmlFor="wiz-bulk-lic">
                      <select id="wiz-bulk-lic" className={SELECT_CLASS} value={bulkLicense} onChange={(e) => setBulkLicense(e.target.value as LicenseStatus | '')}>
                        <option value="">— Choose licence status —</option>
                        {LICENSE_STATUS_OPTIONS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={applyBulkLicense} disabled={!bulkLicense || bulkChecked.size === 0}>Apply</Button>
                </div>

                {bulkChecked.size > 0 && (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 text-[11px] space-y-1">
                    {analyzed.filter((r) => bulkChecked.has(r.rowNumber)).slice(0, 60).map((r) => (
                      <div key={r.rowNumber} className="flex items-center justify-between gap-2">
                        <span className="truncate">#{r.rowNumber} {r.question.text.slice(0, 45)}</span>
                        <span className={`shrink-0 font-bold ${isLicenseCleared(r.question) ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isLicenseCleared(r.question) ? 'Licence OK' : 'Licence blocked'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Target readiness preview */}
            <div className={`rounded-xl border p-4 ${targetReadiness.ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/60'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-black text-slate-900">
                  Target paper after import: {targetPaper ? targetPaper.title : newPaper.title}
                </p>
                {targetReadiness.ok ? <Badge tone="green">Passes publish governance</Badge> : <Badge tone="amber">Will be saved as Draft</Badge>}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <span>Total questions after import: <strong>{plan.merged.length}</strong></span>
                <span>Unreviewed classified: <strong>{targetReadiness.unverifiedCount}</strong></span>
                <span>Licence blocks: <strong>{targetReadiness.licenseBlockedCount}</strong></span>
                <span>Rejected blocks: <strong>{targetReadiness.rejectedCount}</strong></span>
              </div>
              {targetReadiness.messages.filter((m) => !m.includes('advisory only')).length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-amber-900">
                  {targetReadiness.messages.filter((m) => !m.includes('advisory only')).map((m) => <li key={m}>{m}</li>)}
                </ul>
              )}
            </div>

            {targetPaper?.status === 'Published' && effectiveStatus === 'Draft' && (
              <Alert tone="warning" title="This paper is currently Published — saving as Draft will hide it from Read CBT Test">
                {autoDrafted
                  ? 'Auto-Draft is active because some questions on the combined paper do not yet pass human-review or licence checks. Approve them above (and clear licence blocks) to keep this paper Published after import.'
                  : 'You selected Draft for the target status. Choose Published above if you want this paper to remain visible on Read CBT Test immediately after import.'}
              </Alert>
            )}

            <div className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
              <Field label="How should the paper be saved?" htmlFor="wiz-save-status" hint="Published papers appear immediately in Read CBT Test (PIN required). Draft papers stay hidden from students.">
                <select id="wiz-save-status" className={SELECT_CLASS} value={desiredStatus} onChange={(e) => setDesiredStatus(e.target.value as 'Draft' | 'Published')}>
                  <option value="Draft">Draft — hidden from students (recommended until reviewed)</option>
                  <option value="Published">Published — only succeeds if every governance check passes</option>
                </select>
              </Field>
              <div className="flex items-center text-xs text-slate-600">
                {effectiveStatus === 'Published' ? (
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Will be published to Read CBT Test after server save.</span>
                ) : autoDrafted ? (
                  <span className="font-semibold text-amber-800">Auto-saving as Draft to enforce human-review & licensing rules. You can publish later from the Papers tab once resolved.</span>
                ) : (
                  <span>Will be saved as <strong>Draft</strong> and cached on this device for further editing.</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <Button type="button" variant="secondary" onClick={() => setStep(3)} disabled={saving}>
                <ArrowLeft className="h-4 w-4" /> Back: Preview & fix
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    downloadBlob(importReportCsv(analyzed, mapping), 'import-preview-report.csv', 'text/csv;charset=utf-8');
                    downloadBlob(unimportedRowsCsv(analyzed, includedRowNumbers), 'unimported-rows-preview.csv', 'text/csv;charset=utf-8');
                  }}
                >
                  <Download className="h-4 w-4" /> Preview report CSV
                </Button>
                <Button type="button" loading={saving} onClick={() => void handleCommit()} disabled={plan.added.length === 0}>
                  <ShieldCheck className="h-4 w-4" /> Import {plan.added.length} question(s) & save {effectiveStatus}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* -------------------- STEP 5 -------------------- */}
      {step === 5 && receipt && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="rounded-2xl bg-emerald-100 p-3 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Import saved to the server</h3>
                <p className="text-sm text-slate-600">
                  {receipt.paperTitle} · Paper ID <code className="font-mono text-xs">{receipt.paperId}</code>
                </p>
              </div>
            </div>
            <Badge tone={receipt.savedStatus === 'Published' ? 'green' : 'amber'}>{receipt.savedStatus}</Badge>
          </div>

          {receipt.autoDrafted && (
            <Alert tone="warning" title="Saved as Draft to protect students">
              You requested <strong>{receipt.requestedStatus}</strong>, but publishing was held back automatically because one or more questions still lacked verified human review, cleared licensing, or readiness. Open the paper in the Papers tab to review and publish.
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50 p-4">
              <p className="text-2xl font-black text-emerald-700">+{receipt.addedCount}</p>
              <p className="text-xs font-semibold text-emerald-800">Questions imported</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-2xl font-black text-slate-800">{receipt.totalAfter}</p>
              <p className="text-xs font-semibold text-slate-500">Total on paper now (was {receipt.existingCountBefore})</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-4">
              <p className="text-2xl font-black text-amber-700">{receipt.skippedCount}</p>
              <p className="text-xs font-semibold text-amber-800">Rows not imported</p>
            </div>
            <div className="rounded-xl bg-blue-50 p-4">
              <p className="text-2xl font-black text-blue-700">{receipt.duplicateAddedCount}</p>
              <p className="text-xs font-semibold text-blue-800">Duplicates intentionally included</p>
            </div>
          </div>

          <Alert tone="info" title="Where can I find this paper now?">
            {receipt.savedStatus === 'Published'
              ? 'Published — listed on Read CBT Test for candidates with a valid Practice CBT PIN.'
              : 'Saved as Draft — hidden from Read CBT Test until you publish it.'}{' '}
            {receipt.targetMode === 'existing' ? 'The updated paper is cached on this device if RLS hides it on refresh.' : 'This new paper is cached on this device so you can open and edit it immediately, even for school ADMIN roles where RLS hides session-less papers on SELECT.'}
          </Alert>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-black uppercase tracking-wide text-slate-600">Import audit files (download & keep with your records)</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => downloadBlob(receipt.reportCsv, `import-report-${receipt.paperId.slice(0, 8)}.csv`, 'text/csv;charset=utf-8')}>
                <Download className="h-3.5 w-3.5" /> Full import report (all {analyzed.length} rows)
              </Button>
              {receipt.skippedCount > 0 && (
                <Button type="button" variant="secondary" size="sm" onClick={() => downloadBlob(receipt.unimportedCsv, `unimported-rows-${receipt.paperId.slice(0, 8)}.csv`, 'text/csv;charset=utf-8')}>
                  <Download className="h-3.5 w-3.5" /> Unimported rows ({receipt.skippedCount}) — re-importable CSV
                </Button>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={() => downloadQuestionsCsv(receipt.addedQuestions, `imported-questions-${receipt.paperId.slice(0, 8)}.csv`)}>
                <Download className="h-3.5 w-3.5" /> Exported imported questions CSV (has answers)
              </Button>
            </div>
            {receipt.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-600">
                {receipt.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
            <p className="text-[11px] text-slate-400">Note: CSV exports contain answer keys — store them in admin-only folders.</p>
          </div>

          <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4">
            <Button type="button" variant="secondary" onClick={resetForAnotherImport}>
              <PlusCircle className="h-4 w-4" /> Import another file
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => onOpenPaper(receipt.paperId)}>
                Open “{receipt.paperTitle}” in editor <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      <QuestionEditorModal
        open={Boolean(fixingRow)}
        title={fixingRow ? `Fix row ${fixingRow.rowNumber} before import` : 'Fix row'}
        initial={fixingRow?.question ?? null}
        onClose={() => setFixingRow(null)}
        onSave={handleRowFixed}
      />
    </div>
  );
}

function savedStatusLabel(s: string): string {
  return s === 'Published' ? 'Published' : s === 'Closed' ? 'Closed' : 'Draft';
}

function StatusBadge({ status }: { status: 'valid' | 'warning' | 'duplicate' | 'error' }) {
  if (status === 'valid') return <Badge tone="green">Valid</Badge>;
  if (status === 'warning') return <Badge tone="amber">Warnings</Badge>;
  if (status === 'duplicate') return <Badge tone="blue">Duplicate</Badge>;
  return <Badge tone="red">Error</Badge>;
}

function FilterPill({
  label,
  count,
  active,
  onClick,
  tone,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  tone: 'slate' | 'green' | 'amber' | 'blue' | 'red';
}) {
  const dotClass = {
    slate: 'bg-slate-400',
    green: 'bg-emerald-500',
    amber: 'bg-amber-500',
    blue: 'bg-sky-500',
    red: 'bg-rose-500',
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3 py-2.5 text-left transition ${
        active ? 'border-plum bg-lilac ring-2 ring-plum/20' : 'border-slate-200 bg-white hover:border-plum/40'
      }`}
    >
      <p className="text-lg font-black text-slate-900">{count.toLocaleString()}</p>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <span className="text-[11px] font-bold text-slate-600">{label}</span>
      </div>
    </button>
  );
}
