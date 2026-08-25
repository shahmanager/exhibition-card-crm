/**
 * Team page — shows live lead count per collector, last sync time, and stale alerts.
 *
 * Polls every 15 seconds to stay current — a team member whose phone goes offline
 * mid-session should appear stale within 30 minutes (CollectorStatus.stale).
 */

import type { Metadata } from 'next';
import { TeamPageClient } from './TeamPageClient';
import type { CollectorStatus } from '@/types';

export const metadata: Metadata = {
  title: 'Team — CardDesk',
  description: 'Collector sync status and lead counts',
};

async function fetchTeam(): Promise<CollectorStatus[]> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
    const res = await fetch(`${baseUrl}/api/team`, { cache: 'no-store' });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export default async function TeamPage() {
  const collectors = await fetchTeam();
  return <TeamPageClient initialCollectors={collectors} />;
}
