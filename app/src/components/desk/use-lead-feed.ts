'use client';

/**
 * The one lead feed. Both Desk Mode screens that show leads — Today and All leads —
 * read from this hook.
 *
 * It exists because the two screens must never disagree. Today says "2 orders are
 * waiting"; All leads shows the rows. If each screen fetched on its own schedule with
 * its own filters, a manager could read a claim on one screen and count something else
 * on the other, and the brief's credibility is the whole product.
 *
 * Behaviour worth knowing:
 *
 * - ONE request shape: `limit=200` plus an optional `q`. View filtering happens in the
 *   browser (lib/leads/views, lib/leads/brief), so switching views costs nothing and
 *   spends no D1 quota. `q` stays server-side because it also searches the voice
 *   transcript and the AI insight, which the browser does not hold.
 * - POLLING pauses when the tab is hidden. A laptop left open on the stand overnight
 *   must not spend the day's read quota (SPEC_API §Realtime).
 * - ERRORS surface the server's own message, and distinguish an expired session from
 *   an unreachable server. A dashboard that silently keeps showing stale rows after
 *   its session died is the masked-error bug this project has already paid for
 *   (docs/LEARNING_LOG.md).
 * - NO STATS CALL. Every figure Desk Mode shows is now counted from this one array by
 *   lib/leads/views and lib/leads/brief. `/api/stats/today` used to supply "captured
 *   today", but it computes the day boundary in the Worker's own timezone (UTC), so
 *   between midnight and 05:30 IST it disagreed with an IST day — two screens, two
 *   numbers, same word. Dropping it also halves the polling request count.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { LeadSummary, PipelineStage } from '@/types';
import { DESK_VIEW_PAGE_SIZE } from '@/lib/leads/views';

const POLL_INTERVAL = 15_000;

/** Debounce a value — waits `delay` ms after the last change. */
export function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export interface LeadFeed {
  leads: LeadSummary[];
  loading: boolean;
  error: string | null;
  refresh: (quiet?: boolean) => Promise<void>;
  dismissError: () => void;
  retryLead: (leadId: string) => Promise<void>;
  setStage: (leadId: string, stage: PipelineStage) => Promise<void>;
}

export function useLeadFeed({
  initialLeads,
  search = '',
}: {
  initialLeads: LeadSummary[];
  /** Already debounced by the caller. */
  search?: string;
}): LeadFeed {
  const [leads, setLeads] = useState<LeadSummary[]>(initialLeads);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(
    async (quiet = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!quiet) setLoading(true);
      try {
        const params = new URLSearchParams({ limit: String(DESK_VIEW_PAGE_SIZE) });
        if (search) params.set('q', search);

        const leadsRes = await fetch(`/api/leads?${params}`, { signal: controller.signal });

        if (!leadsRes.ok) {
          if (leadsRes.status === 401 || leadsRes.status === 403) {
            setError('Your session has expired. Sign in again to load leads.');
          } else {
            const body = (await leadsRes.json().catch(() => null)) as { message?: string } | null;
            setError(body?.message ?? `Could not load leads (${leadsRes.status}).`);
          }
          return;
        }

        const data = await leadsRes.json();
        setLeads(data.items ?? data);
        setError(null);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError('Cannot reach the server. Check your internet connection.');
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      intervalId = setInterval(() => void refresh(true), POLL_INTERVAL);
    };
    const stop = () => {
      if (intervalId !== null) clearInterval(intervalId);
    };
    function onVisibility() {
      if (document.hidden) {
        stop();
      } else {
        void refresh(true);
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
  }, [refresh]);

  const retryLead = useCallback(
    async (leadId: string) => {
      try {
        const res = await fetch(`/api/leads/${leadId}/retry`, { method: 'POST' });
        if (!res.ok) {
          setError('Could not start that retry. Try again in a moment.');
          return;
        }
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, processingStatus: 'PROCESSING' } : l)),
        );
        setTimeout(() => void refresh(true), 3000);
      } catch {
        setError('Could not start that retry. Check your internet connection.');
      }
    },
    [refresh],
  );

  /**
   * Optimistic, with a visible revert. The select has already moved under the
   * manager's cursor, so the row must agree immediately — and must visibly go back if
   * the write fails, rather than leaving the screen claiming something the database
   * does not hold.
   */
  const setStage = useCallback(async (leadId: string, stage: PipelineStage) => {
    let previous: LeadSummary[] = [];
    setLeads((prev) => {
      previous = prev;
      return prev.map((l) => (l.id === leadId ? { ...l, stage } : l));
    });
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      });
      if (!res.ok) {
        setLeads(previous);
        setError('That stage change was not saved. Try again.');
      }
    } catch {
      setLeads(previous);
      setError('That stage change was not saved. Check your internet connection.');
    }
  }, []);

  return {
    leads,
    loading,
    error,
    refresh,
    dismissError: () => setError(null),
    retryLead,
    setStage,
  };
}
