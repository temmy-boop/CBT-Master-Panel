import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui';
import { canAccess, homeFor, roleFromAuth, ROLE_LABELS } from '@/auth/role';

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
