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

interface Props {
  params: Promise<{ id: string }>;
}

async function fetchLead(id: string): Promise<Lead | null> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
    const res = await fetch(`${baseUrl}/api/leads/${id}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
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
