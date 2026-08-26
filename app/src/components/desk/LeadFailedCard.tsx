'use client';

/**
 * Card row for a lead in FAILED processingStatus.
 *
 * Shows: card photo (if present), the note, honest "Couldn't read this card" message,
 * a Retry button, and the real error text — because this is Desk Mode and the manager
 * is allowed to see it; Collect Mode receives recovery language instead.
 *
 * Does NOT show placeholder data. Does NOT mask the error with a generic message.
 */

import { AlertCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { LeadSummary } from '@/types';
import { Button } from '@/components/ui/button';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export function LeadFailedCard({
  lead,
  error,
  onRetry,
  style,
}: {
  lead: LeadSummary & { processingError?: string | null };
  /** Full error text to surface to a manager. */
  error?: string | null;
  onRetry?: () => void;
  style?: React.CSSProperties;
}) {
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    if (!onRetry) return;
    setRetrying(true);
    try {
      await Promise.resolve(onRetry());
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div
      className={cn(
        'flex items-start gap-4 rounded-card bg-surface shadow-card px-5 py-4',
        'border border-danger/20',
      )}
      style={style}
      aria-label="Failed lead"
    >
      <AlertCircle
        size={20}
        strokeWidth={1.5}
        className="text-danger shrink-0 mt-0.5"
        aria-hidden
      />

      <div className="flex-1 min-w-0 space-y-1.5">
        {/* Honest title */}
        <p className="text-body font-medium text-text">Couldn't read this card</p>

        {/* Note if present */}
        {lead.summary && (
          <p className="text-body text-text-muted line-clamp-2">{lead.summary}</p>
        )}

        {/* Captured meta */}
        <p className="text-label text-text-muted">
          Captured by {lead.capturedByName} · {relativeTime(lead.capturedAt)}
        </p>

        {/* Real error text — visible to manager only. */}
        {error && (
          <details className="mt-2">
            <summary className="text-label text-text-muted cursor-pointer select-none">
              Show error detail
            </summary>
            <pre className="mt-2 text-label text-danger bg-danger/5 rounded-control p-3 whitespace-pre-wrap break-all">
              {error}
            </pre>
          </details>
        )}
      </div>

      <div className="shrink-0 flex flex-col items-end gap-2">
        <span className="text-label text-text-muted">{relativeTime(lead.capturedAt)}</span>
        {onRetry && (
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRetry}
            disabled={retrying}
            aria-label="Retry AI extraction"
          >
            <RefreshCw size={14} strokeWidth={1.5} className={retrying ? 'animate-spin' : ''} />
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}
