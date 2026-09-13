/**
 * Server-side first paint for the two lead screens.
 *
 * Loads the newest page of leads straight from D1 using the caller's own session, so
 * the first paint has real content and the client hook takes over from there.
 *
 * Why not a self-`fetch` of `/api/leads`: the previous dashboard did exactly that, and
 * a server-side `fetch` to our own origin carries no cookie, so `requireManager()`
 * answered 401 every time and the SSR pass silently returned an empty list. The page
 * looked like it worked because the client hook refilled it a moment later — the only
 * visible symptom was a flash of the empty state on every load, and a wasted round
 * trip. The lead-detail page already reads the database directly for this reason
 * (tests/lead-detail-production.test.ts).
 *
 * Failure mode: returns an empty array rather than throwing. A dead first paint must
 * degrade to the client fetch, not to an error page — the manager can still work.
 */

import type { LeadSummary } from '@/types';
import { DESK_VIEW_PAGE_SIZE } from '@/lib/leads/views';

export interface InitialLeads {
  leads: LeadSummary[];
  eventName: string | null;
}

export async function loadInitialLeads(): Promise<InitialLeads> {
  try {
    const [{ getSession }, { listLeadSummaries }, { getWorkspaceSummary }] = await Promise.all([
      import('@/lib/auth/session'),
      import('@/lib/leads/queries'),
      import('@/lib/desk/workspace'),
    ]);

    const session = await getSession();
    if (!session || session.user.role !== 'manager') return { leads: [], eventName: null };

    const [page, workspace] = await Promise.all([
      listLeadSummaries(session.orgId, new URLSearchParams({ limit: String(DESK_VIEW_PAGE_SIZE) })),
      getWorkspaceSummary(session.orgId),
    ]);

    return { leads: page.items as LeadSummary[], eventName: workspace.eventName };
  } catch {
    return { leads: [], eventName: null };
  }
}
