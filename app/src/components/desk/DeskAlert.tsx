'use client';

/**
 * The one failure banner in Desk Mode.
 *
 * Three rules, all learned the hard way on this project:
 *
 * 1. It shows the SERVER'S message, never a generic one. "Session expired" was once
 *    displayed for a wrong password because the UI discarded what the API actually
 *    said (docs/LEARNING_LOG.md).
 * 2. It always states whether data is safe. A manager who sees an error on a screen
 *    full of leads needs to know in the same glance that nothing has been lost.
 * 3. It offers the way back. An error with no action is a dead end, and a dead end is
 *    what makes someone reload the page and lose their place.
 */

import { AlertCircle } from 'lucide-react';

export function DeskAlert({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-card border border-danger/25 bg-danger/5 px-4 py-3"
    >
      <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-body-sm text-text">{message}</p>
        <p className="mt-0.5 text-meta text-text-muted">
          Leads already captured are safe. Nothing on this screen has been deleted.
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="focus-ring rounded-control border border-border bg-surface px-2.5 py-1 text-meta text-text-secondary hover:bg-surface-2"
          >
            Try again
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="focus-ring rounded-control px-2 py-1 text-meta text-text-muted hover:text-text"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
