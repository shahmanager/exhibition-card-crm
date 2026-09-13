/**
 * The house numeral, rendered.
 *
 * One component so the four rules of figure typography are applied everywhere rather
 * than remembered per screen:
 *
 * 1. The unit and any currency glyph are set at 0.68em in muted ink. `92 score` at one
 *    size in one colour reads as a phrase; sized apart, it reads as a quantity.
 * 2. The fraction is set at 0.78em and muted, so `12.46` reads as a bold 12 with a
 *    quiet .46 rather than four digits of equal importance.
 * 3. Tabular figures in columns (this component); PROPORTIONAL figures inside running
 *    prose (the brief uses plain text, deliberately) — mechanically-spaced digits in a
 *    sentence look broken.
 * 4. A blank value is an en dash in muted ink, never `0` and never an empty cell.
 *
 * Colour is never applied by magnitude. A column of numbers coloured by size is a heat
 * map nobody asked for; `tone` exists only for state that is already semantic.
 */

import type { Figure } from '@/lib/number';
import { figureText } from '@/lib/number';
import { cn } from '@/lib/utils';

export function FigureText({
  figure,
  size = 'md',
  tone = 'default',
  className,
}: {
  figure: Figure;
  /** `hero` is the ONE dominant number on a screen. There is never a second one. */
  size?: 'hero' | 'lg' | 'md' | 'sm';
  tone?: 'default' | 'accent' | 'quiet';
  className?: string;
}) {
  const sizeClass = { hero: 'figure-hero', lg: 'figure-lg', md: 'figure-md', sm: 'figure-sm' }[size];
  const toneClass =
    tone === 'accent' ? 'text-accent' : tone === 'quiet' ? 'text-text-muted' : 'text-text';

  if (figure.blank) {
    return (
      <span className={cn('figure', sizeClass, 'text-text-muted', className)} aria-label="No value">
        {figure.value}
      </span>
    );
  }

  return (
    <span className={cn('figure', sizeClass, toneClass, className)} aria-label={figureText(figure)}>
      {figure.prefix && <span className="figure-unit" aria-hidden>{figure.prefix}</span>}
      <span aria-hidden>{figure.value}</span>
      {figure.fraction && (
        <span className="figure-fraction" aria-hidden>.{figure.fraction}</span>
      )}
      {figure.suffix && (
        <span className="figure-unit" aria-hidden>
          {figure.suffix.length <= 2 ? figure.suffix : <>&nbsp;{figure.suffix}</>}
        </span>
      )}
    </span>
  );
}
