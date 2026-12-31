import * as XLSX from 'xlsx';
import {
  MAX_FILE_BYTES,
  MAX_IMPORT_ROWS,
  csvToObjects,
  makeId,
  mergeQuestionsUnique,
  parseJsonPayload,
  toCsv,
  type AnalyzedRow,
  type BankQuestion,
} from './questionBank';

export interface ImportSheetData {
  name: string;
  headers: string[];
  rows: Record<string, unknown>[];
}

export const ACCEPTED_IMPORT_EXTENSIONS = ['.csv', '.tsv', '.txt', '.xlsx', '.xls', '.json'] as const;

export function extensionOf(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

/** Pre-flight validation of an uploaded File before reading contents. */
export function validateImportFileMeta(file: { name: string; size: number }): string | null {
  const ext = extensionOf(file.name);
  if (ext === '.zip') {
    return 'ZIP bundles are not imported directly on this database stage: question images/media need server storage tables that are not enabled yet. Extract the CSV, Excel (.xlsx) or JSON question file from your ZIP and upload that file here.';
  }
  if (!(ACCEPTED_IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported file type "${ext || 'unknown'}". Upload a .csv, .xlsx, .xls or .json file (or download our template).`;
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_FILE_BYTES) {
    return `File is ${(file.size / (1024 * 1024)).toFixed(2)} MB — the browser import limit is ${(MAX_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB. Split the paper into smaller batches.`;
  }
  return null;
}

/** Extracts headers (union of keys in encounter order) and clean row objects from a sheet. */
export function rowsFromJsonArray(input: unknown[]): { headers: string[]; rows: Record<string, unknown>[] } {
  const headers: string[] = [];
  const headerSet = new Set<string>();
  const rows: Record<string, unknown>[] = [];

  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
      const key = k.trim();
      if (!key) continue;
      // Spreadsheet __EMPTY headers should not leak into imports.
      const cleanKey = key.startsWith('__EMPTY') ? `Column ${key.replace('__EMPTY', '')}` : key;
      if (!headerSet.has(cleanKey)) {
        headerSet.add(cleanKey);
        headers.push(cleanKey);
      }
      obj[cleanKey] = v ?? '';
    }
    rows.push(obj);
  }
  return { headers, rows };
}

export function sheetsFromWorkbookBuffer(buffer: ArrayBuffer): ImportSheetData[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: ImportSheetData[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', blankrows: false });
    const matrix = raw.filter((r) => Array.isArray(r) && r.some((cell) => cell !== '' && cell !== null && cell !== undefined));
    if (matrix.length === 0) continue;
    const headerRow = (matrix[0] as unknown[]).map((h, i) => {
      const label = String(h ?? '').trim();
      return label || `Column ${i + 1}`;
    });
    const seen = new Set<string>();
    const headers = headerRow.map((h) => {
      let candidate = h;
      let n = 2;
      while (seen.has(candidate)) {
        candidate = `${h} (${n})`;
        n += 1;
      }
      seen.add(candidate);
      return candidate;
    });
    const rows: Record<string, unknown>[] = [];
    for (let r = 1; r < matrix.length; r += 1) {
      const arr = matrix[r] as unknown[];
      const obj: Record<string, unknown> = {};
      for (let c = 0; c < headers.length; c += 1) {
        const key = headers[c] as string;
        obj[key] = arr[c] ?? '';
      }
      // Skip completely blank rows.
      if (Object.values(obj).some((v) => String(v ?? '').trim() !== '')) rows.push(obj);
    }
    sheets.push({ name, headers, rows });
  }
  return sheets;
}

/** Parses CSV/TSV or JSON text payloads into tabular rows. */
export function tabularFromText(filename: string, text: string): { headers: string[]; rows: Record<string, unknown>[] } {
  const ext = extensionOf(filename);
  if (ext === '.json' || text.trim().startsWith('[') || (text.trim().startsWith('{') && ext !== '.csv')) {
    const parsed = parseJsonPayload(text);
    const cleanRows = rowsFromJsonArray(parsed.rows);
    return { headers: parsed.headers.length ? parsed.headers : cleanRows.headers, rows: cleanRows.rows };
  }
  const csv = csvToObjects(text);
  const clean = rowsFromJsonArray(csv.rows);
  return { headers: csv.headers.filter(Boolean).length ? csv.headers : clean.headers, rows: clean.rows };
}

/** Enforces the 2,000-row browser guard, allowing an explicit user opt-in to slice. */
export function checkRowCount(rows: Record<string, unknown>[], allowSlice: boolean): {
  rows: Record<string, unknown>[];
  error: string | null;
  sliced: boolean;
} {
  if (rows.length === 0) {
    return { rows: [], error: 'No question rows were found in the selected sheet/file.', sliced: false };
  }
  if (rows.length > MAX_IMPORT_ROWS && !allowSlice) {
    return {
      rows: [],
      error: `This file has ${rows.length.toLocaleString()} rows — the browser import limit per batch is ${MAX_IMPORT_ROWS.toLocaleString()} rows. Split the file, or choose to load only the first ${MAX_IMPORT_ROWS.toLocaleString()} rows.`,
      sliced: false,
    };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return { rows: rows.slice(0, MAX_IMPORT_ROWS), error: null, sliced: true };
  }
  return { rows, error: null, sliced: false };
}

export interface ImportMergePlan {
  merged: BankQuestion[];
  added: BankQuestion[];
  skippedCount: number;
  errorCount: number;
  duplicateAddedCount: number;
}

/**
 * Computes the exact question list to persist when appending imported rows to a paper.
 * - Existing questions are never deleted or reordered.
 * - Only rows with `isIncluded(row) === true` and zero structural errors are appended.
 * - Incoming question IDs are guaranteed unique against existing and each other.
 */
export function planImportMerge(
  existing: BankQuestion[],
  analyzed: AnalyzedRow[],
  isIncluded: (row: AnalyzedRow) => boolean,
): ImportMergePlan {
  const selected = analyzed.filter((r) => r.errors.length === 0 && isIncluded(r));
  const skippedCount = analyzed.length - selected.length;
  const errorCount = analyzed.filter((r) => r.errors.length > 0).length;
  const duplicateAddedCount = selected.filter((r) => r.isDuplicate).length;

  // Never import an unreviewed file-claimed "verified" stamp: rowToQuestion already
  // forces pending_review, but we also strip any accidental spoofed reviewer fields.
  const incoming: BankQuestion[] = selected.map((r) => {
    const q: BankQuestion = { ...r.question, options: [...r.question.options] };
    if (q.verificationStatus !== 'verified' || !q.reviewer) {
      q.verificationStatus = 'pending_review';
      delete q.reviewer;
      delete q.reviewDate;
    }
    return q;
  });

  const cleanIncoming = incoming.map((q) => ({ ...q, id: q.id?.trim() || makeId('q') }));
  const merged = mergeQuestionsUnique(existing, cleanIncoming);
  const added = merged.slice(existing.length);

  return {
    merged,
    added,
    skippedCount,
    errorCount,
    duplicateAddedCount,
  };
}

/** Exports rows that were NOT committed (errors, excluded duplicates or manually unticked rows) in re-importable raw shape. */
export function unimportedRowsCsv(analyzed: AnalyzedRow[], importedRowNumbers: Set<number>): string {
  const rawCols: string[] = [];
  const seen = new Set<string>();
  const skipped = analyzed.filter((r) => !importedRowNumbers.has(r.rowNumber));
  for (const r of skipped) {
    for (const k of Object.keys(r.raw)) {
      if (!seen.has(k)) {
        seen.add(k);
        rawCols.push(k);
      }
    }
  }
  const headers = ['Import Row', 'Skip Reason', ...rawCols, 'Import Errors', 'Import Warnings'];
  const rows = skipped.map((r) => {
    const reason = r.errors.length > 0
      ? 'Validation error'
      : r.isDuplicate
        ? `Duplicate (${r.duplicateSource ?? 'already in paper'})`
        : 'Excluded by admin';
    const out: Record<string, unknown> = { 'Import Row': r.rowNumber, 'Skip Reason': reason };
    for (const c of rawCols) out[c] = r.raw[c] ?? '';
    out['Import Errors'] = r.errors.join(' | ');
    out['Import Warnings'] = r.warnings.join(' | ');
    return out;
  });
  return toCsv(rows, headers);
}
