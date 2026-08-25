/**
 * Skeleton rows for the lead list.
 * Shown while PENDING or loading — never a spinner (SPEC_DESIGN).
 * A skeleton shows the shape of what is arriving, making the wait feel shorter.
 */

import { Skeleton } from '@/components/ui/skeleton';

export function LeadCardSkeleton({ label = 'Reading card…' }: { label?: string }) {
  return (
    <div
      className="flex items-start gap-4 rounded-card bg-surface shadow-card px-5 py-4"
      aria-label={label}
      aria-busy="true"
    >
      {/* Avatar placeholder */}
      <Skeleton className="w-10 h-10 rounded-control shrink-0" />

      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-32 rounded" />
          <Skeleton className="h-5 w-16 rounded-lg" />
        </div>
        <Skeleton className="h-3.5 w-48 rounded" />
        <Skeleton className="h-3.5 w-full max-w-sm rounded" />
      </div>

      <Skeleton className="h-3.5 w-12 rounded shrink-0 mt-1" />
    </div>
  );
}

export function LeadTableRowSkeleton() {
  return (
    <tr className="border-b border-border" aria-busy="true">
      <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
      <td className="px-4 py-3"><Skeleton className="h-4 w-24" /></td>
      <td className="px-4 py-3"><Skeleton className="h-5 w-16 rounded-lg" /></td>
      <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
      <td className="px-4 py-3"><Skeleton className="h-4 w-16" /></td>
      <td className="px-4 py-3"><Skeleton className="h-4 w-12" /></td>
    </tr>
  );
}
