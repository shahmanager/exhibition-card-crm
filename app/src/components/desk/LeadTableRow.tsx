'use client';

/**
 * The dominant lead table row.
 *
 * Column order follows SPEC_DESIGN "Dashboard": priority/intent, person, company,
 * products/need, next action, score, stage, captured, state. That order is the
 * manager's own reading order — why now, who, where from, what they want, what I do,
 * how strong, where it is, when, and is anything wrong.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Two rules this row exists to hold
 *
 * FIXED HEIGHT, ONE LINE PER CELL. The previous version used `align-top` with stacked
 * multi-line cells, so rows varied between roughly 56px and 76px and the eye had no
 * baseline to run along. A uniform 40px row is not a density preference — it is the
 * metronomic rhythm that reads as engineering. Secondary values (phone, email) moved
 * to the lead workspace, where there is room to show them properly.
 *
 * NO PILLS. The row once carried an intent pill, a temperature pill and a review pill
 * side by side: three bordered, tinted, uppercase chips competing for the same glance
 * on every one of 200 rows. Temperature is now a 7px dot in front of the intent text
 * (colour carries urgency, text carries meaning, never colour alone), order-class
 * intent is the one thing in a semantic colour because a confirmed order is the only
 * state worth pulling a manager's eye across the table, and review/processing state
 * lives in its own trailing column where "nothing here" is the common, quiet case.
 *
 * Numeric columns are right-aligned AND so are their headers. A right-aligned value
 * under a left-aligned header is the single most reliable tell of a generated table.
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
import { FigureText } from '@/components/ui/figure';
import { score as scoreFigure } from '@/lib/number';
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
    return <span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full border border-border-strong" />;
  }
  return (
    <span className="shrink-0">
      <span aria-hidden className={cn('block h-[7px] w-[7px] rounded-full', DOT_TONE[value])} />
      <span className="sr-only">{{ HOT: 'Hot', WARM: 'Warm', COLD: 'Cold' }[value]} priority. </span>
    </span>
  );
}

/** One line, truncated, with the full value available on hover. */
function Cell({ text, className }: { text: string | null; className?: string }) {
  if (!text) return <span className="text-text-muted">–</span>;
  return (
    <span className={cn('block truncate', className)} title={text}>
      {text}
    </span>
  );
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
  const intent = lead.intentType ? INTENT_LABELS[lead.intentType] : null;

  return (
    <tr
      className={cn(
        'h-10 border-b border-border align-middle',
        // Hover in at 0ms, out at 120ms. Symmetric timing across 200 rows turns a fast
        // pointer sweep into a strobe.
        'transition-colors duration-pop ease-out hover:duration-0 hover:bg-row-hover',
      )}
    >
      {/* Priority — why this row, now */}
      <td className="px-4">
        <span className="flex items-center gap-2">
          {!failed && <TemperatureDot value={lead.temperature ?? null} />}
          <span
            className={cn(
              'truncate text-body-sm',
              failed ? 'text-text-muted' : isOrder(lead) ? 'font-medium text-success' : 'text-text',
            )}
          >
            {failed ? 'Not read' : (intent ?? 'Not classified')}
          </span>
        </span>
      </td>

      {/* Person */}
      <td className="max-w-0 px-4">
        <Link
          href={`/leads/${lead.id}`}
          className="focus-ring block truncate text-body-sm font-medium text-text underline-offset-2 hover:text-accent hover:underline"
          title={failed ? "Couldn't read this card" : displayName(lead.fullName)}
        >
          {failed ? "Couldn't read this card" : displayName(lead.fullName)}
        </Link>
      </td>

      {/* Company */}
      <td className="max-w-0 px-4 text-body-sm text-text-secondary">
        <Cell text={displayCompany(lead.companyName) || (failed ? 'Photo and note are safe' : null)} />
      </td>

      {/* What they want */}
      <td className="max-w-0 px-4 text-body-sm text-text-secondary">
        <Cell text={lead.productsWanted.length > 0 ? lead.productsWanted.join(' · ') : null} />
      </td>

      {/* Next action */}
      <td className="max-w-0 px-4 text-body-sm text-text-secondary">
        <Cell text={lead.nextAction} />
      </td>

      {/* Score — right-aligned, matching its header */}
      <td className="px-4 text-right">
        <FigureText figure={scoreFigure(failed ? null : lead.leadScore)} size="sm" tone="quiet" />
      </td>

      {/* Stage */}
      <td className="px-4">
        <PipelineSelector value={lead.stage} onChange={handleStageChange} disabled={stageSaving} compact />
      </td>

      {/* Captured — right-aligned, matching its header */}
      <td className="whitespace-nowrap px-4 text-right text-meta text-text-muted">
        <span title={lead.capturedByName}>{relativeTime(lead.capturedAt)}</span>
      </td>

      {/* State — quiet when there is nothing to say */}
      <td className="px-4">
        {failed ? (
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying || !onRetry}
            className="focus-ring inline-flex items-center gap-1.5 rounded-control border border-border px-2 py-0.5 text-meta text-text-secondary transition-colors duration-pop ease-out hover:duration-0 hover:bg-surface-2 disabled:opacity-50"
          >
            <RefreshCw size={12} strokeWidth={1.75} className={retrying ? 'animate-spin' : ''} aria-hidden />
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        ) : lead.needsReview ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-meta text-warm">
            <AlertTriangle size={12} strokeWidth={1.75} aria-hidden />
            Review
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
  function SortTh({
    k,
    children,
    className,
    numeric,
  }: {
    k: SortKey;
    children: React.ReactNode;
    className?: string;
    /** Right-aligns the header to match a right-aligned value column. */
    numeric?: boolean;
  }) {
    const active = sortKey === k;
    return (
      <th
        scope="col"
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('px-4 py-2', numeric ? 'text-right' : 'text-left', className)}
      >
        <button
          type="button"
          onClick={() => onSort(k)}
          className={cn(
            'focus-ring inline-flex items-center gap-1 text-meta font-medium text-text-secondary',
            'transition-colors duration-pop ease-out hover:duration-0 hover:text-text',
          )}
        >
          {children}
          <span aria-hidden className={cn('text-accent', active ? 'opacity-100' : 'opacity-0')}>
            {sortDir === 'asc' ? '↑' : '↓'}
          </span>
        </button>
      </th>
    );
  }

  function Th({ children, className }: { children: React.ReactNode; className?: string }) {
    return (
      <th scope="col" className={cn('px-4 py-2 text-left text-meta font-medium text-text-secondary', className)}>
        {children}
      </th>
    );
  }

  return (
    <thead className="sticky top-14 z-10 bg-surface-2">
      <tr className="border-b border-border-strong">
        <SortTh k="leadScore" className="w-[13%]">Priority</SortTh>
        <SortTh k="fullName" className="w-[15%]">Person</SortTh>
        <Th className="w-[16%]">Company</Th>
        <Th className="w-[18%]">What they want</Th>
        <Th className="w-[19%]">Next action</Th>
        <SortTh k="leadScore" className="w-[6%]" numeric>Score</SortTh>
        <SortTh k="stage" className="w-[8%]">Stage</SortTh>
        <SortTh k="capturedAt" className="w-[7%]" numeric>Captured</SortTh>
        <Th className="w-[6%]">State</Th>
      </tr>
    </thead>
  );
}
