'use client';

/**
 * Desk Mode shell — sidebar on ≥768px, top bar below that.
 *
 * Owns the navigation that every Desk Mode page lives inside. WP5 will fill the
 * /ask and /review pages but this component controls whether those nav items appear.
 *
 * Max content width 1200px centred (SPEC_DESIGN). Full dark mode via
 * prefers-color-scheme — no toggle in v1 (globals.css).
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Camera,
  Sparkles,
  ClipboardCheck,
  Users,
  Settings,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SignOutButton } from '@/components/auth/SignOutButton';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/capture', label: 'Add visiting card', icon: Camera },
  { href: '/review', label: 'Review', icon: ClipboardCheck },
  { href: '/ask', label: 'Ask', icon: Sparkles },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

function NavLink({
  href,
  label,
  icon: Icon,
  isActive,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  isActive: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-3 rounded-control px-3 py-2.5 text-body',
        'transition-all duration-tap ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
        isActive
          ? 'bg-accent/10 text-accent font-medium'
          : 'text-text-muted hover:bg-surface-2 hover:text-text',
      )}
    >
      <Icon size={20} strokeWidth={1.5} />
      <span>{label}</span>
    </Link>
  );
}

function SidebarNav({ pathname }: { pathname: string }) {
  return (
    <aside
      className="hidden md:flex flex-col w-56 shrink-0 min-h-screen border-r border-border bg-surface px-3 py-6"
      aria-label="Main navigation"
    >
      {/* Brand */}
      <div className="px-3 mb-8">
        <span className="text-card-title text-text font-semibold tracking-tight">
          Card<span className="text-accent">Desk</span>
        </span>
      </div>

      {/* Nav links */}
      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map(({ href, label, icon }) => (
          <NavLink
            key={href}
            href={href}
            label={label}
            icon={icon}
            isActive={pathname === href || (href !== '/dashboard' && pathname.startsWith(href))}
          />
        ))}
      </nav>
      <SignOutButton className="mt-auto w-full justify-start" />
    </aside>
  );
}

function TopBar({ pathname }: { pathname: string }) {
  return (
    <header
      className="md:hidden sticky top-0 z-20 bg-surface border-b border-border"
      aria-label="Main navigation"
    >
      {/* Brand */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border">
        <span className="text-card-title font-semibold tracking-tight">
          Card<span className="text-accent">Desk</span>
        </span>
        <SignOutButton compact />
      </div>

      {/* Nav tabs */}
      <nav className="flex overflow-x-auto scrollbar-none" aria-label="Main">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex flex-col items-center gap-1 px-4 py-3 text-label whitespace-nowrap',
                'transition-colors duration-tap ease-out border-b-2',
                active
                  ? 'border-accent text-accent'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              <Icon size={18} strokeWidth={1.5} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export function DeskShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-bg flex">
      <SidebarNav pathname={pathname} />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar pathname={pathname} />

        {/* Content — max-w-desk centred, 20px screen padding (SPEC_DESIGN) */}
        <main className="flex-1 w-full max-w-desk mx-auto px-5 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
