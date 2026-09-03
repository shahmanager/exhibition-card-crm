'use client';

/**
 * Team page client — polls /api/team every 15 seconds while visible.
 * Shows stale alerts prominently at the top so the manager can act immediately.
 */

import { useState, useEffect, useCallback } from 'react';
import { Users } from 'lucide-react';
import type { CollectorStatus } from '@/types';
import { TeamCard } from '@/components/desk/TeamCard';
import { EmptyState } from '@/components/ui/empty-state';
import { FigureText } from '@/components/ui/figure';
import { countWithZero } from '@/lib/number';

const POLL_INTERVAL = 15_000;

export function TeamPageClient({
  initialCollectors,
}: {
  initialCollectors: CollectorStatus[];
}) {
  const [collectors, setCollectors] = useState<CollectorStatus[]>(initialCollectors);

  const fetchTeam = useCallback(async () => {
    try {
      const res = await fetch('/api/team');
      if (!res.ok) return;
      setCollectors(await res.json());
    } catch {
      // Network error — keep showing last known state
    }
  }, []);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;

    function startPolling() {
      intervalId = setInterval(fetchTeam, POLL_INTERVAL);
    }
    function stopPolling() {
      if (intervalId !== null) clearInterval(intervalId);
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        stopPolling();
      } else {
        fetchTeam();
        startPolling();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden) startPolling();

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchTeam]);

  // Surface stale collectors at the top
  const staleCollectors = collectors.filter((c) => c.stale);
  const activeCollectors = collectors.filter((c) => !c.stale);
  const leadsToday = collectors.reduce((sum, c) => sum + c.leadsToday, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-6">
        <div>
          <h1 className="font-figure text-display text-text">Team</h1>
          <p className="text-body text-text-muted mt-1">
            Live sync status for your team. Updates every 15 seconds.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <FigureText figure={countWithZero(leadsToday)} size="hero" />
          <p className="mt-1 text-meta text-text-muted">leads today</p>
        </div>
      </div>

      {collectors.length === 0 ? (
        <EmptyState
          icon={Users}
          message="No collectors yet. Add team members in Settings to get started."
        />
      ) : (
        <div className="space-y-4">
          {/* Stale alerts first */}
          {staleCollectors.length > 0 && (
            <div className="space-y-3">
              <p className="text-meta text-warm">Needs attention</p>
              {staleCollectors.map((c) => (
                <TeamCard key={c.userId} collector={c} />
              ))}
            </div>
          )}

          {/* Active collectors */}
          {activeCollectors.length > 0 && (
            <div className="space-y-3">
              {staleCollectors.length > 0 && (
                <p className="text-meta text-text-muted">Active</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeCollectors.map((c) => (
                  <TeamCard key={c.userId} collector={c} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
