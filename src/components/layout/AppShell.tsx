import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Database,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  FileText,
  ClipboardList,
  ClipboardCheck,
  KeyRound,
  CalendarDays,
  History,
  MapPin,
  BarChart3,
  MessageSquare,
  CreditCard,
  Briefcase,
  GraduationCap,
  Sparkles,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/context';
import { useProfile } from '@/auth/useProfile';
import { ADMIN_ROLES, CANDIDATE_ROLES, EXAM_MANAGER_ROLES, ROLE_LABELS, STAFF_ROLES } from '@/auth/role';
import { useSettings } from '@/hooks/usePortal';
import { Badge, Spinner } from '@/components/ui';
import { MobileBottomNav, type MobileTab } from '@/components/layout/MobileBottomNav';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types/database';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: readonly UserRole[] | null;
  end?: boolean;
}

const NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/super', label: 'Owner Control Centre', icon: ShieldCheck, roles: ['SUPER_ADMIN'], end: true },
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: CANDIDATE_ROLES, end: true },
      { to: '/progress', label: 'My application', icon: FileText, roles: ['APPLICANT'] },
      { to: '/learning', label: 'Learning centre', icon: GraduationCap, roles: CANDIDATE_ROLES, end: true },
      { to: '/learning/practice', label: 'Learning mode', icon: Sparkles, roles: CANDIDATE_ROLES, end: true },
      { to: '/exam?demo=1', label: 'Practice CBT', icon: ClipboardCheck, roles: ['APPLICANT', 'STUDENT'] },
      { to: '/read-cbt-test', label: 'Read CBT Test', icon: BookOpen, roles: ['APPLICANT', 'STUDENT', 'PARENT'] },
      { to: '/admin', label: 'Dashboard', icon: ShieldCheck, roles: STAFF_ROLES, end: true },
    ],
  },
  {
    title: 'Admissions',
    items: [
      { to: '/admin/applications', label: 'Applications', icon: ClipboardList, roles: STAFF_ROLES },
      { to: '/admin/pins', label: 'PINs', icon: KeyRound, roles: ADMIN_ROLES },
      { to: '/admin/sessions', label: 'Sessions', icon: CalendarDays, roles: ADMIN_ROLES },
      { to: '/admin/centres', label: 'Exam centres', icon: MapPin, roles: STAFF_ROLES },
    ],
  },
  {
    title: 'Examinations',
    items: [
      { to: '/admin/exams', label: 'Examinations', icon: ClipboardCheck, roles: STAFF_ROLES },
      { to: '/admin/cbt', label: 'CBT builder', icon: ClipboardCheck, roles: EXAM_MANAGER_ROLES },
      { to: '/admin/question-bank', label: 'Question bank', icon: Database, roles: EXAM_MANAGER_ROLES },
      { to: '/admin/sittings', label: 'Sittings', icon: CalendarDays, roles: STAFF_ROLES },
      { to: '/admin/reports', label: 'Reports', icon: BarChart3, roles: STAFF_ROLES },
    ],
  },
  {
    title: 'Recruitment',
    items: [
      { to: '/admin/recruitment', label: 'Vacancies & candidates', icon: Briefcase, roles: ADMIN_ROLES },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/admin/subscription', label: 'Subscription', icon: CreditCard, roles: STAFF_ROLES },
      ...(STAGE0_APPROVED
        ? [{ to: '/admin/migration', label: 'Migration status', icon: History, roles: ADMIN_ROLES }]
        : []),
      { to: '/admin/notifications', label: 'Notifications', icon: MessageSquare, roles: STAFF_ROLES },
      { to: '/admin/audit', label: 'Audit log', icon: History, roles: ADMIN_ROLES },
    ],
  },
];

export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of NAV_GROUPS) {
      if (!group.title) continue;
      initial[group.title] = group.items.some(
        (item) =>
          location.pathname === item.to ||
          (item.to !== '/' && location.pathname.startsWith(`${item.to}/`)),
      );
    }
    return initial;
  });
  const { session } = useAuth();
  const profile = useProfile();
  const settings = useSettings();
  const role = profile.data?.role ?? null;

  const jobApps = useQuery({
    queryKey: ['my-jobs-nav', session?.user.id],
    enabled: Boolean(session?.user.id),
    queryFn: async (): Promise<unknown[]> => {
      const { data, error } = await supabase.rpc('my_job_applications');
      if (error) throw error;
      return (data ?? []) as unknown[];
    },
  });
  const isJobCandidate = (jobApps.data?.length ?? 0) > 0;

  useEffect(() => {
    setSidebarOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!sidebarOpen && !menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
        setMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, menuOpen]);

  const mobileTabs: MobileTab[] = role === 'SUPER_ADMIN'
    ? [
        { to: '/super', label: 'Control Centre', icon: ShieldCheck, end: true },
        { to: '/admin/question-bank', label: 'Question bank', icon: Database },
        { to: '/admin/cbt', label: 'CBT builder', icon: ClipboardCheck },
        { to: '/admin/audit', label: 'Audit log', icon: History },
      ]
    : role && STAFF_ROLES.includes(role)
    ? [
        { to: '/admin', label: 'Dashboard', icon: ShieldCheck, end: true },
        { to: '/admin/applications', label: 'Applications', icon: ClipboardList },
        { to: '/admin/exams', label: 'Examinations', icon: ClipboardCheck },
        EXAM_MANAGER_ROLES.includes(role)
          ? { to: '/admin/question-bank', label: 'Question bank', icon: Database }
          : { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
      ]
    : [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/learning', label: 'Learning', icon: GraduationCap, end: true },
        { to: '/exam?demo=1', label: 'Practice CBT', icon: ClipboardCheck },
        { to: '/read-cbt-test', label: 'Read CBT', icon: BookOpen },
      ];

  const schoolName = settings.data?.school_name ?? 'CBT Master Panel';
  const displayName = profile.data?.full_name || session?.user.email || 'Account';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');

  async function signOut() {
    await supabase.auth.signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-slate-50">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between gap-3 border-b border-slate-100 px-5">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/brand/cbt-logo.png" alt="CBT Master Panel logo" className="h-10 w-10 object-contain" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-plum">{schoolName || 'CBT Master Panel'}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {isJobCandidate ? 'Recruitment' : 'CBT Practice'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3">
          {NAV_GROUPS.map((group, index) => {
            const items = group.items.filter(
              (item) =>
                (!item.roles || (role && item.roles.includes(role))) &&
                !(isJobCandidate && item.to === '/progress'),
            );
            if (items.length === 0) return null;

            return (
              <div key={group.title ?? `group-${index}`} className="space-y-1">
                {group.title && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenGroups((prev) => ({
                        ...prev,
                        [group.title as string]: !prev[group.title as string],
                      }))
                    }
                    aria-expanded={Boolean(openGroups[group.title])}
                    className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 hover:text-slate-600"
                  >
                    {group.title}
                    <ChevronDown
                      className={cn(
                        'h-3 w-3 transition-transform',
                        openGroups[group.title] && 'rotate-180',
                      )}
                    />
                  </button>
                )}
                {(!group.title || openGroups[group.title]) &&
                  items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-plum/10 text-plum'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                      )
                    }
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/dashboard" className="flex min-w-0 items-center gap-2 lg:hidden">
              <img src="/brand/crest.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
              <span className="max-w-[36vw] truncate text-[13px] font-bold text-plum sm:max-w-none sm:text-sm">
                {schoolName}
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {role && (
              <span className="hidden md:inline-flex">
                <Badge tone="blue">{ROLE_LABELS[role]}</Badge>
              </span>
            )}
            <ThemeToggle className="h-8 w-8 sm:h-9 sm:w-9" />
            <div className="hidden text-right sm:block">
              <p className="max-w-[160px] truncate text-sm font-semibold text-slate-800">
                {displayName}
              </p>
              <p className="max-w-[160px] truncate text-xs text-slate-400">
                {session?.user.email}
              </p>
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((value) => !value)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title={displayName}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-plum text-xs font-bold uppercase text-white transition-colors hover:bg-plum-light"
              >
                {initials || 'U'}
              </button>

              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-hidden
                    tabIndex={-1}
                    onClick={() => setMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default bg-transparent"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
                  >
                    <div className="border-b border-slate-100 px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-slate-800">{displayName}</p>
                      <p className="truncate text-xs text-slate-400">{session?.user.email}</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={signOut}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
            {profile.isLoading && <Spinner className="text-slate-400" />}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8">
          <Outlet />
        </main>
      </div>

      {role && <MobileBottomNav tabs={mobileTabs} onMore={() => setSidebarOpen(true)} />}
    </div>
  );
}

