'use client';

/**
 * Desk Mode shell — the frame every manager screen sits in.
 *
 * Owns navigation, workspace identity, and the command bar. Pages own their own title
 * and toolbar.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Structure and why
 *
 * SIDEBAR (≥1024px, 240px, stable) answers "where am I and where can I go". It carries
 * the workspace identity — org and active event — because a manager running two
 * exhibitions in a month otherwise has no way to tell which dataset is on screen.
 *
 * COMMAND BAR (all sizes) answers "what am I looking at and what can I do". It holds
 * the event context and the one primary action, `Add visiting card`. It deliberately
 * does NOT hold a global search box: the only search this product has is the lead
 * filter on the dashboard, and a search field in the chrome that silently works on one
 * page out of six is a promise the product does not keep. When cross-entity search
 * exists, it belongs here.
 *
 * MOBILE (<1024px) uses a disclosure menu, not a tab strip. The previous build put six
 * icon+label tabs in a horizontally scrolling row: at 390px only three were visible, so
 * half the navigation was undiscoverable, and each tab was a 60px target under the
 * minimum. One button that opens a full list is both smaller in chrome and complete.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import {
  Building2,
  Camera,
  ClipboardCheck,
  type LucideIcon,
  Menu,
  BarChart3,
  MessageSquare,
  MessageSquareText,
  Settings,
  Sunrise,
  SunMedium,
  Table2,
  Users,
  X,
} from 'lucide-react';

import { SignOutButton } from '@/components/auth/SignOutButton';
import { cn } from '@/lib/utils';

export interface WorkspaceContext {
  orgName: string;
  eventName: string | null;
  userName: string;
}

type NavItem = { href: string; label: string; icon: LucideIcon };

/**
 * Two groups, not one flat list of six. "Work" is what a manager touches hourly during
 * an exhibition; "Manage" is what they touch once. Grouping is what lets the sidebar
 * grow past six items later without becoming a wall.
 */
const WORK_NAV: NavItem[] = [
  // Today first, deliberately: it is the screen that answers "what should I do?", and
  // the table below it is the one that answers "show me everything". Ordering them the
  // other way round makes a manager scan 200 rows before being told the four things
  // that matter.
  { href: '/dashboard', label: 'Today', icon: Sunrise },
  { href: '/customers', label: 'Customers', icon: Building2 },
  { href: '/conversations', label: 'Conversations', icon: MessageSquare },
  { href: '/leads', label: 'All leads', icon: Table2 },
  { href: '/capture', label: 'Add visiting card', icon: Camera },
  { href: '/review', label: 'Review', icon: ClipboardCheck },
  { href: '/ask', label: 'Ask', icon: MessageSquareText },
];

const MANAGE_NAV: NavItem[] = [
  // The day report was built and then left unreachable from the navigation for its
  // entire life. A feature nobody can reach does not count as built (CLAUDE.md).
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/report/day', label: 'Day report', icon: SunMedium },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`));
}

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const active = isCurrent(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'focus-ring flex min-h-10 items-center gap-2.5 rounded-control px-2.5 text-body-sm',
        'transition-colors duration-pop ease-out',
        active
          ? 'bg-accent-soft font-medium text-accent'
          : 'text-text-secondary hover:bg-surface-2 hover:text-text',
      )}
    >
      <Icon size={17} strokeWidth={1.75} className={active ? 'text-accent' : 'text-text-muted'} aria-hidden />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/** The one sanctioned uppercase in the system: short, structural, rare. */
function GroupLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-2.5 pb-1.5 text-overline uppercase text-text-muted">{children}</p>;
}

function WorkspaceIdentity({ workspace }: { workspace: WorkspaceContext }) {
  return (
    <div className="min-w-0">
      <p className="text-section text-text">CardDesk</p>
      <p className="truncate text-meta text-text-muted" title={workspace.orgName}>
        {workspace.orgName}
      </p>
    </div>
  );
}

function NavGroups({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <>
      <nav aria-label="Work" className="flex flex-col gap-0.5">
        {WORK_NAV.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="mt-6">
        <GroupLabel>Manage</GroupLabel>
        <nav aria-label="Manage" className="flex flex-col gap-0.5">
          {MANAGE_NAV.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
          ))}
        </nav>
      </div>
    </>
  );
}

function Sidebar({ pathname, workspace }: { pathname: string; workspace: WorkspaceContext }) {
  return (
    <aside
      className="hidden w-60 shrink-0 border-r border-border bg-surface lg:flex lg:flex-col"
      aria-label="Workspace navigation"
    >
      <div className="sticky top-0 flex h-dvh flex-col px-3 py-4">
        <div className="px-2.5 pb-5">
          <WorkspaceIdentity workspace={workspace} />
        </div>

        <NavGroups pathname={pathname} />

        <div className="mt-auto border-t border-border pt-3">
          <p className="truncate px-2.5 text-body-sm font-medium text-text" title={workspace.userName}>
            {workspace.userName}
          </p>
          <p className="px-2.5 text-meta text-text-muted">Manager</p>
          <SignOutButton className="mt-1.5 w-full justify-start text-body-sm" />
        </div>
      </div>
    </aside>
  );
}

export function DeskShell({
  workspace,
  children,
}: {
  workspace: WorkspaceContext;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  // Close on navigation. Without this the sheet stays open over the page the user just
  // asked for, which reads as a dead tap on a phone.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Escape closes the sheet — it is a modal surface and must be dismissible from the
  // keyboard (AGENTS.md rule 10).
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="flex min-h-dvh bg-bg">
      <Sidebar pathname={pathname} workspace={workspace} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 w-full max-w-desk-wide items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls={menuId}
              className="focus-ring -ml-1 inline-flex h-10 w-10 items-center justify-center rounded-control text-text-secondary hover:bg-surface-2 hover:text-text lg:hidden"
            >
              {menuOpen ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
              <span className="sr-only">{menuOpen ? 'Close navigation' : 'Open navigation'}</span>
            </button>

            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm font-medium text-text">
                {workspace.eventName ?? workspace.orgName}
              </p>
              {workspace.eventName && (
                <p className="truncate text-meta text-text-muted lg:hidden">{workspace.orgName}</p>
              )}
            </div>

            <Link
              href="/capture"
              className="focus-ring inline-flex h-9 shrink-0 items-center gap-2 rounded-control bg-accent px-3 text-body-sm font-medium text-accent-fg transition-colors duration-pop hover:bg-accent/90"
            >
              <Camera size={16} strokeWidth={1.75} aria-hidden />
              <span className="hidden sm:inline">Add visiting card</span>
              <span className="sm:hidden">Add</span>
            </Link>
          </div>

          {menuOpen && (
            <div id={menuId} className="border-t border-border bg-surface px-3 py-3 shadow-pop lg:hidden">
              <div className="px-2.5 pb-3">
                <WorkspaceIdentity workspace={workspace} />
              </div>
              <NavGroups pathname={pathname} onNavigate={() => setMenuOpen(false)} />
              <div className="mt-4 border-t border-border pt-3">
                <p className="px-2.5 text-body-sm font-medium text-text">{workspace.userName}</p>
                <SignOutButton className="mt-1.5 w-full justify-start text-body-sm" />
              </div>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-desk-wide flex-1 px-4 py-5 sm:px-6 sm:py-6">{children}</main>
      </div>
    </div>
  );
}
