/**
 * Single stat tile: big tabular number, small muted label.
 * No chart junk, no gauges (SPEC_DESIGN).
 *
 * Tabular-nums on the number so it does not jitter as it updates (globals.css `.tabular`).
 */
export function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | null;
  /** When true, renders the number in the accent colour — used for "hot" count. */
  accent?: boolean;
}) {
  const display = value === null ? '—' : value.toLocaleString('en-IN');

  return (
    <div
      className="flex flex-col gap-1.5 rounded-card bg-surface shadow-card px-5 py-4 min-w-0"
      aria-label={`${label}: ${display}`}
    >
      <span
        className={[
          'text-title tabular',
          accent ? 'text-accent' : 'text-text',
        ].join(' ')}
      >
        {display}
      </span>
      <span className="text-label uppercase text-text-muted">{label}</span>
    </div>
  );
}
