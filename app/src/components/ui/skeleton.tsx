import { cn } from '@/lib/utils';

/**
 * Skeletons, never spinners, never a blank screen (SPEC_DESIGN). A spinner tells the
 * user nothing about what is arriving; a skeleton shows them its shape, which makes
 * the same wait feel shorter.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-control bg-surface-2', className)} />;
}
