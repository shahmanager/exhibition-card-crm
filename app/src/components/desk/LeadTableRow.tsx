'use client';

/**
 * The dominant lead table row.
 *
 * Column order follows SPEC_DESIGN "Dashboard": priority/intent, person + company,
 * products/need, next action, stage, owner + captured, state. That order is the
 * manager's own reading order — why now, who, what they want, what I do, where it is.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why there are no pills in this row
 *
 * The previous row carried an intent pill, a temperature pill and a review pill side by
 * side: three bordered, tinted, uppercase chips competing for the same glance, on every
 * one of 200 rows. SPEC_DESIGN: "One row should not display three competing pills when
 * text/icon or column placement communicates the state better."
 *
 * So: temperature becomes a 7px dot in front of the intent text (colour carries urgency,
 * text carries meaning, and the pair is never colour-alone). Order-class intent is the
 * one thing rendered in a semantic colour, because a confirmed order is the only row
 * state worth pulling a manager's eye across the table. Review and processing state move
 * to their own trailing column, where "nothing here" is the common, quiet case.
 *
 * Every cell is null-safe: a lead ten seconds old has a photo, a status and a captured
 * time, and nothing else (docs/DECISIONS.md D5).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

import type { LeadSummary, PipelineStage, SalesIntent, Temperature } from '@/types';
import { LeadTableRowSkeleton } from './LeadSkeleton';
import { PipelineSelector } from './PipelineSelector';
import { displayCompany, displayName, relativeTime } from '@/lib/format';
import { isOrder } from '@/lib/leads/views';
import { cn } from '@/lib/utils';

export type SortKey = 'capturedAt' | 'fullName' | 'leadScore' | 'stage';
export type SortDir = 'asc' | 'desc';

const INTENT_LABELS: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'Confirmed order',
  SOFT_ORDER: 'Soft order',
  HOT_ENQUIRY: 'Hot enquiry',
  ENQUIRY: 'Enquiry',
  GENERAL_INTEREST: 'General interest',
  NO_CLEAR_INTENT: 'No clear intent',
};

const DOT_TONE: Record<Temperature, string> = {
  HOT: 'bg-hot',
  WARM: 'bg-warm',
  COLD: 'bg-cold',
};

/** Colour plus an accessible name — never colour alone (AGENTS.md rule 10). */
function TemperatureDot({ value }: { value: Temperature | null }) {
  if (!value) {
    return <span aria-hidden className="mt-1.5 h-[7px] w-[7px] shrink-0 rounded-full border border-border-strong" />;
  }
  const label = { HOT: 'Hot', WARM: 'Warm', COLD: 'Cold' }[value];
  return (
    <span className="mt-1.5 shrink-0">
      <span aria-hidden className={cn('block h-[7px] w-[7px] rounded-full', DOT_TONE[value])} />
      <span className="sr-only">{label} priority. </span>
    </span>
  );
}

function PriorityCell({ lead }: { lead: LeadSummary }) {
  const intent = lead.intentType ? INTENT_LABELS[lead.intentType] : null;
  return (
    <div className="flex items-start gap-2">
      <TemperatureDot value={lead.temperature ?? null} />
      <div className="min-w-0">
        <p className={cn('text-body-sm', isOrder(lead) ? 'font-medium text-success' : 'text-text')}>
          {intent ?? 'Not classified'}
        </p>
        {lead.leadScore !== null && (
          <p className="text-meta text-text-muted">
            <span className="figure figure-md text-text-secondary">{lead.leadScore}</span>
            <span className="ml-1.5">score</span>
          </p>
        )}
      </div>
    </div>
  );
}

function Blank() {
  return <span className="text-text-muted">—</span>;
}

export function LeadTableRow({
  lead,
  onStageChange,
  onRetry,
}: {
  lead: LeadSummary & { processingError?: string | null };
  onStageChange?: (id: string, stage: PipelineStage) => void;
  onRetry?: (id: string) => void;
}) {
  const [stageSaving, setStageSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (lead.processingStatus === 'PENDING' || lead.processingStatus === 'PROCESSING') {
    return <LeadTableRowSkeleton />;
  }

  async function handleStageChange(stage: PipelineStage) {
    if (!onStageChange) return;
    setStageSaving(true);
    try {
      await Promise.resolve(onStageChange(lead.id, stage));
    } finally {
      setStageSaving(false);
    }
  }

  async function handleRetry() {
    if (!onRetry) return;
    setRetrying(true);
    try {
      await Promise.resolve(onRetry(lead.id));
    } finally {
      setRetrying(false);
    }
  }

  const failed = lead.processingStatus === 'FAILED';

  return (
    <tr className="border-b border-border align-top transition-colors duration-pop hover:bg-row-hover">
      {/* Priority — why this row, now */}
      <td className="px-4 py-3">
        {failed ? (
          <p className="text-body-sm text-text-muted">Not read</p>
        ) : (
          <PriorityCell lead={lead} />
        )}
      </td>

      {/* Person + company */}
      <td className="px-4 py-3">
        <Link
          href={`/leads/${lead.id}`}
          className="focus-ring text-body-sm font-medium text-text underline-offset-2 hover:text-accent hover:underline"
        >
          {failed ? "Couldn't read this card" : displayName(lead.fullName)}
        </Link>
        <p className="truncate text-meta text-text-muted">
          {displayCompany(lead.companyName) || (failed ? 'Photo and note are safe' : '—')}
        </p>
        {lead.primaryPhone && <p className="tabular text-meta text-text-muted">{lead.primaryPhone}</p>}
      </td>

      {/* What they want */}
      <td className="px-4 py-3 text-body-sm text-text-secondary">
        {lead.productsWanted.length > 0 ? (
          <span className="line-clamp-2">{lead.productsWanted.join(' · ')}</span>
        ) : (
          <Blank />
        )}
      </td>

      {/* Next action */}
      <td className="px-4 py-3 text-body-sm text-text-secondary">
        {lead.nextAction ? <span className="line-clamp-2">{lead.nextAction}</span> : <Blank />}
      </td>

      {/* Stage */}
      <td className="px-4 py-3">
        <PipelineSelector value={lead.stage} onChange={handleStageChange} disabled={stageSaving} compact />
      </td>

      {/* Owner + captured */}
      <td className="whitespace-nowrap px-4 py-3">
        <p className="text-body-sm text-text-secondary">{lead.capturedByName}</p>
        <p className="text-meta text-text-muted">{relativeTime(lead.capturedAt)}</p>
      </td>

      {/* State — quiet when there is nothing to say */}
      <td className="px-4 py-3">
        {failed ? (
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying || !onRetry}
            className="focus-ring inline-flex items-center gap-1.5 rounded-control border border-border px-2 py-1 text-meta text-text-secondary hover:bg-surface-2 disabled:opacity-50"
          >
            <RefreshCw size={13} strokeWidth={1.75} className={retrying ? 'animate-spin' : ''} aria-hidden />
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        ) : lead.needsReview ? (
          <span className="inline-flex items-center gap-1.5 text-meta text-warm">
            <AlertTriangle size={13} strokeWidth={1.75} aria-hidden />
            Needs review
          </span>
        ) : (
          <span className="sr-only">No action needed</span>
        )}
      </td>
    </tr>
  );
}

export function LeadTableHeader({
  sortKey,
  sortDir,
  onSort,
}: {
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  function SortTh({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) {
    const active = sortKey === k;
    return (
      <th
        scope="col"
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('px-4 py-2.5 text-left', className)}
      >
        <button
          type="button"
          onClick={() => onSort(k)}
          className="focus-ring inline-flex items-center gap-1 text-meta font-medium text-text-secondary hover:text-text"
        >
          {children}
          <span aria-hidden className={cn('text-accent', active ? 'opacity-100' : 'opacity-0')}>
            {sortDir === 'asc' ? '↑' : '↓'}
          </span>
        </button>
      </th>
    );
  }

  return (
    <thead className="sticky top-14 z-10 bg-surface-2">
      <tr className="border-b border-border-strong">
        <SortTh k="leadScore" className="w-[15%]">Priority</SortTh>
        <SortTh k="fullName" className="w-[20%]">Person</SortTh>
        <th scope="col" className="w-[20%] px-4 py-2.5 text-left text-meta font-medium text-text-secondary">
          What they want
        </th>
        <th scope="col" className="w-[20%] px-4 py-2.5 text-left text-meta font-medium text-text-secondary">
          Next action
        </th>
        <SortTh k="stage" className="w-[10%]">Stage</SortTh>
        <SortTh k="capturedAt" className="w-[9%]">Captured</SortTh>
        <th scope="col" className="w-[6%] px-4 py-2.5 text-left text-meta font-medium text-text-secondary">
          State
        </th>
      </tr>
    </thead>
  );
}
