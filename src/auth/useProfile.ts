import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from './context';
import type { Profile, UserRole } from '@/types/database';

const ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'REGISTRAR',
  'EXAM_OFFICER',
  'FINANCE',
  'PARENT',
  'APPLICANT',
  'STUDENT',
];

function asRole(value: unknown): UserRole {
  return typeof value === 'string' && (ROLES as string[]).includes(value)
    ? (value as UserRole)
    : 'APPLICANT';
}

export function useProfile() {
  const { session } = useAuth();
  const userId = session?.user.id;

  return useQuery({
    queryKey: ['profile', userId],
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('id', userId as string)
        .maybeSingle<Profile>();

      if (error) {
        // Fall back to auth metadata so the app remains usable when the
        // profile row/trigger is missing or migrations are not applied yet.
        if (!session?.user) return null;
        const meta = session.user.user_metadata ?? {};
        const appMeta = (session.user.app_metadata ?? {}) as Record<string, unknown>;
        return {
          id: session.user.id,
          full_name: (meta.full_name as string) || (meta.name as string) || session.user.email || null,
          phone: (meta.phone as string) || session.user.phone || null,
          role: asRole(appMeta.role),
          is_active: true,
        };
      }

      if (data) return data;

      // No profile row found: synthesize from auth metadata.
      if (!session?.user) return null;
      const meta = session.user.user_metadata ?? {};
      const appMeta = (session.user.app_metadata ?? {}) as Record<string, unknown>;
      return {
        id: session.user.id,
        full_name: (meta.full_name as string) || (meta.name as string) || session.user.email || null,
        phone: (meta.phone as string) || session.user.phone || null,
        role: asRole(appMeta.role),
        is_active: true,
      };
    },
  });
}
