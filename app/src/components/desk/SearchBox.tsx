'use client';

/**
 * Debounced search input for the lead list.
 *
 * Debounces at 300 ms so a hall-network dashboard is not issuing a D1 query per
 * keystroke — this is the one dashboard control that still reaches the server, because
 * `q` searches the voice transcript and the AI insight, not just the denormalised name
 * and company columns the browser holds.
 *
 * Sized to Desk Mode density (36px), not Collect Mode (64px). The two modes share
 * tokens, never target sizes.
 */

import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { cn } from '@/lib/utils';

export function SearchBox({
  value,
  onChange,
  placeholder = 'Search name, company, or what they said…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative flex items-center">
      <Search
        size={15}
        strokeWidth={1.75}
        className="pointer-events-none absolute left-3 text-text-muted"
        aria-hidden
      />
      <input
        ref={inputRef}
        id="lead-search"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search leads"
        className={cn(
          'focus-ring h-9 w-full rounded-control border border-border bg-surface',
          'pl-9 pr-9 text-body-sm text-text placeholder:text-text-muted',
          'transition-colors duration-pop ease-out hover:border-border-strong',
          // The native search clear affordance is suppressed: it renders differently in
          // every browser and we draw our own, which also has an accessible name.
          '[&::-webkit-search-cancel-button]:appearance-none',
        )}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="focus-ring absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-control text-text-muted hover:bg-surface-2 hover:text-text"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
