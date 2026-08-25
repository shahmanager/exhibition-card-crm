'use client';

/**
 * Filter chips: All · Hot · Warm · Cold · Needs follow-up · Review.
 * Renders as a scrollable row so it fits within 375px without wrapping.
 */
import type { Temperature } from '@/types';
import { cn } from '@/lib/utils';

export type FilterValue = 'all' | Temperature | 'needsReview';

const CHIPS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'HOT', label: 'Hot' },
  { value: 'WARM', label: 'Warm' },
  { value: 'COLD', label: 'Cold' },
  { value: 'needsReview', label: 'Needs review' },
];

/** Colour class for a chip, matching the temperature colours and accent. */
function chipClass(value: FilterValue, active: boolean): string {
  if (!active) {
    return 'bg-surface-2 text-text-muted hover:bg-surface-2/70 hover:text-text';
  }
  switch (value) {
    case 'HOT':
      return 'bg-hot/12 text-hot';
    case 'WARM':
      return 'bg-warm/12 text-warm';
    case 'COLD':
      return 'bg-cold/12 text-cold';
    default:
      return 'bg-accent/10 text-accent';
  }
}

export function FilterChips({
  value,
  onChange,
}: {
  value: FilterValue;
  onChange: (v: FilterValue) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filter leads"
      className="flex gap-2 overflow-x-auto scrollbar-none pb-0.5"
    >
      {CHIPS.map((chip) => {
        const active = chip.value === value;
        return (
          <button
            key={chip.value}
            type="button"
            id={`filter-${chip.value}`}
            aria-pressed={active}
            onClick={() => onChange(chip.value)}
            className={cn(
              'shrink-0 rounded-control px-3 py-1.5 text-label uppercase',
              'transition-all duration-tap ease-out',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
              chipClass(chip.value, active),
            )}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
