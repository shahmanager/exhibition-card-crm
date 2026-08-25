import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * 16px radius, no border, one soft shadow — one elevation level in the whole app
 * (SPEC_DESIGN). Do not add a border to separate two cards from each other; add space
 * instead. Borders everywhere are what makes a dashboard look like a spreadsheet.
 */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-card bg-surface p-5 shadow-card', className)} {...props} />;
}
