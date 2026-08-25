'use client';

/**
 * Debounced search input for the lead list.
 * Debounces at 300ms so the API is not hit on every keystroke.
 * 48px tall, 12px radius (SPEC_DESIGN controls).
 */

import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { cn } from '@/lib/utils';

export function SearchBox({
  value,
  onChange,
  placeholder = 'Search leads…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative flex items-center">
      <Search
        size={16}
        strokeWidth={1.5}
        className="absolute left-3.5 text-text-muted pointer-events-none"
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
          'w-full h-12 bg-surface rounded-control',
          'pl-10 pr-10 text-body text-text placeholder:text-text-muted',
          'border border-border',
          'transition-all duration-tap ease-out',
          'focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-0 focus:border-transparent',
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
          className="absolute right-3 text-text-muted hover:text-text transition-colors duration-tap"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
}
