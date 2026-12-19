import {
  BarChart3,
  House,
  Settings2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { clsx } from 'clsx';
import { Brand } from './Brand';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/history', label: 'Histórico', icon: BarChart3 },
  { to: '/profile', label: 'Perfil', icon: UserRound },
  { to: '/settings', label: 'Ajustes', icon: Settings2 },
];

export function AppLayout() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-ink-950">
      <div className="pointer-events-none fixed inset-0 -z-0" aria-hidden="true">
        <div className="absolute inset-0 bg-grid-faint bg-[size:56px_56px] opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
        <div className="absolute -top-48 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-lime/[0.055] blur-[120px]" />
        <div className="absolute right-[-20%] top-[35%] h-[380px] w-[380px] rounded-full bg-electric/[0.035] blur-[100px]" />
      </div>

      <header className="relative z-20 hidden border-b border-white/[0.055] md:block">
        <div className="mx-auto flex h-[76px] max-w-6xl items-center justify-between px-6">
          <NavLink to="/" aria-label="JumpVision, início">
            <Brand />
          </NavLink>
          <nav className="flex items-center gap-1" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(
                    'rounded-full px-4 py-2 text-sm font-medium transition',
                    isActive
                      ? 'bg-white/[0.08] text-white'
                      : 'text-mist hover:bg-white/[0.045] hover:text-white',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <span className="chip">
            <span className="h-1.5 w-1.5 rounded-full bg-lime" />
            IA no dispositivo
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-32 pt-5 sm:px-6 md:pb-16 md:pt-8">
        <Outlet />
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.07] bg-ink-950/88 px-3 pb-safe pt-2 backdrop-blur-xl md:hidden"
        aria-label="Navegação principal"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(
                    'flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl text-[10px] font-medium transition',
                    isActive ? 'text-lime' : 'text-mist hover:text-white',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={clsx(
                        'flex h-7 w-10 items-center justify-center rounded-full transition',
                        isActive && 'bg-lime/12',
                      )}
                    >
                      <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.3 : 1.8} />
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
