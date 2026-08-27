'use client';

/**
 * Collector status card for the Team page.
 *
 * Displays leads captured today, last sync time, and a clear alert when someone
 * has not synced in 30 minutes. The alert is phrased as a problem to act on:
 * "Ramesh's phone hasn't sent anything since 2:40pm — check his network."
 * (SPEC — Team screen)
 *
 * `stale` is computed server-side per CollectorStatus. The timestamp shown is the
 * last sync time in a human-readable relative format.
 */

import { Wifi, WifiOff, User } from 'lucide-react';
import type { CollectorStatus } from '@/types';
import { relativeTime, absoluteTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export function TeamCard({ collector }: { collector: CollectorStatus }) {
  const { name, leadsToday, lastSyncAt, stale } = collector;

  // Format a human-readable "last seen" string for the alert message
  function lastSeenTime(): string {
    if (!lastSyncAt) return 'never';
    const d = new Date(lastSyncAt);
    return d.toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }

  return (
    <div
      className={cn(
        'rounded-card border border-border bg-surface px-5 py-4 space-y-3',
        stale && 'border border-warm/30',
      )}
      aria-label={`${name}: ${leadsToday} leads today`}
    >
      <div className="flex items-center gap-3">
        {/* Avatar placeholder */}
        <div
          className={cn(
            'w-10 h-10 rounded-full flex items-center justify-center shrink-0',
            stale ? 'bg-warm/10' : 'bg-accent/10',
          )}
          aria-hidden
        >
          <User size={18} strokeWidth={1.5} className={stale ? 'text-warm' : 'text-accent'} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-card-title text-text truncate">{name}</p>
          <p className="text-meta text-text-muted">
            {leadsToday} lead{leadsToday !== 1 ? 's' : ''} today
          </p>
        </div>

        {/* Sync indicator */}
        {stale ? (
          <WifiOff
            size={18}
            strokeWidth={1.5}
            className="text-warm shrink-0"
            aria-label="Not syncing"
          />
        ) : (
          <Wifi
            size={18}
            strokeWidth={1.5}
            className="text-success shrink-0"
            aria-label="Active"
          />
        )}
      </div>

      {/* Last sync */}
      <p className="text-meta text-text-muted">
        Last sync: {lastSyncAt ? relativeTime(lastSyncAt) : 'never'}
        {lastSyncAt && (
          <span className="ml-1 text-text-muted/60">
            ({absoluteTime(lastSyncAt)})
          </span>
        )}
      </p>

      {/* Stale alert — phrased as a problem to act on (spec) */}
      {stale && (
        <div
          className="rounded-control bg-warm/8 border border-warm/20 px-3 py-2"
          role="alert"
        >
          <p className="text-meta text-warm">
            {name}&apos;s phone hasn&apos;t sent anything since {lastSeenTime()} — check their
            network.
          </p>
        </div>
      )}
    </div>
  );
}
