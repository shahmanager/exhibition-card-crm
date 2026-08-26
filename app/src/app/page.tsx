/**
 * Role router. The only job of `/` is to send a person to their half of the app: a
 * collector to the capture screen, a manager to the dashboard, anyone else to login.
 *
 * This is a convenience, not the security boundary. The boundary is `requireUser` /
 * `requireManager` in every API handler (docs/DECISIONS.md D8) — a collector who types
 * /dashboard directly is stopped by the data layer, not by this redirect.
 */

import { redirect } from 'next/navigation';

export default async function Home() {
  let session = null;

  try {
    const mod = await import('@/lib/auth/session');
    session = await mod.getSession();
  } catch {
    // Auth import/runtime failure denies access and routes to login.
  }

  if (!session) redirect('/login');
  redirect(session.user.role === 'collector' ? '/capture' : '/dashboard');
}
