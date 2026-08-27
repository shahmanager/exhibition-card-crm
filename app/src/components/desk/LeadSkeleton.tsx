/**
 * Skeleton rows for the lead list.
 *
 * Shown while a lead is PENDING or PROCESSING — never a spinner (SPEC_DESIGN). A
 * skeleton shows the shape of what is arriving, which makes the same wait feel shorter,
 * and in a table it also holds the column widths still so rows do not jump as each
 * lead finishes extraction.
 *
 * The cell count must match LeadTableHeader. A short skeleton row silently collapses
 * the table's column widths for as long as it is on screen.
 */

import { Skeleton } from '@/components/ui/skeleton';

export function LeadCardSkeleton({ label = 'Reading card…' }: { label?: string }) {
  return (
    <div
      className="rounded-card border border-border bg-surface px-4 py-3"
      aria-label={label}
      aria-busy="true"
    >
      <div className="flex items-start gap-2.5">
        <Skeleton className="mt-2 h-[7px] w-[7px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-36 rounded" />
            <Skeleton className="h-3 w-12 rounded" />
          </div>
          <Skeleton className="h-3 w-52 rounded" />
          <Skeleton className="h-4 w-full max-w-xs rounded" />
        </div>
      </div>
    </div>
  );
}

export function LeadTableRowSkeleton() {
  return (
    <tr className="h-10 border-b border-border align-middle" aria-busy="true" aria-label="Reading card…">
      <td className="px-4"><Skeleton className="h-3.5 w-24" /></td>
      <td className="px-4"><Skeleton className="h-3.5 w-28" /></td>
      <td className="px-4"><Skeleton className="h-3.5 w-32" /></td>
      <td className="px-4"><Skeleton className="h-3.5 w-28" /></td>
      <td className="px-4"><Skeleton className="h-3.5 w-32" /></td>
      <td className="px-4"><Skeleton className="ml-auto h-3.5 w-8" /></td>
      <td className="px-4"><Skeleton className="h-5 w-16" /></td>
      <td className="px-4"><Skeleton className="ml-auto h-3.5 w-10" /></td>
      <td className="px-4"><Skeleton className="h-3.5 w-8" /></td>
    </tr>
  );
}
