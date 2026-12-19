import type { UserRole } from '@/types/database';

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrator',
  ADMIN: 'Administrator',
  REGISTRAR: 'Registrar',
  EXAM_OFFICER: 'Exam Officer',
  FINANCE: 'Finance Officer',
  PARENT: 'Parent / Guardian',
  APPLICANT: 'Applicant',
  STUDENT: 'Student',
};

/** Landing route for each role after sign-in. */
export function homeFor(role: UserRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return '/super';
    case 'ADMIN':
    case 'REGISTRAR':
    case 'EXAM_OFFICER':
    case 'FINANCE':
      return '/admin';
    case 'STUDENT':
    case 'APPLICANT':
    case 'PARENT':
    default:
      return '/exam?demo=1';
  }
}

export function canAccess(role: UserRole | null | undefined, allowed: readonly UserRole[]): boolean {
  if (!role) return false;
  return allowed.includes(role);
}

export const STAFF_ROLES: readonly UserRole[] = [
  'ADMIN',
  'REGISTRAR',
  'EXAM_OFFICER',
  'FINANCE',
];

export const ADMIN_ROLES: readonly UserRole[] = ['SUPER_ADMIN', 'ADMIN'];

/** Software owner only. */
export const SUPER_ONLY: readonly UserRole[] = ['SUPER_ADMIN'];

/** Roles that use the applicant/learner dashboard rather than the staff console. */
export const CANDIDATE_ROLES: readonly UserRole[] = ['APPLICANT', 'STUDENT', 'PARENT'];
