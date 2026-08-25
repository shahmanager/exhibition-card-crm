import { cn } from '@/lib/utils';
import type { Temperature } from '@/types';

/**
 * The only colour in the app besides the accent, and the component most likely to be
 * reimplemented inconsistently by four different agents. Use this one — do not write
 * your own pill.
 *
 * 12% tinted background with full-opacity text (SPEC_DESIGN). A solid saturated block
 * shouts, and at 200 rows it makes the list unreadable.
 *
 * `null` is a real and common input: a lead that has not been processed yet has no
 * temperature (docs/DECISIONS.md D5). It renders as a neutral "Reading…" chip rather
 * than defaulting to COLD — defaulting would tell the manager something untrue about
 * a lead nobody has looked at yet.
 */
export function TemperaturePill({
  value,
  className,
}: {
  value: Temperature | null;
  className?: string;
}) {
  if (!value) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-lg bg-surface-2 px-2 py-1 text-label uppercase text-text-muted',
          className,
        )}
      >
        Reading…
      </span>
    );
  }

  const tone = {
    HOT: 'bg-hot/12 text-hot',
    WARM: 'bg-warm/12 text-warm',
    COLD: 'bg-cold/12 text-cold',
  }[value];

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-lg px-2 py-1 text-label uppercase',
        tone,
        className,
      )}
    >
      {value}
    </span>
  );
}
