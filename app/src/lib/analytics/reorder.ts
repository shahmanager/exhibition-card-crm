/**
 * Reorder analytics — the commercial core of a consumables business.
 *
 * A customer running a batch-coding printer burns cartridges on a rhythm. When that
 * rhythm slips, one of two things is true: they are running less, or they are buying
 * from someone else. Both are worth a phone call in the week it happens, and neither is
 * visible in any system this client currently owns.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Everything here is arithmetic
 *
 * No model is involved at any point. Every figure this module produces can be recomputed
 * by hand from the orders table, which is the whole reason it is trustworthy enough to
 * put in front of an owner (invariant I1). A model may later narrate these numbers; it
 * may never be their source.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why the median and not the mean
 *
 * SME order history is lumpy: a customer stocks up before a shutdown, skips a month,
 * doubles an order because a shipment was delayed. A mean interval is dragged around by
 * exactly those events. The median is the interval that actually describes the customer's
 * habit, and with as few as three orders it is already more honest than an average.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Insufficient data is a result, not a blank
 *
 * Below `MIN_INTERVALS_FOR_ESTIMATE` there is no defensible estimate, and the correct
 * output is a typed refusal naming what is missing and what would fix it — never a dash,
 * never a zero, and never a confident number derived from two data points.
 */

/** Two gaps (three orders) is the floor for calling anything a rhythm. */
export const MIN_INTERVALS_FOR_ESTIMATE = 2;

/** Below this many gaps the estimate is reported as low confidence. */
export const INTERVALS_FOR_CONFIDENT_ESTIMATE = 4;

/** Beyond this multiple of the usual interval, a customer is treated as lapsed. */
export const LAPSED_MULTIPLE = 2.5;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface OrderPoint {
  /** Epoch milliseconds. */
  orderedAt: number;
  /** Optional; used for value-weighted views, never for interval maths. */
  totalPaise?: number | null;
}

export type ReorderStatus =
  /** Inside the usual interval. Nothing to do. */
  | 'ON_RHYTHM'
  /** Past the usual interval but inside the lapse threshold. Worth a call now. */
  | 'DUE'
  /** Well past the usual interval. Either they stopped, or someone else is supplying. */
  | 'LAPSED'
  /** Not enough history to say anything. */
  | 'INSUFFICIENT_DATA';

export interface ReorderEstimate {
  status: ReorderStatus;
  /** Median days between orders. Null when insufficient. */
  medianIntervalDays: number | null;
  /** How many gaps the estimate rests on. */
  intervalCount: number;
  /** Days since the most recent order. Null when there are no orders at all. */
  daysSinceLast: number | null;
  /** Expected date of the next order, as epoch ms. Null when insufficient. */
  expectedNextAt: number | null;
  /** Positive when overdue, negative when not yet due. Null when insufficient. */
  daysOverdue: number | null;
  confidence: 'HIGH' | 'LOW' | 'NONE';
  /**
   * Spread of the customer's own intervals, as a fraction of the median. A customer who
   * orders every 30 ± 2 days is predictable; one at 30 ± 25 days is not, and the UI must
   * not present those two with the same authority.
   */
  variability: number | null;
  /** Present only when `status` is INSUFFICIENT_DATA. Says what is missing and why. */
  insufficient?: {
    have: number;
    need: number;
    remedy: string;
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Median absolute deviation, scaled by the median, as a unitless spread.
 *
 * MAD rather than standard deviation for the same reason the median is used above: one
 * stock-up before a factory shutdown should not make a steady customer look erratic.
 */
function relativeSpread(values: number[], mid: number): number | null {
  if (mid <= 0 || values.length < 2) return null;
  const deviations = values.map((v) => Math.abs(v - mid));
  return median(deviations) / mid;
}

/**
 * Estimate a party's reorder rhythm from its order history.
 *
 * `now` is injected rather than read, so the boundary cases — a customer who becomes DUE
 * at midnight — are testable.
 */
export function estimateReorder(orders: readonly OrderPoint[], now: number): ReorderEstimate {
  const times = orders
    .map((o) => o.orderedAt)
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);

  const insufficient = (have: number, remedy: string): ReorderEstimate => ({
    status: 'INSUFFICIENT_DATA',
    medianIntervalDays: null,
    intervalCount: Math.max(0, have),
    daysSinceLast: times.length ? Math.floor((now - times[times.length - 1]) / DAY_MS) : null,
    expectedNextAt: null,
    daysOverdue: null,
    confidence: 'NONE',
    variability: null,
    insufficient: { have: Math.max(0, have), need: MIN_INTERVALS_FOR_ESTIMATE, remedy },
  });

  if (times.length === 0) {
    return insufficient(0, 'No orders on record for this customer yet.');
  }
  if (times.length <= MIN_INTERVALS_FOR_ESTIMATE) {
    return insufficient(
      times.length - 1,
      `${times.length} order${times.length === 1 ? '' : 's'} on record. A reorder rhythm needs at least ${MIN_INTERVALS_FOR_ESTIMATE + 1}.`,
    );
  }

  const intervals: number[] = [];
  for (let i = 1; i < times.length; i += 1) {
    intervals.push((times[i] - times[i - 1]) / DAY_MS);
  }

  const medianIntervalDays = median(intervals);
  if (!(medianIntervalDays > 0)) {
    // Every order on the same day — a bulk import artefact, not a rhythm.
    return insufficient(intervals.length, 'All orders fall on one date; this looks like an import, not a buying pattern.');
  }

  const lastAt = times[times.length - 1];
  const daysSinceLast = Math.floor((now - lastAt) / DAY_MS);
  const expectedNextAt = lastAt + medianIntervalDays * DAY_MS;
  const daysOverdue = Math.floor((now - expectedNextAt) / DAY_MS);

  const status: ReorderStatus =
    daysSinceLast > medianIntervalDays * LAPSED_MULTIPLE
      ? 'LAPSED'
      : daysOverdue > 0
        ? 'DUE'
        : 'ON_RHYTHM';

  return {
    status,
    medianIntervalDays: Math.round(medianIntervalDays),
    intervalCount: intervals.length,
    daysSinceLast,
    expectedNextAt,
    daysOverdue,
    confidence: intervals.length >= INTERVALS_FOR_CONFIDENT_ESTIMATE ? 'HIGH' : 'LOW',
    variability: relativeSpread(intervals, medianIntervalDays),
  };
}

/**
 * A one-line, human explanation of an estimate — deterministic, and built only from the
 * numbers above.
 *
 * This is deliberately a template rather than a model call. It is the sentence a manager
 * reads before deciding to phone someone, and a plausible-but-wrong sentence there costs
 * more than it could ever save.
 */
export function explainReorder(estimate: ReorderEstimate): string {
  if (estimate.status === 'INSUFFICIENT_DATA') {
    return estimate.insufficient?.remedy ?? 'Not enough order history to estimate a rhythm.';
  }

  const every = `usually orders about every ${estimate.medianIntervalDays} days`;
  const spread =
    estimate.variability !== null && estimate.variability > 0.4
      ? ', though their timing varies a lot'
      : '';

  if (estimate.status === 'LAPSED') {
    return `Last ordered ${estimate.daysSinceLast} days ago and ${every}${spread}. Either they have stopped running the machine, or someone else is supplying them.`;
  }
  if (estimate.status === 'DUE') {
    return `Last ordered ${estimate.daysSinceLast} days ago and ${every}${spread}. They are ${estimate.daysOverdue} days past due.`;
  }
  const until = Math.abs(estimate.daysOverdue ?? 0);
  return `Last ordered ${estimate.daysSinceLast} days ago and ${every}${spread}. Next order expected in about ${until} days.`;
}

/**
 * Rank customers by how much attention they need.
 *
 * LAPSED before DUE, and within each, the most overdue first. A customer with no history
 * sorts last: nothing can be said about them, so they are not an action.
 */
export function attentionRank(estimate: ReorderEstimate): number {
  switch (estimate.status) {
    case 'LAPSED':
      return 3000 + Math.min(999, estimate.daysOverdue ?? 0);
    case 'DUE':
      return 2000 + Math.min(999, estimate.daysOverdue ?? 0);
    case 'ON_RHYTHM':
      return 1000 + Math.max(0, 999 + (estimate.daysOverdue ?? 0));
    case 'INSUFFICIENT_DATA':
      return 0;
  }
}
