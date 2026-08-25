/**
 * Lead detail page — server component.
 *
 * Fetches the full Lead (including assets with signed URLs and activities) server-side.
 * Passes to the client component LeadDetail for all interactivity.
 *
 * 404 if the lead does not exist or does not belong to the caller's org.
 * All null fields are handled by LeadDetail — see its null-guard documentation.
 */

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { Lead } from '@/types';
import { LeadDetail } from '@/components/desk/LeadDetail';
import { displayName } from '@/lib/format';
import { getSession } from '@/lib/auth/session';
import { getLead } from '@/lib/leads/queries';

interface Props {
  params: Promise<{ id: string }>;
}

async function fetchLead(id: string): Promise<Lead | null> {
  const session = await getSession();
  if (!session || session.user.role !== 'manager') return null;
  return getLead(session.orgId, id);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lead = await fetchLead(id);
  const name = displayName(lead?.extraction?.fullName);
  return {
    title: `${name} — CardDesk`,
    description: lead?.insight?.summary ?? 'Lead detail',
  };
}

export default async function LeadDetailPage({ params }: Props) {
  const { id } = await params;
  const lead = await fetchLead(id);

  if (!lead) notFound();

  return <LeadDetail initialLead={lead} />;
}
