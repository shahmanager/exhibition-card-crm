/**
 * All leads — the full sortable, searchable table. Server component.
 *
 * Sits alongside `leads/[id]/page.tsx`, which is the single-lead workspace. This is the
 * screen Today links to when a manager wants to compare rather than be told.
 */

import type { Metadata } from 'next';
import { LeadsClient } from '@/components/desk/LeadsClient';
import { loadInitialLeads } from '@/lib/desk/initial-leads';

export const metadata: Metadata = {
  title: 'All leads — CardDesk',
  description: 'Every captured lead, sortable and searchable.',
};

export default async function LeadsPage() {
  const { leads } = await loadInitialLeads();

  return <LeadsClient initialLeads={leads} />;
}
