/**
 * Today — the Desk Mode landing screen. Server component.
 *
 * Kept at `/dashboard` rather than moved to `/today` so every existing bookmark,
 * middleware redirect and sign-in destination keeps working. What changed is what the
 * route renders: the computed day brief instead of a 200-row table. The table now
 * lives at `/leads`.
 *
 * Data is read from D1 directly (see loadInitialLeads) so the first paint has real
 * content; TodayBrief then polls.
 */

import type { Metadata } from 'next';
import { TodayBrief } from '@/components/desk/TodayBrief';
import { loadInitialLeads } from '@/lib/desk/initial-leads';

export const metadata: Metadata = {
  title: 'Today — CardDesk',
  description: 'What was captured today and what is waiting on you.',
};

export default async function TodayPage() {
  const { leads, eventName } = await loadInitialLeads();

  return <TodayBrief initialLeads={leads} eventName={eventName} />;
}
