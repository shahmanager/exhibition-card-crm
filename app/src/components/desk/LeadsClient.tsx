'use client';

/**
 * All leads — the dominant table, for when a manager wants to compare rather than be told.
 *
 * Today (TodayBrief) answers "what should I do?". This screen answers "show me
 * everything, my way": every captured lead, sortable, searchable, and filterable by the
 * same saved views the brief counts from. Both read the same feed hook, so a claim on
 * Today and a row count here can never disagree.
 *
 * Layout notes:
 * - The summary strip IS the view selector. Four KPI tiles followed by filter pills
 *   that filter by the same things the tiles count is the anti-pattern SPEC_DESIGN
 *   names; merging them means the number a manager reads is the button that shows the
 *   rows behind it.
 * - Table on ≥1024px, the same rows as list items below it. Aligned columns are the
 *   entire reason to put 200 leads on one screen, and a phone cannot align them.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Inbox } from 'lucide-react';

import type { LeadSummary } from '@/types';
import { SummaryStrip } from '@/components/desk/SummaryStrip';
import { SearchBox } from '@/components/desk/SearchBox';
import { LeadCard } from '@/components/desk/LeadCard';
import { DeskAlert } from '@/components/desk/DeskAlert';
import {
  LeadTableHeader,
  LeadTableRow,
  type SortDir,
  type SortKey,
} from '@/components/desk/LeadTableRow';
import { LeadCardSkeleton } from '@/components/desk/LeadSkeleton';
import { useDebounced, useLeadFeed } from '@/components/desk/use-lead-feed';
import { DESK_VIEWS, countByView, filterByView, isCapped, type DeskView } from '@/lib/leads/views';
import { countCapturedToday } from '@/lib/leads/brief';

export function LeadsClient({ initialLeads }: { initialLeads: LeadSummary[] }) {
  const [view, setView] = useState<DeskView>('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('capturedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const debouncedSearch = useDebounced(search, 300);
  const feed = useLeadFeed({ initialLeads, search: debouncedSearch });

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  const counts = useMemo(() => countByView(feed.leads), [feed.leads]);

  // Counted here, in IST, from the same array the views are filtered from — not read
  // from /api/stats/today, which computes its day boundary in the Worker's UTC clock.
  // Two screens showing different numbers for the word "today" is the exact failure
  // this whole slice is built to avoid.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const capturedToday = useMemo(() => countCapturedToday(feed.leads, Date.now()), [feed.leads]);

  const visibleLeads = useMemo(() => {
    const filtered = filterByView(view, feed.leads);
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'fullName':
          return dir * (a.fullName ?? '').localeCompare(b.fullName ?? '');
        case 'leadScore':
          return dir * ((a.leadScore ?? -1) - (b.leadScore ?? -1));
        case 'stage':
          return dir * a.stage.localeCompare(b.stage);
        default:
          return dir * (new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime());
      }
    });
  }, [feed.leads, view, sortKey, sortDir]);

  const newestCapturedAt = useMemo(
    () =>
      feed.leads.reduce<string | null>(
        (newest, lead) => (!newest || lead.capturedAt > newest ? lead.capturedAt : newest),
        null,
      ),
    [feed.leads],
  );

  const viewLabel = DESK_VIEWS.find((v) => v.id === view)?.label ?? 'All';
  const filtered = view !== 'all' || Boolean(debouncedSearch);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">All leads</h1>
        <p className="text-meta text-text-muted">Updates every 15 seconds while this tab is open</p>
      </header>

      <SummaryStrip
        view={view}
        counts={counts}
        capturedToday={capturedToday}
        lastCapturedAt={newestCapturedAt}
        onSelect={setView}
      />

      {feed.error && (
        <DeskAlert
          message={feed.error}
          onRetry={() => void feed.refresh(false)}
          onDismiss={feed.dismissError}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[16rem] flex-1">
          <SearchBox value={search} onChange={setSearch} />
        </div>
        <p className="text-meta text-text-muted" aria-live="polite">
          {feed.loading ? (
            'Loading…'
          ) : (
            <>
              <span className="figure">{visibleLeads.length}</span>{' '}
              {visibleLeads.length === 1 ? 'lead' : 'leads'}
              {view === 'all' ? '' : ` · ${viewLabel}`}
            </>
          )}
        </p>
      </div>

      {isCapped(feed.leads) && (
        <p className="text-meta text-text-muted">
          Showing the newest 200 leads. Counts above describe those 200, not the full history.
        </p>
      )}

      {feed.loading && feed.leads.length === 0 ? (
        <div className="space-y-2" aria-busy="true">
          <LeadCardSkeleton />
          <LeadCardSkeleton />
          <LeadCardSkeleton />
        </div>
      ) : visibleLeads.length === 0 ? (
        <EmptyLeads
          filtered={filtered}
          onClear={() => {
            setSearch('');
            setView('all');
          }}
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-card border border-border bg-surface lg:block">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <caption className="sr-only">
                Captured leads, {viewLabel} view, sorted by {sortKey}{' '}
                {sortDir === 'asc' ? 'ascending' : 'descending'}
              </caption>
              <LeadTableHeader sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
              <tbody>
                {visibleLeads.map((lead) => (
                  <LeadTableRow
                    key={lead.id}
                    lead={lead}
                    onStageChange={feed.setStage}
                    onRetry={feed.retryLead}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 lg:hidden">
            {visibleLeads.map((lead) => (
              <LeadCard key={lead.id} lead={lead} onRetry={feed.retryLead} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Two genuinely different empty states. "No leads match this view" and "no leads have
 * ever been captured" need different words and a different action; one generic message
 * makes a working dashboard look broken on the first morning of an exhibition.
 */
function EmptyLeads({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface px-6 py-12">
      <Inbox size={22} strokeWidth={1.5} className="text-text-muted" aria-hidden />
      <div>
        <p className="text-card-title text-text">
          {filtered ? 'No leads match this view' : 'No leads captured yet'}
        </p>
        <p className="mt-1 max-w-prose text-body-sm text-text-muted">
          {filtered
            ? 'Clear the search and switch back to All to see every captured lead.'
            : 'Open Add visiting card on a phone at the stand. Photos and voice notes appear here within seconds of capture.'}
        </p>
      </div>
      {filtered ? (
        <button
          type="button"
          onClick={onClear}
          className="focus-ring rounded-control border border-border bg-surface px-3 py-1.5 text-body-sm text-text-secondary hover:bg-surface-2"
        >
          Clear filters
        </button>
      ) : (
        <Link
          href="/capture"
          className="focus-ring rounded-control bg-accent px-3 py-1.5 text-body-sm font-medium text-accent-fg hover:bg-accent/90"
        >
          Add visiting card
        </Link>
      )}
    </div>
  );
}
