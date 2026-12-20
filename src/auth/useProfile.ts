import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from './context';
import { roleFromAuth } from './role';
import type { Profile } from '@/types/database';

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

      if (error || !data) {
        // Fall back to the authoritative auth metadata when the profile row
        // is missing or migrations are not applied yet.
        if (!session?.user) return null;
        const meta = session.user.user_metadata ?? {};
        return {
          id: session.user.id,
          full_name: (meta.full_name as string) || (meta.name as string) || session.user.email || null,
          phone: (meta.phone as string) || session.user.phone || null,
          role: roleFromAuth(session.user) ?? 'APPLICANT',
          is_active: true,
        };
      }

      // Auth metadata is authoritative; a stale profile mirror must not
      // send a staff user into the candidate dashboard.
      if (data) {
        const role = roleFromAuth(session?.user) ?? data.role;
        return role === data.role ? data : { ...data, role };
      }
      return data;
    },
  });
}
