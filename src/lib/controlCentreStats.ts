/**
 * Phase 11 — Administrator Control Centre pure aggregation & module-launcher logic.
 *
 * ZERO schema/RLS/RPC changes. Every numeric value here is computed from rows an
 * account can genuinely read through PostgREST (under live RLS) or through an
 * existing SECURITY DEFINER RPC. Tables that are RLS-blocked (practice_attempts,
 * practice_pins, practice_pin_orders) are NEVER queried for numbers and NEVER
 * reported as 0 — they are described in RESTRICTED_METRICS as not exposed by the
 * current database.
 */

import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  CreditCard,
  Database,
  FileSearch,
  GitBranch,
  Globe,
  KeyRound,
  Layers,
  Package,
  Settings,
  ShieldCheck,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { canAccess, ROLE_LABELS } from '@/auth/role';
import { ADMIN_ROLES, EXAM_MANAGER_ROLES, STAFF_ROLES } from '@/auth/role';
import { categoryLabel } from '@/lib/examCatalog';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';
import { computeGovernanceSummary, isLicenseCleared, type BankQuestion } from '@/lib/questionBank';
import type { CataloguePaper, PaperRecord } from '@/lib/questionBankStore';
import type { UserRole } from '@/types/database';

export function isBankPaper(purpose: string | null | undefined): boolean {
  return purpose !== 'ADMISSION' && purpose !== 'RECRUITMENT';
}

export interface CategoryBreakdownRow {
  code: string;
  label: string;
  papers: number;
  questions: number;
}

export interface SubjectBreakdownRow {
  subject: string;
  papers: number;
  questions: number;
}

export interface PaperQuestionStats {
  /** Rows returned by direct `.from('exams')` SELECT under the caller's RLS. */
  readablePapers: number;
  readablePublished: number;
  readableNotPublished: number;
  bankPapers: number;
  bankQuestions: number;
  officialPapers: number; // ADMISSION or RECRUITMENT readable papers
  officialQuestions: number;
  /** Published practice catalogue reported by `practice_tests()` RPC. */
  cataloguePapers: number;
  catalogueQuestions: number;
  /** Catalogue papers not in direct SELECT (normal for school staff under exams_read). */
  catalogueNotDirectlyReadable: number;

  governance: ReturnType<typeof computeGovernanceSummary>;
  withSourceType: number;
  missingSourceType: number;
  withExplanation: number;
  licenseCleared: number;
  licenseNotCleared: number;

  byCategory: CategoryBreakdownRow[];
  bySubject: SubjectBreakdownRow[];
}

export function computePaperQuestionStats(
  directPapers: readonly PaperRecord[],
  catalogue: readonly CataloguePaper[],
): PaperQuestionStats {
  const direct = Array.isArray(directPapers) ? directPapers : [];
  const cat = Array.isArray(catalogue) ? catalogue : [];

  const directIds = new Set(direct.map((p) => p.id));
  const bankPapers = direct.filter((p) => isBankPaper(p.purpose));
  const officialPapers = direct.filter((p) => !isBankPaper(p.purpose));

  const bankQuestionPairs: { q: BankQuestion; subject: string }[] = [];
  for (const p of bankPapers) {
    const subject = p.subject?.trim() || 'Unspecified subject';
    for (const q of p.questions) bankQuestionPairs.push({ q, subject });
  }
  const bankQuestions = bankQuestionPairs.map((x) => x.q);

  let withSourceType = 0;
  let withExplanation = 0;
  let licenseCleared = 0;
  let licenseNotCleared = 0;

  for (const q of bankQuestions) {
    if (q.sourceType) withSourceType += 1;
    if (q.explanation && q.explanation.trim()) withExplanation += 1;
    if (isLicenseCleared(q)) licenseCleared += 1;
    else licenseNotCleared += 1;
  }

  const governance = computeGovernanceSummary(bankQuestions);

  const catMap = new Map<string, CategoryBreakdownRow>();
  for (const p of bankPapers) {
    const code = p.purpose || 'GENERIC';
    const row = catMap.get(code) ?? { code, label: categoryLabel(code), papers: 0, questions: 0 };
    row.papers += 1;
    row.questions += p.questions.length;
    catMap.set(code, row);
  }
  const byCategory = Array.from(catMap.values()).sort(
    (a, b) => b.papers - a.papers || b.questions - a.questions || a.label.localeCompare(b.label),
  );

  const subjMap = new Map<string, SubjectBreakdownRow>();
  for (const { subject } of bankQuestionPairs) {
    const row = subjMap.get(subject) ?? { subject, papers: 0, questions: 0 };
    row.questions += 1;
    subjMap.set(subject, row);
  }
  // Count distinct papers per subject (a paper's questions may all share paper.subject,
  // or we can count each paper once against its subject).
  const papersBySubject = new Map<string, Set<string>>();
  for (const p of bankPapers) {
    const subject = p.subject?.trim() || 'Unspecified subject';
    const set = papersBySubject.get(subject) ?? new Set<string>();
    set.add(p.id);
    papersBySubject.set(subject, set);
  }
  for (const [subject, row] of subjMap) {
    row.papers = papersBySubject.get(subject)?.size ?? 0;
  }
  const bySubject = Array.from(subjMap.values()).sort(
    (a, b) => b.questions - a.questions || a.subject.localeCompare(b.subject),
  );

  const catalogueNotDirectlyReadable = cat.filter((c) => !directIds.has(c.id)).length;

  return {
    readablePapers: direct.length,
    readablePublished: direct.filter((p) => p.status === 'Published').length,
    readableNotPublished: direct.filter((p) => p.status !== 'Published').length,
    bankPapers: bankPapers.length,
    bankQuestions: bankQuestions.length,
    officialPapers: officialPapers.length,
    officialQuestions: officialPapers.reduce((sum, p) => sum + p.questions.length, 0),
    cataloguePapers: cat.length,
    catalogueQuestions: cat.reduce((sum, c) => sum + (Number.isFinite(c.questions) ? c.questions : 0), 0),
    catalogueNotDirectlyReadable,
    governance,
    withSourceType,
    missingSourceType: bankQuestions.length - withSourceType,
    withExplanation,
    licenseCleared,
    licenseNotCleared,
    byCategory,
    bySubject,
  };
}

/* ------------------------------------------------------------------ *
 * Attempt & profile aggregations (strictly from RLS-permitted rows)
 * ------------------------------------------------------------------ */

export interface ExamAttemptRowLite {
  id: string;
  exam_id: string | null;
  profile_id: string | null;
  status: string | null;
  score: number | string | null;
  total: number | string | null;
  started_at: string | null;
  submitted_at: string | null;
}

export interface AttemptStats {
  visibleTotal: number;
  submitted: number;
  inProgress: number;
  distinctCandidates: number;
  meanScorePct: number | null;
  bands: { label: string; count: number }[];
}

export function computeAttemptStats(rows: readonly ExamAttemptRowLite[]): AttemptStats {
  const list = Array.isArray(rows) ? rows : [];
  const candidates = new Set<string>();
  let submitted = 0;
  let pctSum = 0;
  let pctCount = 0;
  const bands = [
    { label: 'Below 40%', min: 0, max: 40, count: 0 },
    { label: '40% – 49%', min: 40, max: 50, count: 0 },
    { label: '50% – 69%', min: 50, max: 70, count: 0 },
    { label: '70% and above', min: 70, max: 101, count: 0 },
  ];

  for (const r of list) {
    if (r.profile_id) candidates.add(r.profile_id);
    const isSubmitted = Boolean(r.submitted_at) || r.status === 'SUBMITTED';
    if (!isSubmitted) continue;
    submitted += 1;
    const total = Number(r.total);
    const score = Number(r.score);
    if (Number.isFinite(total) && total > 0 && Number.isFinite(score)) {
      const pct = (score / total) * 100;
      pctSum += pct;
      pctCount += 1;
      for (const b of bands) {
        if (pct >= b.min && pct < b.max) {
          b.count += 1;
          break;
        }
      }
    }
  }

  return {
    visibleTotal: list.length,
    submitted,
    inProgress: Math.max(0, list.length - submitted),
    distinctCandidates: candidates.size,
    meanScorePct: pctCount > 0 ? Math.round(pctSum / pctCount) : null,
    bands: bands.map(({ label, count }) => ({ label, count })),
  };
}

export interface ProfileRowLite {
  id: string;
  role: string | null;
  is_active: boolean | null;
}

export interface ProfileStats {
  visibleTotal: number;
  activeCount: number;
  inactiveCount: number;
  byRole: { role: string; label: string; count: number }[];
}

export function computeProfileStats(rows: readonly ProfileRowLite[]): ProfileStats {
  const list = Array.isArray(rows) ? rows : [];
  const roleCounts = new Map<string, number>();
  let activeCount = 0;

  for (const r of list) {
    if (r.is_active === true) activeCount += 1;
    const role = r.role || 'UNKNOWN';
    roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
  }

  const byRole = Array.from(roleCounts.entries())
    .map(([role, count]) => ({
      role,
      label: role in ROLE_LABELS ? ROLE_LABELS[role as UserRole] : role,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    visibleTotal: list.length,
    activeCount,
    inactiveCount: Math.max(0, list.length - activeCount),
    byRole,
  };
}

/* ------------------------------------------------------------------ *
 * Restricted metrics — NEVER displayed as 0
 * ------------------------------------------------------------------ */

export interface RestrictedMetric {
  key: string;
  title: string;
  reason: string;
  unblockedBy: string;
}

export const RESTRICTED_METRICS: readonly RestrictedMetric[] = [
  {
    key: 'practice_attempts_global',
    title: 'Practice attempt rows, mean practice scores & pass rates',
    reason:
      'practice_attempts has row-level security enabled with no SELECT policy and privileges revoked from authenticated users, so PostgREST returns no rows to any role. Per-student attempt counts and best scores are only available per paper via practice_tests().',
    unblockedBy: 'An additive Stage 1 SELECT policy (or aggregate SECURITY DEFINER RPC) on practice_attempts.',
  },
  {
    key: 'practice_pin_sales',
    title: 'Practice PIN sales, issued PINs & practice revenue',
    reason:
      'practice_pins and practice_pin_orders have RLS enabled with zero SELECT policies. The PINs sold and PIN revenue figures in super_summary() count admission pin_orders only — reporting practice PIN revenue as zero would be false.',
    unblockedBy: 'A SUPER_ADMIN read policy on practice_pins / practice_pin_orders or a super_practice_pin_summary() RPC.',
  },
  {
    key: 'global_import_audit',
    title: 'Platform-wide question import & paper edit history',
    reason:
      'Audit triggers are installed on applications, students, payments, sessions, pins and letters — not on exams. Question Bank import/save logs are stored per browser per user, so they are not a platform-wide audit trail.',
    unblockedBy: 'A Stage 1 import-history / question-revision table or an audit trigger on exams.',
  },
  {
    key: 'topic_difficulty',
    title: 'Cross-candidate question difficulty by topic',
    reason:
      'Per-question practice answers live inside unreadable practice_attempts rows, and legacy question records have no topic metadata yet. Computing item difficulty or topic mastery from these would require inventing data.',
    unblockedBy: 'Topic tagging on questions plus a Stage 1 aggregated outcome read path.',
  },
];

/* ------------------------------------------------------------------ *
 * Role-checked module launcher (every link guaranteed reachable by role)
 * ------------------------------------------------------------------ */

export interface ModuleLink {
  to: string;
  label: string;
  description: string;
  group: 'Question bank' | 'Examinations' | 'Platform' | 'Insight & audit' | 'Public surfaces';
  icon: LucideIcon;
  roles: readonly UserRole[] | null;
}

export const MODULE_CATALOG: readonly ModuleLink[] = [
  {
    to: '/admin/question-bank',
    label: 'Question bank',
    description: 'Create, edit, review and publish bank papers with provenance & licence gates.',
    group: 'Question bank',
    icon: Database,
    roles: EXAM_MANAGER_ROLES,
  },
  {
    to: '/admin/question-bank?tab=import',
    label: 'Import questions',
    description: 'CSV, Excel (XLSX) and JSON imports with templates, error reports and review status.',
    group: 'Question bank',
    icon: Upload,
    roles: EXAM_MANAGER_ROLES,
  },
  {
    to: '/admin/question-bank?tab=explore',
    label: 'Cross-paper explorer',
    description: 'Find questions across readable papers and copy vetted items into companion papers.',
    group: 'Question bank',
    icon: Layers,
    roles: EXAM_MANAGER_ROLES,
  },
  {
    to: '/admin/question-bank?tab=activity',
    label: 'Question bank activity',
    description: 'Import, save, review, copy and export history recorded by this browser for your account.',
    group: 'Question bank',
    icon: BookOpen,
    roles: EXAM_MANAGER_ROLES,
  },
  {
    to: '/admin/cbt',
    label: 'CBT builder',
    description: 'Build and manage admission and recruitment CBT sittings and papers.',
    group: 'Examinations',
    icon: ClipboardCheck,
    roles: EXAM_MANAGER_ROLES,
  },
  {
    to: '/admin/exams',
    label: 'Examinations & scores',
    description: 'Scores, cutoffs, outcome computation and result publishing.',
    group: 'Examinations',
    icon: Award,
    roles: STAFF_ROLES,
  },
  {
    to: '/admin',
    label: 'Admissions dashboard',
    description: 'Applications, admissions, paid PIN orders and enrolled students overview.',
    group: 'Platform',
    icon: ShieldCheck,
    roles: STAFF_ROLES,
  },
  {
    to: '/admin/reports',
    label: 'Reports & exports',
    description: 'Admissions status, score bands, PIN revenue and CSV exports.',
    group: 'Insight & audit',
    icon: BarChart3,
    roles: STAFF_ROLES,
  },
  {
    to: '/admin/subscription',
    label: 'School subscription',
    description: 'View and renew your institution subscription plan and Paystack settings.',
    group: 'Platform',
    icon: CreditCard,
    roles: STAFF_ROLES,
  },
  {
    to: '/super/schools',
    label: 'Institutions & schools',
    description: 'Onboard schools, set branding, subscription status and school Paystack keys.',
    group: 'Platform',
    icon: Building2,
    roles: ['SUPER_ADMIN'],
  },
  {
    to: '/super/plans',
    label: 'Subscription plans',
    description: 'Configure pricing tiers, durations and plan features.',
    group: 'Platform',
    icon: Package,
    roles: ['SUPER_ADMIN'],
  },
  {
    to: '/super/settings',
    label: 'Platform settings',
    description: 'Owner Paystack live/test keys, maintenance mode and platform configuration.',
    group: 'Platform',
    icon: Settings,
    roles: ['SUPER_ADMIN'],
  },
  {
    to: '/admin/audit',
    label: 'Server audit log',
    description: 'Server-side audit trail (row-level policy currently restricts rows to SUPER_ADMIN).',
    group: 'Insight & audit',
    icon: FileSearch,
    roles: ['SUPER_ADMIN'],
  },
  ...(STAGE0_APPROVED
    ? [{
        to: '/admin/migration',
        label: 'Stage 1 readiness',
        description: 'Migration parity, feature flags, entitlements and database security checks.',
        group: 'Insight & audit' as const,
        icon: GitBranch,
        roles: ADMIN_ROLES,
      }]
    : []),
  {
    to: '/exams',
    label: 'Public exam catalogue',
    description: 'See the public-facing examination categories and free demo entry points.',
    group: 'Public surfaces',
    icon: Globe,
    roles: null,
  },
  {
    to: '/practice',
    label: 'Practice PIN purchase page',
    description: 'Public checkout flow candidates use to buy or redeem a Practice CBT PIN.',
    group: 'Public surfaces',
    icon: KeyRound,
    roles: null,
  },
  {
    to: '/learning',
    label: 'Candidate learning centre',
    description: 'Candidate-facing study progress, streaks, recommendations and saved questions.',
    group: 'Public surfaces',
    icon: Activity,
    roles: ['APPLICANT', 'STUDENT', 'PARENT'],
  },
];

export function buildModuleLauncher(role: UserRole | null): ModuleLink[] {
  return MODULE_CATALOG.filter((m) => m.roles === null || canAccess(role, m.roles));
}
