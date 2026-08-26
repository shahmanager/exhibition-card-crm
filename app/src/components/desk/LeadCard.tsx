'use client';

/**
 * Lead card — default card view row in the dashboard list.
 *
 * Null-guards every field (docs/DECISIONS.md D5). A lead in its first 10 seconds will
 * have a photo, a status, a captured time, and nothing else — every other field is null.
 *
 * Stagger animation: `style.animationDelay` is set by the parent to 30ms × index,
 * capped at 10 items (SPEC_DESIGN motion).
 */

import Link from 'next/link';
import { ArrowRight, Globe2, Mail, PackageSearch, Phone, User } from 'lucide-react';
import type { LeadSummary } from '@/types';
import { TemperaturePill } from '@/components/ui/temperature-pill';
import { LeadCardSkeleton } from './LeadSkeleton';
import { LeadFailedCard } from './LeadFailedCard';
import { displayName, displayCompany, relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SalesIntentPill } from '@/components/ui/sales-intent-pill';

export function LeadCard({
  lead,
  onRetry,
  style,
}: {
  lead: LeadSummary & { processingError?: string | null };
  onRetry?: (id: string) => void;
  style?: React.CSSProperties;
}) {
  // PENDING: show skeleton with "Reading card…" label
  if (lead.processingStatus === 'PENDING' || lead.processingStatus === 'PROCESSING') {
    return <LeadCardSkeleton label="Reading card…" />;
  }

  // FAILED: show failure card with retry
  if (lead.processingStatus === 'FAILED') {
    return (
      <LeadFailedCard
        lead={lead}
        error={lead.processingError}
        onRetry={onRetry ? () => onRetry(lead.id) : undefined}
        style={style}
      />
    );
  }

  // DONE (or unknown): render the card
  const name = displayName(lead.fullName);
  const company = displayCompany(lead.companyName);

  return (
    <Link
      href={`/leads/${lead.id}`}
      className={cn(
        'flex items-start gap-4 rounded-card bg-surface shadow-card px-5 py-4',
        'transition-all duration-tap ease-out hover:shadow-md hover:bg-surface-2/30',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
        'group',
      )}
      style={style}
      aria-label={`Lead: ${name}${company ? `, ${company}` : ''}`}
    >
      {/* Avatar placeholder — photo is only on the full lead detail */}
      <div
        className="w-10 h-10 rounded-control bg-surface-2 flex items-center justify-center shrink-0"
        aria-hidden
      >
        <User size={18} strokeWidth={1.5} className="text-text-muted" />
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        {/* Name + temperature */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-card-title text-text truncate max-w-[200px]">{name}</span>
          <SalesIntentPill value={lead.intentType} />
          <TemperaturePill value={lead.temperature ?? null} />
          {lead.needsReview && (
            <span className="text-label uppercase text-warm bg-warm/10 rounded-lg px-2 py-0.5">
              Review
            </span>
          )}
        </div>

        {/* Company */}
        {company && (
          <p className="text-body text-text-muted truncate">{company}</p>
        )}

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-label text-text-muted">
          {lead.primaryPhone && (
            <span className="inline-flex items-center gap-1.5"><Phone size={13} />{lead.primaryPhone}</span>
          )}
          {lead.primaryEmail && (
            <span className="inline-flex items-center gap-1.5"><Mail size={13} />{lead.primaryEmail}</span>
          )}
          {lead.website && (
            <span className="inline-flex items-center gap-1.5"><Globe2 size={13} />{lead.website}</span>
          )}
        </div>

        {lead.productsWanted.length > 0 && (
          <div className="mt-2 rounded-control border border-accent/20 bg-accent/5 px-3 py-2">
            <p className="text-label uppercase text-accent">What they want</p>
            <p className="mt-0.5 inline-flex items-start gap-1.5 text-body font-medium text-text">
              <PackageSearch size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <span className="line-clamp-2">{lead.productsWanted.join(' · ')}</span>
            </p>
          </div>
        )}

        {lead.nextAction && (
          <p className="inline-flex items-start gap-1.5 text-label text-text">
            <ArrowRight size={13} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <span><span className="font-medium">Next:</span> {lead.nextAction}</span>
          </p>
        )}

        {/* AI summary */}
        {lead.summary ? (
          <p className="text-body text-text-muted line-clamp-2">{lead.summary}</p>
        ) : (
          <p className="text-body text-text-muted italic">No summary yet</p>
        )}
      </div>

      {/* Captured time — right-aligned */}
      <span className="text-label text-text-muted shrink-0 mt-0.5 group-hover:text-text transition-colors duration-tap">
        {relativeTime(lead.capturedAt)}
      </span>
    </Link>
  );
}
