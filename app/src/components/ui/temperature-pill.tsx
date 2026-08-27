import { cn } from '@/lib/utils';
import type { Temperature } from '@/types';

/**
 * Priority, as a chip. Used on single-record surfaces only.
 *
 * The 200-row table does NOT use this — there, temperature is a 7px dot in front of the
 * intent text, because three tinted chips per row across 200 rows is the noise
 * SPEC_DESIGN forbids. A chip earns its space when there is exactly one of it on screen.
 *
 * Sentence case, not `HOT`. The uppercase came from a build where every micro-label
 * shouted; a word the reader already understands does not need to.
 *
 * `null` is a real and common input: a lead that has not been processed yet has no
 * temperature (docs/DECISIONS.md D5). It renders as "Reading…" rather than defaulting to
 * Cold, because defaulting would state something untrue about a lead nobody has read.
 */

const LABELS: Record<Temperature, string> = { HOT: 'Hot', WARM: 'Warm', COLD: 'Cold' };
const TONES: Record<Temperature, string> = {
  HOT: 'bg-hot/12 text-hot',
  WARM: 'bg-warm/12 text-warm',
  COLD: 'bg-cold/12 text-cold',
};

export function TemperaturePill({
  value,
  className,
}: {
  value: Temperature | null;
  className?: string;
}) {
  const tone = value ? TONES[value] : 'bg-surface-2 text-text-muted';
  const label = value ? `${LABELS[value]} priority` : 'Reading…';

  return (
    <span className={cn('inline-flex items-center rounded-control px-2 py-0.5 text-meta font-medium', tone, className)}>
      {label}
    </span>
  );
}
