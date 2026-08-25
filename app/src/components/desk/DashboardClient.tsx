'use client';

/**
 * Dashboard client — stat tiles + filter + search + lead list.
 *
 * Polls /api/leads and /api/stats/today every 15 seconds while the tab is visible.
 * Pauses when hidden — a laptop left open overnight should not hammer the free tier
 * (SPEC_API §Realtime, SPEC — Dashboard).
 *
 * Toggles between card view and dense sortable table view.
 *
 * All four data states are handled:
 *   - Zero leads     → designed empty state
 *   - PENDING lead   → skeleton row
 *   - FAILED lead    → failure card with Retry
 *   - 200 leads      → fast list, no jank
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Camera, LayoutList, Table2, Users } from 'lucide-react';
import type { LeadSummary, TodayStats, PipelineStage } from '@/types';
import { StatTile } from '@/components/desk/StatTile';
import { FilterChips, type FilterValue } from '@/components/desk/FilterChips';
import { SearchBox } from '@/components/desk/SearchBox';
import { LeadCard } from '@/components/desk/LeadCard';
import { LeadTableRow, LeadTableHeader, type SortKey, type SortDir } from '@/components/desk/LeadTableRow';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';

const POLL_INTERVAL = 15_000; // 15 seconds per spec

type ViewMode = 'card' | 'table';

/** Debounce a value — waits `delay` ms after last change. */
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
  const [filter, setFilter] = useState<FilterValue>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [sortKey, setSortKey] = useState<SortKey>('capturedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const debouncedSearch = useDebounced(search, 300);

  // Build query string from filters
  function buildQuery(): string {
    const params = new URLSearchParams();
    if (filter === 'needsReview') {
      params.set('needsReview', 'true');
    } else if (filter !== 'all') {
      params.set('temperature', filter);
    }
    if (debouncedSearch) params.set('q', debouncedSearch);
    params.set('limit', '200');
    return params.toString();
  }

  const fetchData = useCallback(async (quiet = false) => {
    // Cancel any in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (!quiet) setLoading(true);
    try {
      const [leadsRes, statsRes] = await Promise.all([
        fetch(`/api/leads?${buildQuery()}`, { signal: controller.signal }),
        fetch('/api/stats/today', { signal: controller.signal }),
      ]);

      if (!leadsRes.ok || !statsRes.ok) return;

      const leadsData = await leadsRes.json();
      const statsData = await statsRes.json();

      setLeads(leadsData.items ?? leadsData);
      setStats(statsData);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      console.error('[dashboard] poll failed:', err);
    } finally {
      if (!quiet) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, debouncedSearch]);

  // Initial fetch + re-fetch when filters change
  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  // Polling — pause when tab is hidden (saves free-tier quota)
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;

    function startPolling() {
      intervalId = setInterval(() => fetchData(true), POLL_INTERVAL);
    }
    function stopPolling() {
      if (intervalId !== null) clearInterval(intervalId);
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        stopPolling();
      } else {
        fetchData(true); // immediately refresh on tab restore
        startPolling();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden) startPolling();

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      abortRef.current?.abort();
    };
  }, [fetchData]);

  // Retry a failed lead
  async function handleRetry(leadId: string) {
    try {
      const res = await fetch(`/api/leads/${leadId}/retry`, { method: 'POST' });
      if (res.ok) {
        // Optimistically mark it PROCESSING so the skeleton shows
        setLeads((prev) =>
          prev.map((l) =>
            l.id === leadId ? { ...l, processingStatus: 'PROCESSING' } : l,
          ),
        );
        // Re-fetch after a short pause to get updated status
        setTimeout(() => fetchData(true), 3000);
      }
    } catch {
      console.error('[dashboard] retry failed for', leadId);
    }
  }

  // Inline stage change (table view)
  async function handleStageChange(leadId: string, stage: PipelineStage) {
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      });
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, stage } : l)),
        );
      }
    } catch {
      console.error('[dashboard] stage change failed for', leadId);
    }
  }

  // Sort handler
  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  // Client-side sort (server already returns filtered + sorted, but table allows local re-sort)
  const sortedLeads = [...leads].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    switch (sortKey) {
      case 'fullName': {
        const nameA = a.fullName ?? '';
        const nameB = b.fullName ?? '';
        return dir * nameA.localeCompare(nameB);
      }
      case 'leadScore': {
        return dir * ((a.leadScore ?? -1) - (b.leadScore ?? -1));
      }
      case 'stage': {
        return dir * a.stage.localeCompare(b.stage);
      }
      default: {
        return dir * (new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime());
      }
    }
  });

  // Stagger animation: 30ms per item, capped at 10 items (SPEC_DESIGN)
  function staggerStyle(index: number): React.CSSProperties {
    return {
      animationDelay: `${Math.min(index, 10) * 30}ms`,
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-label uppercase text-accent">Exhibition CRM</p>
          <h1 className="mt-1 text-title text-text">Leads</h1>
        </div>
        <Link
          href="/capture"
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-accent px-4 text-body font-medium text-accent-fg transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Camera size={20} strokeWidth={1.5} />
          Add visiting card
        </Link>
      </div>

      {/* ── Stat tiles ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatTile label="Leads today" value={stats?.totalToday ?? null} />
        <StatTile label="Hot" value={stats?.hotCount ?? null} accent />
        <StatTile label="Needs review" value={stats?.needsReviewCount ?? null} />
        <StatTile
          label="Per hour (avg)"
          value={
            stats?.perHour && stats.perHour.length > 0
              ? Math.round(stats.perHour.reduce((s, h) => s + h.count, 0) / stats.perHour.length)
              : null
          }
        />
      </div>

      {/* ── Filter + search + view toggle ── */}
      <div className="space-y-3">
        <div className="flex items-center gap-3 justify-between flex-wrap">
          <FilterChips value={filter} onChange={setFilter} />

          {/* View mode toggle */}
          <div className="flex rounded-control border border-border overflow-hidden shrink-0">
            <button
              id="view-card"
              type="button"
              aria-label="Card view"
              aria-pressed={viewMode === 'card'}
              onClick={() => setViewMode('card')}
              className={cn(
                'px-3 py-1.5 transition-colors duration-tap',
                viewMode === 'card'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-muted hover:text-text',
              )}
            >
              <LayoutList size={16} strokeWidth={1.5} />
            </button>
            <button
              id="view-table"
              type="button"
              aria-label="Table view"
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={cn(
                'px-3 py-1.5 transition-colors duration-tap',
                viewMode === 'table'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-muted hover:text-text',
              )}
            >
              <Table2 size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <SearchBox value={search} onChange={setSearch} />
      </div>

      {/* ── Lead count ── */}
      {!loading && (
        <p className="text-label text-text-muted">
          {sortedLeads.length === 0
            ? 'No leads match this filter'
            : `${sortedLeads.length} lead${sortedLeads.length !== 1 ? 's' : ''}`}
        </p>
      )}

      {/* ── Lead list / table ── */}
      {sortedLeads.length === 0 && !loading ? (
        <EmptyState
          icon={Users}
          message={
            debouncedSearch || filter !== 'all'
              ? 'No leads match this filter. Try a different search or clear the filter.'
              : 'No leads yet. Add your first visiting card and voice note.'
          }
          actionLabel={debouncedSearch || filter !== 'all' ? 'Clear filters' : 'Add visiting card'}
          onAction={
            debouncedSearch || filter !== 'all'
              ? () => {
                  setSearch('');
                  setFilter('all');
                }
              : () => window.location.assign('/capture')
          }
        />
      ) : viewMode === 'card' ? (
        <div className="space-y-3">
          {sortedLeads.map((lead, i) => (
            <LeadCard
              key={lead.id}
              lead={lead}
              onRetry={handleRetry}
              style={staggerStyle(i)}
            />
          ))}
        </div>
      ) : (
        /* Table — horizontal scroll lives on this container, not the page */
        <div className="overflow-x-auto rounded-card border border-border">
          <table className="w-full border-collapse min-w-[640px]">
            <LeadTableHeader
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={handleSort}
            />
            <tbody>
              {sortedLeads.map((lead) => (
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
      )}
    </div>
  );
}
