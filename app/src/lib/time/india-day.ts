/**
 * The exhibition day, in Indian Standard Time.
 *
 * Owns every server-side answer to the question "is this today?".
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * The bug this replaces
 *
 * `/api/stats/today` and `/api/report/day` both did:
 *
 *     const start = new Date(); start.setHours(0, 0, 0, 0);
 *
 * `setHours` uses the RUNTIME's local timezone. On a developer's laptop in Mumbai that
 * is IST and the code looks correct. On a Cloudflare Worker it is UTC, and UTC midnight
 * is 05:30 IST — so:
 *
 *   - between 00:00 and 05:30 IST, leads captured that morning were counted as
 *     yesterday, and the day report was dated and scoped to the previous day;
 *   - the report's own `date` field was stamped from the same wrong boundary, so the
 *     header on the client's printed day report showed the wrong date;
 *   - `perHour` bucketed by `getHours()`, i.e. UTC hours, so a 14:00 IST capture
 *     appeared in the 08:00 column of an Indian exhibition's hourly chart.
 *
 * None of it errored, and every number was plausible.
 *
 * IST is a fixed +05:30 offset with no daylight saving, so a constant offset is exact
 * rather than an approximation — which is why this does not need a timezone library.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Start of the IST calendar day containing `at`, as a UTC instant. */
export function indiaDayStart(at: Date = new Date()): Date {
  const shifted = new Date(at.getTime() + INDIA_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - INDIA_OFFSET_MS);
}

/** Start of the following IST day — the exclusive upper bound for a day query. */
export function indiaDayEnd(at: Date = new Date()): Date {
  return new Date(indiaDayStart(at).getTime() + 24 * 60 * 60 * 1000);
}

/** The IST calendar date as `YYYY-MM-DD`, for display and for report stamping. */
export function indiaDateKey(at: Date = new Date()): string {
  return new Date(at.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Hour of the IST day, 0–23. Used to bucket an hourly capture chart. */
export function indiaHour(at: Date): number {
  return new Date(at.getTime() + INDIA_OFFSET_MS).getUTCHours();
}
