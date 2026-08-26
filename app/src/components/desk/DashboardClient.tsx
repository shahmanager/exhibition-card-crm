'use client';

/**
 * The lead dashboard: one operational summary, one search, one dominant table.
 *
 * The question this screen exists to answer, in the manager's words, is "who needs
 * action, what do they want, and why now?" (SPEC_DESIGN "Dashboard"). Everything here
 * is arranged around answering it without opening a record.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * What changed and why
 *
 * WAS: four KPI tiles → a row of filter pills → 200 identical rounded shadow cards,
 * with a card/table toggle. The tiles counted the same things the pills filtered by,
 * the cards could not be compared to each other because nothing lined up, and the
 * toggle asked the manager to solve a layout problem the viewport already answers.
 *
 * NOW: the summary strip IS the view selector (see SummaryStrip), the table is the only
 * list on a laptop, and the same list renders as items below 1024px where columns
 * cannot align. One control fewer, and the count a manager reads is the button that
 * shows them the rows behind it.
 *
 * NETWORK: view filtering moved into the browser (lib/leads/views) so switching views
 * costs nothing. Only search still hits the server, because `q` also searches the voice
 * transcript and the AI insight. On the free tier that turns five requests per minute
 * of filter-clicking into zero.
 *
 * POLLING: every 15s while the tab is visible, paused when hidden. A laptop left open
 * on the stand overnight must not spend the day's D1 read quota (SPEC_API §Realtime).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Inbox } from 'lucide-react';

import type { LeadSummary, PipelineStage, TodayStats } from '@/types';
import { SummaryStrip } from '@/components/desk/SummaryStrip';
import { SearchBox } from '@/components/desk/SearchBox';
import { LeadCard } from '@/components/desk/LeadCard';
import {
  LeadTableHeader,
  LeadTableRow,
  type SortDir,
  type SortKey,
} from '@/components/desk/LeadTableRow';
import { LeadCardSkeleton } from '@/components/desk/LeadSkeleton';
import {
  DESK_VIEWS,
  DESK_VIEW_PAGE_SIZE,
  countByView,
  filterByView,
  isCapped,
  type DeskView,
} from '@/lib/leads/views';

const POLL_INTERVAL = 15_000;

/** Debounce a value — waits `delay` ms after the last change. */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function DashboardClient({
  initialLeads,
  initialStats,
}: {
  initialLeads: LeadSummary[];
  initialStats: TodayStats | null;
}) {
  const [leads, setLeads] = useState<LeadSummary[]>(initialLeads);
  const [stats, setStats] = useState<TodayStats | null>(initialStats);
  const [view, setView] = useState<DeskView>('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('capturedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const debouncedSearch = useDebounced(search, 300);

  const fetchData = useCallback(
    async (quiet = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!quiet) setLoading(true);
      try {
        const params = new URLSearchParams({ limit: String(DESK_VIEW_PAGE_SIZE) });
        if (debouncedSearch) params.set('q', debouncedSearch);

        const [leadsRes, statsRes] = await Promise.all([
          fetch(`/api/leads?${params}`, { signal: controller.signal }),
          fetch('/api/stats/today', { signal: controller.signal }),
        ]);

        if (!leadsRes.ok) {
          // Surface what the server actually said. A dashboard that silently keeps
          // showing stale rows after its session expired is the masked-error bug this
          // project has already paid for (docs/LEARNING_LOG.md).
          if (leadsRes.status === 401 || leadsRes.status === 403) {
            setLoadError('Your session has expired. Sign in again to load leads.');
          } else {
            const body = (await leadsRes.json().catch(() => null)) as { message?: string } | null;
            setLoadError(body?.message ?? `Could not load leads (${leadsRes.status}).`);
          }
          return;
        }

        const leadsData = await leadsRes.json();
        setLeads(leadsData.items ?? leadsData);
        setLoadError(null);
        // Stats are secondary: a failed stats call must not blank the lead list.
        if (statsRes.ok) setStats(await statsRes.json());
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setLoadError('Cannot reach the server. Check your internet connection.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [debouncedSearch],
  );

  useEffect(() => {
    void fetchData(false);
  }, [fetchData]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      intervalId = setInterval(() => void fetchData(true), POLL_INTERVAL);
    };
    const stop = () => {
      if (intervalId !== null) clearInterval(intervalId);
    };
    function onVisibility() {
      if (document.hidden) {
        stop();
      } else {
        void fetchData(true);
        start();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) start();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      abortRef.current?.abort();
    };
  }, [fetchData]);

  async function handleRetry(leadId: string) {
    try {
      const res = await fetch(`/api/leads/${leadId}/retry`, { method: 'POST' });
      if (!res.ok) {
        setLoadError('Could not start that retry. Try again in a moment.');
        return;
      }
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, processingStatus: 'PROCESSING' } : l)),
      );
      setTimeout(() => void fetchData(true), 3000);
    } catch {
      setLoadError('Could not start that retry. Check your internet connection.');
    }
  }

  async function handleStageChange(leadId: string, stage: PipelineStage) {
    const previous = leads;
    // Optimistic: the select has already moved under the manager's cursor, so the row
    // must agree immediately — and revert visibly if the write fails.
    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, stage } : l)));
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      });
      if (!res.ok) {
        setLeads(previous);
        setLoadError('That stage change was not saved. Try again.');
      }
    } catch {
      setLeads(previous);
      setLoadError('That stage change was not saved. Check your internet connection.');
    }
  }

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  const counts = useMemo(() => countByView(leads), [leads]);

  const visibleLeads = useMemo(() => {
    const filtered = filterByView(view, leads);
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
  }, [leads, view, sortKey, sortDir]);

  const newestCapturedAt = useMemo(
    () =>
      leads.reduce<string | null>(
        (newest, lead) => (!newest || lead.capturedAt > newest ? lead.capturedAt : newest),
        null,
      ),
    [leads],
  );

  const viewLabel = DESK_VIEWS.find((v) => v.id === view)?.label ?? 'All';
  const filtered = view !== 'all' || Boolean(debouncedSearch);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-display text-text">Leads</h1>
        <p className="text-meta text-text-muted">Updates every 15 seconds while this tab is open</p>
      </div>

      <SummaryStrip
        view={view}
        counts={counts}
        capturedToday={stats?.totalToday ?? null}
        lastCapturedAt={newestCapturedAt}
        onSelect={setView}
      />

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-card border border-danger/25 bg-danger/5 px-4 py-3"
        >
          <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-danger" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-body-sm text-text">{loadError}</p>
            <p className="mt-0.5 text-meta text-text-muted">
              Leads already captured are safe. Nothing on this screen has been deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchData(false)}
            className="focus-ring shrink-0 rounded-control border border-border bg-surface px-2.5 py-1 text-meta text-text-secondary hover:bg-surface-2"
          >
            Try again
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[16rem] flex-1">
          <SearchBox value={search} onChange={setSearch} />
        </div>
        <p className="tabular text-meta text-text-muted" aria-live="polite">
          {loading
            ? 'Loading…'
            : `${visibleLeads.length} ${visibleLeads.length === 1 ? 'lead' : 'leads'}${
                view === 'all' ? '' : ` · ${viewLabel}`
              }`}
        </p>
      </div>

      {isCapped(leads) && (
        <p className="text-meta text-text-muted">
          Showing the newest 200 leads. Counts above describe those 200, not the full history.
        </p>
      )}

      {loading && leads.length === 0 ? (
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
          {/* Table on a laptop: aligned columns are the entire point of a list this long. */}
          <div className="hidden overflow-x-auto rounded-card border border-border bg-surface lg:block">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <caption className="sr-only">
                Captured leads, {viewLabel} view, sorted by {sortKey} {sortDir === 'asc' ? 'ascending' : 'descending'}
              </caption>
              <LeadTableHeader sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
              <tbody>
                {visibleLeads.map((lead) => (
                  <LeadTableRow
                    key={lead.id}
                    lead={lead}
                    onStageChange={handleStageChange}
                    onRetry={handleRetry}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Below 1024px the same rows render as items — columns cannot align on a phone. */}
          <div className="space-y-2 lg:hidden">
            {visibleLeads.map((lead) => (
              <LeadCard key={lead.id} lead={lead} onRetry={handleRetry} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Two genuinely different empty states. "No leads match this filter" and "no leads have
 * ever been captured" need different words and a different action; one generic message
 * makes a working dashboard look broken on the first morning of an exhibition.
 */
function EmptyLeads({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface px-6 py-12">
      <Inbox size={22} strokeWidth={1.5} className="text-text-muted" aria-hidden />
      <div>
        <p className="text-section text-text">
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
