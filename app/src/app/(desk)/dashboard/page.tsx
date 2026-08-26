/**
 * Dashboard page — server component.
 *
 * Fetches initial data server-side so the page renders with content on first paint
 * (no spinner, no blank screen — SPEC_DESIGN). The client component DashboardClient
 * then takes over and polls for updates every 15 seconds.
 *
 * Graceful degradation: if the database/API is unreachable, the page
 * renders the empty state rather than crashing. This is the correct behaviour per
 * docs/DECISIONS.md D5.
 */

import type { Metadata } from 'next';
import type { LeadSummary, TodayStats } from '@/types';
import { DashboardClient } from '@/components/desk/DashboardClient';

export const metadata: Metadata = {
  title: 'Dashboard — CardDesk',
  description: 'Live exhibition lead dashboard',
};

/** SSR fetch — gracefully returns empty data if the API is not up yet. */
async function fetchInitialData(): Promise<{
  leads: LeadSummary[];
  stats: TodayStats | null;
}> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

    // On the server we call ourselves — include the session cookie via the request
    // context. In Next.js 15 App Router, cookies() is available in server components,
    // but passing them through a fetch() call requires forwarding the cookie header.
    // This fetch is intentionally fire-and-forget on error — the client will poll.
    const [leadsRes, statsRes] = await Promise.all([
      fetch(`${baseUrl}/api/leads?limit=200`, { cache: 'no-store' }),
      fetch(`${baseUrl}/api/stats/today`, { cache: 'no-store' }),
    ]);

    const leads: LeadSummary[] = leadsRes.ok
      ? ((await leadsRes.json()).items ?? [])
      : [];
    const stats: TodayStats | null = statsRes.ok ? await statsRes.json() : null;

    return { leads, stats };
  } catch {
    // Database/API unavailable: preserve a renderable empty state.
    return { leads: [], stats: null };
  }
}

export default async function DashboardPage() {
  const { leads, stats } = await fetchInitialData();

  return <DashboardClient initialLeads={leads} initialStats={stats} />;
}
