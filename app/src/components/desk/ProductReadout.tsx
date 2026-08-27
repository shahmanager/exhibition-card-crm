'use client';

/**
 * What the desk actually sells, read out of what the salesperson said.
 *
 * The AI pipeline writes free text into `productsWanted` — "2590 solvent, ten boxes a
 * month". This component shows the catalogue items that text resolves to, and what else
 * those items are compatible with.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Three rules it exists to hold
 *
 * 1. THE MATCH IS ARITHMETIC, NOT A MODEL. Resolution is deterministic string matching
 *    over a hand-authored catalogue (`lib/products/match`). A model read the
 *    conversation; it did not decide what the words mean. That separation is what lets a
 *    demand figure built on these matches be reproducible with every model offline (I1).
 *
 * 2. UNRECOGNISED IS SHOWN, NOT SWALLOWED. The catalogue is seeded from the public
 *    website and is incomplete by construction, so anything unmatched is displayed
 *    verbatim under its own heading. If unrecognised text quietly disappeared, the desk
 *    would slowly stop trusting the section — and worse, a real requirement would be
 *    lost between the transcript and the quotation.
 *
 * 3. SUGGESTIONS ARE COMPATIBILITY, NOT PREDICTION. "Also fits this printer" is a fact
 *    from the compatibility map. It is never phrased as "customers like this also
 *    bought", because at this data volume that would be an association rule computed
 *    from too little history and presented with unearned confidence.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { PackageSearch } from 'lucide-react';

import { CHEMISTRY_LABEL } from '@/lib/products/catalog';
import { readProducts, suggestCompatible } from '@/lib/products/match';

export function ProductReadout({ productsWanted }: { productsWanted: readonly string[] }) {
  if (!productsWanted.length) return null;

  const reading = readProducts(productsWanted);
  const compatible = suggestCompatible(reading);

  // Nothing resolved and nothing left over means there was no product text at all.
  if (!reading.matches.length && !reading.unmatched.length) return null;

  return (
    <div className="space-y-3">
      {reading.matches.length > 0 && (
        <div>
          <p className="text-meta text-text-muted">In the catalogue</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {reading.matches.map((match) => (
              <li
                key={match.item.sku}
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2 py-1 text-body-sm text-text"
                title={`Matched on "${match.matchedText}"`}
              >
                <PackageSearch size={13} strokeWidth={1.75} className="text-text-muted" aria-hidden />
                {match.item.name}
                {match.item.chemistry && (
                  <span className="text-meta text-text-muted">
                    {CHEMISTRY_LABEL[match.item.chemistry]}
                  </span>
                )}
                {/* LOW means the chemistry was named but the specific item was not. Saying
                    so is the difference between a read and a guess. */}
                {match.confidence === 'LOW' && (
                  <span className="text-meta text-warm">family only</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {reading.unmatched.length > 0 && (
        <div>
          <p className="text-meta text-text-muted">
            Not in the catalogue yet — check before quoting
          </p>
          <ul className="mt-1 space-y-0.5">
            {reading.unmatched.map((text) => (
              <li key={text} className="text-body-sm text-text-secondary">
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}

      {compatible.length > 0 && (
        <div>
          <p className="text-meta text-text-muted">Also fits</p>
          <p className="mt-1 text-body-sm text-text-secondary">
            {compatible.map((item) => item.name).join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}
