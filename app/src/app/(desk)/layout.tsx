/**
 * Desk Mode route group layout.
 *
 * Guards manager access. The security boundary is `requireManager` in every API handler
 * (AGENTS.md security rule — deny by default). This redirect is a convenience so collectors
 * who type /dashboard are sent to /capture rather than seeing a blank/errored page.
 *
 * Uses a client component (DeskShell) for the sidebar/topbar nav since it needs
 * usePathname to highlight the active route.
 */

import { redirect } from 'next/navigation';
import { DeskShell } from '@/components/desk/Shell';

async function getSession() {
  try {
    const mod = await import('@/lib/auth/session');
    return await mod.getSession();
  } catch {
    return null;
  }
}

export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  // If no session, go to login
  if (!session) redirect('/login');

  // Collectors see the collect mode, not the dashboard
  if (session.user.role !== 'manager') redirect('/capture');

  return <DeskShell>{children}</DeskShell>;
}
