import { describe, expect, it } from 'vitest';
import {
  MODULE_CATALOG,
  RESTRICTED_METRICS,
  buildModuleLauncher,
  computeAttemptStats,
  computePaperQuestionStats,
  computeProfileStats,
} from '@/lib/controlCentreStats';
import { canAccess, ADMIN_ROLES, CANDIDATE_ROLES, EXAM_MANAGER_ROLES, STAFF_ROLES } from '@/auth/role';
import type { PaperRecord, CataloguePaper } from '@/lib/questionBankStore';
import type { UserRole } from '@/types/database';

function makePaper(overrides: Partial<PaperRecord>): PaperRecord {
  return {
    id: 'p-default',
    title: 'Default paper',
    subject: 'General',
    purpose: 'WAEC',
    year: 2025,
    job_opening_id: null,
    class_level: null,
    duration: 30,
    total_marks: 100,
    pass_mark: 50,
    questions: [],
    status: 'Published',
    session_id: null,
    ...overrides,
  };
}

const p1 = makePaper({
  id: 'p1',
  title: 'WAEC Maths',
  subject: 'Mathematics',
  purpose: 'WAEC',
  status: 'Published',
  questions: [
    {
      id: 'q1',
      text: '2+2?',
      options: ['3', '4'],
      correctOption: 1,
      sourceType: 'original_platform',
      licenseStatus: 'not_required_original',
      verificationStatus: 'verified',
      reviewer: 'Mrs A',
      topic: 'Algebra',
      explanation: 'Basic arithmetic',
    },
    {
      id: 'q2',
      text: 'Legacy item',
      options: ['A', 'B'],
      correctOption: 0,
    },
  ],
});

const p2 = makePaper({
  id: 'p2',
  title: 'JAMB Physics draft',
  subject: 'Physics',
  purpose: 'JAMB',
  status: 'Draft',
  questions: [
    {
      id: 'q3',
      text: 'Force unit?',
      options: ['N', 'J'],
      correctOption: 0,
      sourceType: 'ai_assisted_draft',
      verificationStatus: 'pending_review',
      licenseStatus: 'permission_pending',
    },
  ],
});

const official = makePaper({
  id: 'off1',
  title: 'Admission CBT sitting',
  subject: 'General',
  purpose: 'ADMISSION',
  status: 'Published',
  session_id: 'session-1',
  questions: [
    { id: 'o1', text: 'Official 1', options: ['a', 'b'], correctOption: 0 },
    { id: 'o2', text: 'Official 2', options: ['a', 'b'], correctOption: 1 },
  ],
});

const catalogue: CataloguePaper[] = [
  { id: 'p1', title: 'WAEC Maths', subject: 'Mathematics', category: 'WAEC', year: 2025, class_level: null, duration: 30, questions: 2 },
  { id: 'p2', title: 'JAMB Physics draft', subject: 'Physics', category: 'JAMB', year: 2025, class_level: null, duration: 30, questions: 1 },
  { id: 'hidden-cat', title: 'RLS-hidden paper', subject: 'Biology', category: 'NECO', year: 2024, class_level: null, duration: 45, questions: 40 },
];

describe('computePaperQuestionStats', () => {
  it('separates bank vs official papers and keeps legacy provenance out of pendingApproval', () => {
    const s = computePaperQuestionStats([p1, p2, official], catalogue);

    expect(s.readablePapers).toBe(3);
    expect(s.readablePublished).toBe(2);
    expect(s.readableNotPublished).toBe(1);
    expect(s.bankPapers).toBe(2);
    expect(s.bankQuestions).toBe(3);
    expect(s.officialPapers).toBe(1);
    expect(s.officialQuestions).toBe(2);

    expect(s.cataloguePapers).toBe(3);
    expect(s.catalogueQuestions).toBe(43);
    expect(s.catalogueNotDirectlyReadable).toBe(1);

    // 3 bank questions: 1 original_platform verified, 1 legacy (no sourceType), 1 AI draft pending license.
    expect(s.withSourceType).toBe(2);
    expect(s.missingSourceType).toBe(1);
    expect(s.withExplanation).toBe(1);
    expect(s.governance.verified).toBe(1);
    expect(s.governance.pendingApproval).toBe(1); // ONLY classified unreviewed (AI draft) — legacy NOT counted here
    expect(s.governance.aiDrafts).toBe(1);
    expect(s.governance.missingTopic).toBe(2);
    expect(s.licenseCleared).toBe(2); // legacy + original_platform
    expect(s.licenseNotCleared).toBe(1); // AI pending licence

    // Official ADMISSION paper's questions must NOT pollute bank governance numbers.
    expect(s.governance.total).toBe(3);

    const waecRow = s.byCategory.find((r) => r.code === 'WAEC');
    expect(waecRow).toMatchObject({ papers: 1, questions: 2 });
    expect(s.byCategory.some((r) => r.code === 'ADMISSION')).toBe(false);

    const mathRow = s.bySubject.find((r) => r.subject === 'Mathematics');
    expect(mathRow).toMatchObject({ papers: 1, questions: 2 });
  });

  it('handles empty inputs safely', () => {
    const s = computePaperQuestionStats([], []);
    expect(s.readablePapers).toBe(0);
    expect(s.bankQuestions).toBe(0);
    expect(s.byCategory).toEqual([]);
    expect(s.bySubject).toEqual([]);
  });
});

describe('computeAttemptStats & computeProfileStats', () => {
  it('computes mean score only from valid submitted attempts and returns null when none', () => {
    const stats = computeAttemptStats([
      { id: 'a1', exam_id: 'e1', profile_id: 'u1', status: 'SUBMITTED', score: 80, total: 100, started_at: null, submitted_at: '2026-12-01T10:00:00Z' },
      { id: 'a2', exam_id: 'e1', profile_id: 'u1', status: 'SUBMITTED', score: '30', total: '100', started_at: null, submitted_at: '2026-12-02T10:00:00Z' },
      { id: 'a3', exam_id: 'e1', profile_id: 'u2', status: 'IN_PROGRESS', score: null, total: null, started_at: '2026-12-03T10:00:00Z', submitted_at: null },
    ]);
    expect(stats.visibleTotal).toBe(3);
    expect(stats.submitted).toBe(2);
    expect(stats.inProgress).toBe(1);
    expect(stats.distinctCandidates).toBe(2);
    expect(stats.meanScorePct).toBe(55);

    expect(computeAttemptStats([]).meanScorePct).toBeNull();
    expect(
      computeAttemptStats([
        { id: 'x', exam_id: null, profile_id: null, status: 'IN_PROGRESS', score: null, total: null, started_at: null, submitted_at: null },
      ]).meanScorePct,
    ).toBeNull();
  });

  it('summarizes visible profiles by role and active status', () => {
    const s = computeProfileStats([
      { id: '1', role: 'APPLICANT', is_active: true },
      { id: '2', role: 'APPLICANT', is_active: true },
      { id: '3', role: 'SUPER_ADMIN', is_active: false },
    ]);
    expect(s.visibleTotal).toBe(3);
    expect(s.activeCount).toBe(2);
    expect(s.inactiveCount).toBe(1);
    expect(s.byRole[0]).toEqual({ role: 'APPLICANT', label: 'Applicant', count: 2 });
  });
});

describe('RESTRICTED_METRICS', () => {
  it('describes RLS/trigger boundaries with explanatory text and never numeric zero values', () => {
    expect(RESTRICTED_METRICS.length).toBeGreaterThanOrEqual(4);
    for (const m of RESTRICTED_METRICS) {
      expect(m.title.length).toBeGreaterThan(5);
      expect(m.reason.length).toBeGreaterThan(20);
      expect(m.unblockedBy.length).toBeGreaterThan(10);
      expect(m.title).not.toBe('0');
    }
  });
});

describe('buildModuleLauncher route-guard & RLS safety', () => {
  // Exact guard roles declared in App.tsx for each route pathname.
  const ROUTE_GUARDS: Record<string, readonly UserRole[] | null> = {
    '/admin/question-bank': EXAM_MANAGER_ROLES,
    '/admin/cbt': EXAM_MANAGER_ROLES,
    '/admin/exams': STAFF_ROLES,
    '/admin': STAFF_ROLES,
    '/admin/reports': STAFF_ROLES,
    '/admin/subscription': STAFF_ROLES,
    '/super/schools': ['SUPER_ADMIN'],
    '/super/plans': ['SUPER_ADMIN'],
    '/super/settings': ['SUPER_ADMIN'],
    '/admin/audit': ADMIN_ROLES,
    '/admin/migration': ADMIN_ROLES,
    '/exams': null,
    '/practice': null,
    '/learning': CANDIDATE_ROLES,
  };

  const ALL_ROLES: UserRole[] = [
    'SUPER_ADMIN',
    'ADMIN',
    'REGISTRAR',
    'EXAM_OFFICER',
    'FINANCE',
    'APPLICANT',
    'STUDENT',
    'PARENT',
  ];

  it('every catalog entry maps to a known route and narrower-or-equal guard roles', () => {
    for (const m of MODULE_CATALOG) {
      const pathname = m.to.split('?')[0]!;
      expect(ROUTE_GUARDS).toHaveProperty(pathname);
      const guard = ROUTE_GUARDS[pathname];
      if (guard !== null && guard !== undefined) {
        expect(m.roles).not.toBeNull();
        for (const r of m.roles ?? []) {
          expect(guard.includes(r)).toBe(true);
        }
      }
    }
  });

  it('every link for every role passes canAccess and its real route guard', () => {
    for (const role of ALL_ROLES) {
      const links = buildModuleLauncher(role);
      expect(links.length).toBeGreaterThan(0);
      for (const m of links) {
        expect(m.roles === null || canAccess(role, m.roles)).toBe(true);
        const pathname = m.to.split('?')[0]!;
        const guard = ROUTE_GUARDS[pathname];
        if (guard) expect(canAccess(role, guard)).toBe(true);
      }
    }
  });

  it('never sends SUPER_ADMIN to STAFF_ROLES-only pages and hides Stage 1 readiness until Stage 0 GO', () => {
    const tos = buildModuleLauncher('SUPER_ADMIN').map((m) => m.to);
    for (const forbidden of ['/admin', '/admin/subscription', '/admin/sittings', '/admin/reports', '/admin/exams']) {
      expect(tos).not.toContain(forbidden);
    }
    expect(tos).toContain('/admin/question-bank?tab=import');
    expect(tos).toContain('/admin/question-bank?tab=explore');
    expect(tos).toContain('/admin/question-bank?tab=activity');
    expect(tos).toContain('/admin/cbt');
    expect(tos).toContain('/admin/audit');
    expect(tos).not.toContain('/admin/migration');
    expect(tos).toContain('/super/schools');
    expect(tos).toContain('/super/plans');
    expect(tos).toContain('/super/settings');
  });

  it('hides Question Bank / CBT builder / Audit from REGISTRAR and FINANCE and admin routes from candidates', () => {
    for (const role of ['REGISTRAR', 'FINANCE'] as UserRole[]) {
      const tos = buildModuleLauncher(role).map((m) => m.to.split('?')[0] ?? '');
      expect(tos).not.toContain('/admin/question-bank');
      expect(tos).not.toContain('/admin/cbt');
      expect(tos).not.toContain('/admin/audit');
      expect(tos).not.toContain('/admin/migration');
      expect(tos).toContain('/admin'); // STAFF_ROLES overview allowed
    }

    for (const role of ['APPLICANT', 'STUDENT', 'PARENT'] as UserRole[]) {
      const tos = buildModuleLauncher(role).map((m) => m.to.split('?')[0] ?? '');
      expect(tos.every((t) => !t.startsWith('/admin') && !t.startsWith('/super'))).toBe(true);
      expect(tos).toContain('/learning');
    }
  });
});
