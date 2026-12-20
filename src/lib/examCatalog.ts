export const EXAM_CATEGORIES = [
  { code: 'WAEC', label: 'WAEC / SSCE' },
  { code: 'NECO', label: 'NECO' },
  { code: 'JAMB', label: 'JAMB UTME' },
  { code: 'BECE', label: 'BECE' },
  { code: 'NABTEB', label: 'NABTEB' },
  { code: 'GCE', label: 'GCE' },
  { code: 'COMMON_ENTRANCE', label: 'Common Entrance' },
  { code: 'POST_UTME', label: 'Post-UTME' },
  { code: 'JOB', label: 'Job / Aptitude' },
  { code: 'APTITUDE', label: 'Aptitude' },
  { code: 'PRACTICE', label: 'Practice CBT' },
  { code: 'GENERIC', label: 'Generic CBT' },
] as const;

export type ExamCategoryCode = (typeof EXAM_CATEGORIES)[number]['code'];
export type CategoryIconName = 'book' | 'graduation' | 'flask';

const CATEGORY_CODES: string[] = EXAM_CATEGORIES.map((item) => item.code);

const LABELS: Record<string, string> = Object.fromEntries(
  EXAM_CATEGORIES.map((item) => [item.code, item.label]),
);

const ACCENTS: Record<string, { ring: string; icon: string; pill: string }> = {
  WAEC: {
    ring: 'hover:border-plum/30',
    icon: 'bg-plum/10 text-plum group-hover:bg-plum/15',
    pill: 'bg-plum/10 text-plum',
  },
  NECO: {
    ring: 'hover:border-emerald-300',
    icon: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100',
    pill: 'bg-emerald-50 text-emerald-700',
  },
  JAMB: {
    ring: 'hover:border-violet-300',
    icon: 'bg-violet-50 text-violet-600 group-hover:bg-violet-100',
    pill: 'bg-violet-50 text-violet-700',
  },
  BECE: {
    ring: 'hover:border-sky-300',
    icon: 'bg-sky-50 text-sky-600 group-hover:bg-sky-100',
    pill: 'bg-sky-50 text-sky-700',
  },
  NABTEB: {
    ring: 'hover:border-amber-300',
    icon: 'bg-amber-50 text-amber-600 group-hover:bg-amber-100',
    pill: 'bg-amber-50 text-amber-700',
  },
  GCE: {
    ring: 'hover:border-sky-300',
    icon: 'bg-sky-50 text-sky-600 group-hover:bg-sky-100',
    pill: 'bg-sky-50 text-sky-700',
  },
  COMMON_ENTRANCE: {
    ring: 'hover:border-emerald-300',
    icon: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100',
    pill: 'bg-emerald-50 text-emerald-700',
  },
  POST_UTME: {
    ring: 'hover:border-rose-300',
    icon: 'bg-rose-50 text-rose-600 group-hover:bg-rose-100',
    pill: 'bg-rose-50 text-rose-700',
  },
  JOB: {
    ring: 'hover:border-amber-300',
    icon: 'bg-amber-50 text-amber-600 group-hover:bg-amber-100',
    pill: 'bg-amber-50 text-amber-700',
  },
  APTITUDE: {
    ring: 'hover:border-amber-300',
    icon: 'bg-amber-50 text-amber-600 group-hover:bg-amber-100',
    pill: 'bg-amber-50 text-amber-700',
  },
};

export const SELECT_CLASS =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

export function categoryLabel(code: string): string {
  return (
    LABELS[code] ??
    code
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

export function categoryAccent(code: string) {
  return (
    ACCENTS[code] ?? {
      ring: 'hover:border-plum/30',
      icon: 'bg-plum/10 text-plum group-hover:bg-plum/15',
      pill: 'bg-plum/10 text-plum',
    }
  );
}

export function categoryIconName(code: string): CategoryIconName {
  if (code === 'JOB' || code === 'APTITUDE') return 'flask';
  if (code === 'COMMON_ENTRANCE' || code === 'BECE') return 'graduation';
  return 'book';
}

export function yearLabel(year: number): string {
  return year === 0 ? 'No year' : String(year);
}

export interface CatalogItem {
  category: string;
  year: number | null;
}

export interface CatalogGroup<T extends CatalogItem> {
  code: string;
  label: string;
  years: number[];
  papersByYear: Record<number, T[]>;
  total: number;
}

/** Groups papers into category cards with a year picker for each category. */
export function groupByCategoryAndYear<T extends CatalogItem>(items: T[]): CatalogGroup<T>[] {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const code = item.category || 'GENERIC';
    grouped.set(code, [...(grouped.get(code) ?? []), item]);
  }

  const codes = [
    ...CATEGORY_CODES.filter((code) => grouped.has(code)),
    ...Array.from(grouped.keys())
      .filter((code) => !CATEGORY_CODES.includes(code))
      .sort(),
  ];

  return codes.map((code) => {
    const papers = grouped.get(code) ?? [];
    const papersByYear: Record<number, T[]> = {};
    for (const paper of papers) {
      const year = paper.year ?? 0;
      papersByYear[year] = [...(papersByYear[year] ?? []), paper];
    }
    return {
      code,
      label: categoryLabel(code),
      years: Object.keys(papersByYear).map(Number).sort((a, b) => b - a),
      papersByYear,
      total: papers.length,
    };
  });
}
