'use client';

/**
 * The dashboard's operational summary — and its view selector. One control, not two.
 *
 * Replaces "four KPI tiles, then a row of filter pills", which SPEC_DESIGN names as an
 * anti-pattern and which was also literally redundant here: the tiles counted hot and
 * needs-review leads, and the pills directly below filtered to hot and needs-review
 * leads. Merging them means the number a manager reads is the button that shows them
 * the rows behind it, and the count can never disagree with the list (the arithmetic
 * for both comes from `lib/leads/views`).
 *
 * The two trailing segments are deliberately NOT selectable: "today" and "last capture"
 * are situational awareness during an exhibition — is the booth still capturing? — not
 * a filter anyone wants to apply. They are separated by a stronger rule so the
 * difference is visible, not just semantic.
 */

import { DESK_VIEWS, type DeskView } from '@/lib/leads/views';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * The house numeral: Newsreader, tabular, at display size. This is the Ledger
 * signature and the single detail that most separates the product from a generated
 * dashboard — a serif figure at 36px carries authority a sans at 22px cannot buy.
 */
function Value({ children, tone }: { children: React.ReactNode; tone: 'default' | 'active' | 'quiet' }) {
  return (
    <span
      className={cn(
        'figure figure-xl',
        tone === 'active' ? 'text-accent' : tone === 'quiet' ? 'text-text-secondary' : 'text-text',
      )}
    >
      {children}
    </span>
  );
}

export function SummaryStrip({
  view,
  counts,
  capturedToday,
  lastCapturedAt,
  onSelect,
}: {
  view: DeskView;
  counts: Record<DeskView, number>;
  /** From /api/stats/today — genuinely "today", unlike the loaded page. */
  capturedToday: number | null;
  lastCapturedAt: string | null;
  onSelect: (view: DeskView) => void;
}) {
  return (
    <div className="overflow-x-auto scrollbar-none rounded-card border border-border bg-surface">
      <div role="group" aria-label="Lead views" className="flex min-w-max items-stretch">
        {DESK_VIEWS.map((item) => {
          const active = item.id === view;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-pressed={active}
              title={item.hint}
              className={cn(
                'focus-ring relative flex min-w-[7.5rem] flex-col items-start gap-0.5 px-4 py-3 text-left',
                'border-r border-border transition-colors duration-pop',
                active ? 'bg-accent-soft' : 'hover:bg-row-hover',
              )}
            >
              <Value tone={active ? 'active' : 'default'}>{counts[item.id]}</Value>
              <span className={cn('text-meta', active ? 'font-medium text-accent' : 'text-text-muted')}>
                {item.label}
              </span>
              {/* A 2px underline on the active segment, drawn inside the strip so the
                  selection survives horizontal scrolling on a phone. */}
              {active && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
            </button>
          );
        })}

        <div className="flex items-stretch border-l border-border-strong">
          <div className="flex min-w-[7rem] flex-col items-start gap-0.5 px-4 py-3">
            <Value tone="quiet">{capturedToday ?? '—'}</Value>
            <span className="text-meta text-text-muted">Captured today</span>
          </div>
          <div className="flex min-w-[7rem] flex-col items-start gap-0.5 px-4 py-3">
            <span className="figure figure-lg text-text-secondary">
              {lastCapturedAt ? relativeTime(lastCapturedAt) : '—'}
            </span>
            <span className="text-meta text-text-muted">Last capture</span>
          </div>
        </div>
      </div>
    </div>
  );
}
