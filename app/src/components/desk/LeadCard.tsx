'use client';

/**
 * Lead list item — the narrow-viewport equivalent of a table row, and the shape used
 * for Ask results.
 *
 * Below 1024px the dashboard swaps the table for these; above it, the table wins,
 * because comparison needs aligned columns and a phone cannot give them (SPEC_DESIGN
 * "Comparison needs density").
 *
 * Restyled away from the previous treatment, which was the anti-pattern list in one
 * component: an identical rounded-16 white card with a drop shadow, three uppercase
 * chips on the title line, and the product need boxed in an accent-tinted panel with an
 * accent icon and an accent all-caps heading. The need is the most important text here,
 * so it is now simply the largest, darkest text in the item — emphasis by hierarchy
 * rather than by decoration.
 *
 * Null-guards every field: a lead in its first ten seconds has a photo, a status and a
 * captured time, and nothing else (docs/DECISIONS.md D5).
 */

import Link from 'next/link';
import { AlertTriangle, ArrowRight } from 'lucide-react';

import type { LeadSummary, SalesIntent, Temperature } from '@/types';
import { LeadCardSkeleton } from './LeadSkeleton';
import { LeadFailedCard } from './LeadFailedCard';
import { displayCompany, displayName, relativeTime } from '@/lib/format';
import { isOrder } from '@/lib/leads/views';
import { cn } from '@/lib/utils';

const INTENT_LABELS: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'Confirmed order',
  SOFT_ORDER: 'Soft order',
  HOT_ENQUIRY: 'Hot enquiry',
  ENQUIRY: 'Enquiry',
  GENERAL_INTEREST: 'General interest',
  NO_CLEAR_INTENT: 'No clear intent',
};

const DOT_TONE: Record<Temperature, string> = { HOT: 'bg-hot', WARM: 'bg-warm', COLD: 'bg-cold' };

export function LeadCard({
  lead,
  onRetry,
  style,
}: {
  lead: LeadSummary & { processingError?: string | null };
  onRetry?: (id: string) => void;
  style?: React.CSSProperties;
}) {
  if (lead.processingStatus === 'PENDING' || lead.processingStatus === 'PROCESSING') {
    return <LeadCardSkeleton label="Reading card…" />;
  }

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

  const name = displayName(lead.fullName);
  const company = displayCompany(lead.companyName);
  const intent = lead.intentType ? INTENT_LABELS[lead.intentType] : null;
  const channels = [lead.primaryPhone, lead.primaryEmail, lead.website].filter(Boolean) as string[];

  return (
    <Link
      href={`/leads/${lead.id}`}
      style={style}
      aria-label={`Lead: ${name}${company ? `, ${company}` : ''}`}
      className={cn(
        'focus-ring block rounded-card border border-border bg-surface px-4 py-3',
        'transition-colors duration-pop ease-out hover:border-border-strong hover:bg-row-hover',
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-2 shrink-0">
          <span
            aria-hidden
            className={cn(
              'block h-[7px] w-[7px] rounded-full',
              lead.temperature ? DOT_TONE[lead.temperature] : 'border border-border-strong',
            )}
          />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-card-title text-text">{name}</p>
            <span className="shrink-0 text-meta text-text-muted">{relativeTime(lead.capturedAt)}</span>
          </div>

          <p className="truncate text-meta text-text-muted">
            {[company, ...channels].filter(Boolean).join(' · ') || 'No contact details read'}
          </p>

          {intent && (
            <p className={cn('mt-2 text-meta', isOrder(lead) ? 'font-medium text-success' : 'text-text-muted')}>
              {intent}
              {lead.temperature && <span className="sr-only"> · {lead.temperature} priority</span>}
            </p>
          )}

          {lead.productsWanted.length > 0 ? (
            <p className="mt-0.5 line-clamp-2 text-body font-medium text-text">
              {lead.productsWanted.join(' · ')}
            </p>
          ) : (
            <p className="mt-0.5 text-body-sm text-text-muted">No product need captured</p>
          )}

          {lead.nextAction && (
            <p className="mt-1.5 flex items-start gap-1.5 text-body-sm text-text-secondary">
              <ArrowRight size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-text-muted" aria-hidden />
              <span className="line-clamp-2">{lead.nextAction}</span>
            </p>
          )}

          {lead.summary && (
            <p className="mt-1.5 line-clamp-2 text-body-sm text-text-muted">{lead.summary}</p>
          )}

          {lead.needsReview && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-meta text-warm">
              <AlertTriangle size={13} strokeWidth={1.75} aria-hidden />
              Needs review
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
