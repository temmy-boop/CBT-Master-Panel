import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ClipboardCheck,
  Database,
  ChevronDown,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings as SettingsIcon,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/context';
import { useProfile } from '@/auth/useProfile';
import { Badge } from '@/components/ui';
import { MobileBottomNav, type MobileTab } from '@/components/layout/MobileBottomNav';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { cn } from '@/lib/cn';
import { STAGE0_APPROVED } from '@/lib/stage0Gate';

const NAV_GROUPS: { title?: string; items: { to: string; label: string; icon: typeof LayoutDashboard; end: boolean }[] }[] = [
  {
    items: [{ to: '/super', label: 'Control Centre', icon: LayoutDashboard, end: true }],
  },
  {
    title: 'Management',
    items: [
      { to: '/super/schools', label: 'Schools', icon: Building2, end: false },
      { to: '/super/plans', label: 'Plans', icon: Layers, end: false },
      { to: '/admin/question-bank', label: 'Question bank', icon: Database, end: true },
      { to: '/admin/cbt', label: 'CBT builder', icon: ClipboardCheck, end: true },
    ],
  },
  {
    title: 'System',
    items: [
      { to: '/admin/audit', label: 'Audit log', icon: History, end: true },
      ...(STAGE0_APPROVED
        ? [{ to: '/admin/migration', label: 'Stage 1 readiness', icon: GitBranch, end: true }]
        : []),
      { to: '/super/settings', label: 'Settings', icon: SettingsIcon, end: false },
    ],
  },
];

/** The software owner's portal. Separate from any school's admin area. */
export function SuperShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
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

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!sidebarOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSidebarOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const mobileTabs: MobileTab[] = [
    { to: '/super', label: 'Control Centre', icon: LayoutDashboard, end: true },
    { to: '/super/schools', label: 'Schools', icon: Building2 },
    { to: '/admin/question-bank', label: 'Question bank', icon: Database, end: true },
    { to: '/admin/cbt', label: 'CBT builder', icon: ClipboardCheck, end: true },
  ];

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
          'fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between gap-3 border-b border-slate-100 px-5">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/brand/crest.png" alt="" className="h-9 w-9 object-contain" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-plum">CBT Master Panel</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Software owner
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
          {NAV_GROUPS.map((group, index) => (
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
                group.items.map((item) => (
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
          ))}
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
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/super" className="flex items-center gap-2 lg:hidden">
              <img src="/brand/crest.png" alt="" className="h-7 w-7 object-contain" />
              <span className="text-sm font-bold text-plum">CBT Master Panel</span>
            </Link>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <Badge tone="blue">Super Admin</Badge>
            <ThemeToggle className="h-8 w-8 sm:h-9 sm:w-9" />
            <div className="hidden text-right sm:block">
              <p className="max-w-[180px] truncate text-sm font-semibold text-slate-800">
                {profile.data?.full_name ?? session?.user.email}
              </p>
              <p className="max-w-[180px] truncate text-xs text-slate-400">{session?.user.email}</p>
            </div>
            <ShieldCheck className="hidden h-4 w-4 text-plum sm:block" />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8">
          <Outlet />
        </main>
      </div>

      <MobileBottomNav tabs={mobileTabs} onMore={() => setSidebarOpen(true)} />
    </div>
  );
}
