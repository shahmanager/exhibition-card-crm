/**
 * Desk Mode route group layout.
 *
 * Guards manager access. The security boundary is `requireManager` in every API handler
 * (AGENTS.md security rule — deny by default). This redirect is a convenience so collectors
 * who type /dashboard are sent to /capture rather than seeing a blank/errored page.
 *
 * Resolves the workspace identity (organisation + active exhibition) server-side and
 * hands it to the shell, which is a client component because it needs `usePathname` to
 * mark the current navigation item.
 */

import { redirect } from 'next/navigation';
import { DeskShell } from '@/components/desk/Shell';
import { getWorkspaceSummary } from '@/lib/desk/workspace';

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

  const workspace = await getWorkspaceSummary(session.orgId);

  return (
    <DeskShell workspace={{ ...workspace, userName: session.user.name }}>
      {children}
    </DeskShell>
  );
}
