import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { AdmissionSession, PortalState, SchoolSettings } from '@/types/database';

export interface SchoolContext {
  school_id: string;
  slug: string | null;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  admissions_open: boolean;
  session: (Pick<
    AdmissionSession,
    'id' | 'name' | 'status' | 'application_fee' | 'pin_price' | 'pin_required' | 'exam_date'
  > & { form_prefix?: string }) | null;
}

/** Branding + current session + admissions switch for the active school. */
export function useSchoolContext(slug?: string | null) {
  return useQuery({
    queryKey: ['school-context', slug ?? 'default'],
    staleTime: 30_000,
    queryFn: async (): Promise<SchoolContext | null> => {
      const { data, error } = await supabase.rpc('school_context', { p_slug: slug ?? null });
      if (error) throw error;
      return (data as SchoolContext | null) ?? null;
    },
  });
}

export function usePortalState() {
  const context = useSchoolContext();
  return {
    data: context.data
      ? ({
          id: 1,
          current_session_id: context.data.session?.id ?? null,
          admissions_open: context.data.admissions_open,
        } as PortalState)
      : null,
    isLoading: context.isLoading,
  };
}

export function useCurrentSession() {
  const context = useSchoolContext();
  return {
    portal: { data: context.data ? { admissions_open: context.data.admissions_open } : null },
    session: {
      data: (context.data?.session ?? null) as unknown as AdmissionSession | null,
      isLoading: context.isLoading,
    },
  };
}

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SchoolSettings | null> => {
      const { data, error } = await supabase
        .from('settings')
        .select(
          'id, school_name, short_name, address, phone, email, website, logo_url, primary_color, accent_color, registrar_name, registrar_title, practice_pin_price',
        )
        .eq('id', 1)
        .maybeSingle();
      if (error) throw error;
      return (data as SchoolSettings | null) ?? null;
    },
  });
}
