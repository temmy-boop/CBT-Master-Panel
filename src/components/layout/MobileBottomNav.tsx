import { NavLink } from 'react-router-dom';
import { Menu, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface MobileTab {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

/** Touch-friendly bottom navigation for phones; hidden on tablet/desktop where the sidebar is visible. */
export function MobileBottomNav({
  tabs,
  onMore,
}: {
  tabs: MobileTab[];
  onMore: () => void;
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      data-testid="mobile-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] lg:hidden"
    >
      <div className="grid grid-cols-5">
        {tabs.slice(0, 4).map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-center transition-colors',
                isActive ? 'bg-plum/10 text-plum' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900',
              )
            }
          >
            <tab.icon className="h-5 w-5 shrink-0" />
            <span className="w-full truncate text-[10px] font-bold leading-none">{tab.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onMore}
          aria-label="More navigation"
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-center text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span className="text-[10px] font-bold leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
