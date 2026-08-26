'use client';

/**
 * Dense sortable table row for the lead list toggle view.
 *
 * Supports inline editing of the stage field. A lead can exist with all null extraction
 * fields — every cell has a null-safe fallback. Horizontal scroll lives on the table's
 * own container; the page body never scrolls sideways (SPEC_DESIGN).
 */

import Link from 'next/link';
import { useState } from 'react';
import type { LeadSummary, PipelineStage } from '@/types';
import { TemperaturePill } from '@/components/ui/temperature-pill';
import { LeadTableRowSkeleton } from './LeadSkeleton';
import { PipelineSelector } from './PipelineSelector';
import { displayName, displayCompany, relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SalesIntentPill } from '@/components/ui/sales-intent-pill';

export type SortKey = 'capturedAt' | 'fullName' | 'leadScore' | 'stage';
export type SortDir = 'asc' | 'desc';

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

  if (lead.processingStatus === 'PENDING' || lead.processingStatus === 'PROCESSING') {
    return <LeadTableRowSkeleton />;
  }

  if (lead.processingStatus === 'FAILED') {
    return (
      <tr className="border-b border-border bg-danger/5">
        <td className="px-4 py-3 text-body text-text-muted italic" colSpan={7}>
          Couldn't read this card
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(lead.id)}
              className="ml-3 text-accent underline text-label"
            >
              Retry
            </button>
          )}
        </td>
      </tr>
    );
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

  return (
    <tr
      className={cn(
        'border-b border-border transition-colors duration-tap',
        'hover:bg-surface-2/50',
      )}
    >
      {/* Name */}
      <td className="px-4 py-3 min-w-[160px]">
        <Link
          href={`/leads/${lead.id}`}
          className="text-body text-text hover:text-accent transition-colors duration-tap focus-visible:outline-none focus-visible:underline"
        >
          {displayName(lead.fullName)}
        </Link>
      </td>

      {/* Company */}
      <td className="px-4 py-3 min-w-[140px] text-body text-text-muted">
        <p>{displayCompany(lead.companyName) || <span className="text-border">—</span>}</p>
        {lead.primaryPhone && <p className="mt-1 text-label">{lead.primaryPhone}</p>}
        {lead.primaryEmail && <p className="text-label">{lead.primaryEmail}</p>}
        {lead.website && <p className="text-label">{lead.website}</p>}
      </td>

      {/* Commercial intent and requested products */}
      <td className="px-4 py-3 min-w-[220px]">
        <SalesIntentPill value={lead.intentType} />
        {lead.productsWanted.length > 0 ? (
          <p className="mt-1 text-body font-medium text-text line-clamp-2">{lead.productsWanted.join(' · ')}</p>
        ) : (
          <p className="mt-1 text-label italic text-text-muted">No product need captured</p>
        )}
      </td>

      {/* Temperature */}
      <td className="px-4 py-3">
        <TemperaturePill value={lead.temperature ?? null} />
      </td>

      {/* Score */}
      <td className="px-4 py-3 text-body tabular text-text-muted">
        {lead.leadScore !== null ? lead.leadScore : <span className="text-border">—</span>}
      </td>

      {/* Stage — inline editable */}
      <td className="px-4 py-3 min-w-[140px]">
        <PipelineSelector
          value={lead.stage}
          onChange={handleStageChange}
          disabled={stageSaving}
          compact
        />
      </td>

      {/* Captured */}
      <td className="px-4 py-3 text-body text-text-muted whitespace-nowrap">
        {relativeTime(lead.capturedAt)}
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
  }: {
    k: SortKey;
    children: React.ReactNode;
  }) {
    const active = sortKey === k;
    return (
      <th
        scope="col"
        className="px-4 py-3 text-label uppercase text-text-muted text-left cursor-pointer select-none hover:text-text transition-colors duration-tap"
        onClick={() => onSort(k)}
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        {children}
        {active && (
          <span className="ml-1 text-accent">{sortDir === 'asc' ? '↑' : '↓'}</span>
        )}
      </th>
    );
  }

  return (
    <thead className="border-b border-border">
      <tr>
        <SortTh k="fullName">Name</SortTh>
        <th scope="col" className="px-4 py-3 text-label uppercase text-text-muted text-left">
          Company
        </th>
        <th scope="col" className="px-4 py-3 text-label uppercase text-text-muted text-left">
          What they want
        </th>
        <th scope="col" className="px-4 py-3 text-label uppercase text-text-muted text-left">
          Temp
        </th>
        <SortTh k="leadScore">Score</SortTh>
        <SortTh k="stage">Stage</SortTh>
        <SortTh k="capturedAt">Captured</SortTh>
      </tr>
    </thead>
  );
}
