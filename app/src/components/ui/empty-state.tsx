'use client';

import type { LucideIcon } from 'lucide-react';
import { Button } from './button';

/**
 * Every empty state in this app is designed, not blank (SPEC_DESIGN). The zero-lead
 * dashboard is the first thing a prospective client sees — it must look intentional
 * and inviting rather than broken.
 *
 * Write a real sentence: "No leads yet. Hand a phone to your team and start
 * capturing." Never "No data".
 */
export function EmptyState({
  icon: Icon,
  message,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Icon size={40} strokeWidth={1.5} className="text-text-muted" />
      <p className="max-w-sm text-body text-text-muted">{message}</p>
      {actionLabel && onAction && <Button onClick={onAction}>{actionLabel}</Button>}
    </div>
  );
}
