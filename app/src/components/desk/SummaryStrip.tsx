'use client';

/**
 * The dashboard's operational summary — and its view selector. One control, not two.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why one number is loud and the rest are not
 *
 * This component previously rendered six segments, each a 36px serif numeral over a
 * 12.5px label, in six equal boxes separated by identical hairlines. Every one shouted
 * at the same volume, so none of them shouted: a 36:12.5 ratio applied six times in a
 * row averages out to no hierarchy at all. That was the "looks basic" verdict, and
 * recolouring it did not fix it — taste is a controlled RATIO of quiet to one loud
 * thing, held ruthlessly, not the absence of loudness.
 *
 * So: the SELECTED view's count is the hero at 44px, and every other view is a 12.5px
 * text button on one line beneath it. Switching view moves the loudness, which also
 * gives the selection real weight rather than a tint.
 *
 * It remains one control rather than "stat tiles, then filter pills" — the number a
 * manager reads IS the button that shows the rows behind it, and both come from
 * `lib/leads/views`, so they cannot disagree.
 *
 * The two trailing figures are deliberately not selectable. "Captured today" and "last
 * capture" are situational awareness during an exhibition — is the booth still
 * capturing? — not a filter anyone wants to apply.
 *
 * The rule beneath is the page's one break from the container grid: it runs past the
 * main column's padding to the column edges. A stack of identical full-width rectangles
 * reads as generated no matter how good the palette is; one element that breaks the
 * rhythm reads as drawn, exactly like a rule in a printed ledger.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { DESK_VIEWS, type DeskView } from '@/lib/leads/views';
import { FigureText } from '@/components/ui/figure';
import { count, countWithZero } from '@/lib/number';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export function SummaryStrip({
  view,
  counts,
  capturedToday,
  lastCapturedAt,
  onSelect,
}: {
  view: DeskView;
  counts: Record<DeskView, number>;
  capturedToday: number | null;
  lastCapturedAt: string | null;
  onSelect: (view: DeskView) => void;
}) {
  const active = DESK_VIEWS.find((v) => v.id === view) ?? DESK_VIEWS[DESK_VIEWS.length - 1];
  const others = DESK_VIEWS.filter((v) => v.id !== view);

  return (
    <section aria-label="Lead summary" className="pt-1">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="flex items-baseline gap-3">
          <FigureText figure={countWithZero(counts[active.id])} size="hero" />
          <div>
            <p className="text-card-title text-text">{active.label}</p>
            <p className="text-meta text-text-muted">{active.hint}</p>
          </div>
        </div>

        <dl className="flex items-baseline gap-6">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-meta text-text-muted">Captured today</dt>
            <dd>
              <FigureText figure={count(capturedToday)} size="md" tone="quiet" />
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-meta text-text-muted">Last capture</dt>
            <dd className="text-body-sm text-text-secondary">
              {lastCapturedAt ? relativeTime(lastCapturedAt) : '–'}
            </dd>
          </div>
        </dl>
      </div>

      {/* Every other view, one quiet line. */}
      <div role="group" aria-label="Lead views" className="mt-4 flex flex-wrap items-center gap-x-1 gap-y-1.5">
        {others.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-pressed={false}
            title={item.hint}
            className={cn(
              'focus-ring rounded-control px-2 py-1 text-meta text-text-muted',
              // Hover in at 0ms, out at 120ms: the response to a pointer must be
              // instantaneous, and the release should linger so a fast sweep leaves a
              // trail rather than a strobe.
              'transition-colors duration-pop ease-out hover:duration-0 hover:bg-surface-2 hover:text-text',
            )}
          >
            {item.label}
            <span className="ml-1.5 tabular text-text-secondary">{counts[item.id]}</span>
          </button>
        ))}
        {/* The active view stays present but inert, so the group reads as a complete
            set and the selected item does not vanish from its own control. */}
        <span aria-current="true" className="rounded-control px-2 py-1 text-meta font-medium text-accent">
          {active.label}
          <span className="ml-1.5 tabular">{counts[active.id]}</span>
        </span>
      </div>

      {/* The one break from the container grid. */}
      <div aria-hidden className="-mx-4 mt-4 border-b border-border-strong sm:-mx-6" />
    </section>
  );
}
