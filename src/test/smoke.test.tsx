import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui';
import { canAccess, homeFor, roleFromAuth, ROLE_LABELS } from '@/auth/role';
import { DEMO_EXAMS } from '@/data/demoExams';
import { EXAM_CATEGORIES, groupByCategoryAndYear } from '@/lib/examCatalog';

describe('Button', () => {
  it('renders its label', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('is disabled while loading', () => {
    render(<Button loading>Save</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });
});

describe('role helpers', () => {
  it('sends staff to the admin console', () => {
    expect(homeFor('SUPER_ADMIN')).toBe('/super');
    expect(homeFor('REGISTRAR')).toBe('/admin');
    expect(homeFor('FINANCE')).toBe('/admin');
  });

  it('sends applicants and parents to the demo CBT practice', () => {
    expect(homeFor('APPLICANT')).toBe('/exam?demo=1');
    expect(homeFor('PARENT')).toBe('/exam?demo=1');
  });

  it('checks role membership', () => {
    expect(canAccess('ADMIN', ['SUPER_ADMIN', 'ADMIN'])).toBe(true);
    expect(canAccess('APPLICANT', ['SUPER_ADMIN', 'ADMIN'])).toBe(false);
    expect(canAccess(null, ['ADMIN'])).toBe(false);
  });

  it('labels every role', () => {
    expect(ROLE_LABELS.APPLICANT).toBe('Applicant');
    expect(Object.values(ROLE_LABELS)).toHaveLength(8);
  });

  it('prefers the authoritative auth role over user metadata', () => {
    expect(
      roleFromAuth({ app_metadata: { role: 'ADMIN' }, user_metadata: { role: 'APPLICANT' } }),
    ).toBe('ADMIN');
    expect(roleFromAuth({ user_metadata: { role: 'STUDENT' } })).toBe('STUDENT');
    expect(roleFromAuth({ app_metadata: { role: 'UNKNOWN' } })).toBeNull();
    expect(roleFromAuth(null)).toBeNull();
  });
});

describe('exam catalog', () => {
  it('includes BECE, NECO and NABTEB', () => {
    const codes = EXAM_CATEGORIES.map((category) => category.code);
    expect(codes).toContain('BECE');
    expect(codes).toContain('NECO');
    expect(codes).toContain('NABTEB');
  });

  it('keeps demo exams simple and adds the new categories', () => {
    const kinds = DEMO_EXAMS.map((exam) => exam.kind);
    expect(kinds).toContain('BECE');
    expect(kinds).toContain('NECO');
    expect(kinds).toContain('NABTEB');
    expect(DEMO_EXAMS.every((exam) => !('year' in exam))).toBe(true);
  });

  it('groups paid papers by category and year', () => {
    const groups = groupByCategoryAndYear([
      { id: '1', category: 'BECE', year: 2024, title: 'BECE 2024' },
      { id: '2', category: 'BECE', year: 2023, title: 'BECE 2023' },
    ]);
    const bece = groups.find((group) => group.code === 'BECE');

    expect(bece?.years).toEqual([2024, 2023]);
    expect(bece?.papersByYear[2024]).toHaveLength(1);
  });
});
