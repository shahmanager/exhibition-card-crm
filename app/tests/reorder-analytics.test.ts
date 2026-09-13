/**
 * Reorder analytics.
 *
 * These numbers decide who a salesperson phones today, so a wrong one wastes a call or —
 * worse — hides a customer who has quietly moved to a competitor. Every case here is a
 * shape that real SME order history actually takes: lumpy, interrupted by shutdowns, and
 * sometimes only three orders deep.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  INTERVALS_FOR_CONFIDENT_ESTIMATE,
  LAPSED_MULTIPLE,
  MIN_INTERVALS_FOR_ESTIMATE,
  attentionRank,
  estimateReorder,
  explainReorder,
} from '../src/lib/analytics/reorder';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-08-27T12:00:00.000Z');

/** Orders every `gap` days, most recent `lastDaysAgo` days ago. */
function rhythm(count: number, gap: number, lastDaysAgo: number) {
  return Array.from({ length: count }, (_, i) => ({
    orderedAt: NOW - (lastDaysAgo + (count - 1 - i) * gap) * DAY,
  }));
}

test('a steady customer inside their interval is on rhythm', () => {
  const e = estimateReorder(rhythm(6, 30, 10), NOW);
  assert.equal(e.status, 'ON_RHYTHM');
  assert.equal(e.medianIntervalDays, 30);
  assert.equal(e.daysSinceLast, 10);
  assert.equal(e.confidence, 'HIGH');
  assert.ok((e.daysOverdue ?? 0) < 0, 'not yet due');
});

test('past the usual interval is DUE, with the overdue days stated', () => {
  const e = estimateReorder(rhythm(6, 30, 44), NOW);
  assert.equal(e.status, 'DUE');
  assert.equal(e.daysOverdue, 14);
  assert.match(explainReorder(e), /14 days past due/);
});

test('well past the interval is LAPSED — the customer nobody notices leaving', () => {
  // 30-day rhythm, silent for 90 days. This is the case the whole module exists for.
  const e = estimateReorder(rhythm(6, 30, 90), NOW);
  assert.equal(e.status, 'LAPSED');
  assert.match(explainReorder(e), /someone else is supplying them/);
});

test('the lapse threshold is exactly LAPSED_MULTIPLE, not a vibe', () => {
  const gap = 30;
  const justInside = estimateReorder(rhythm(6, gap, Math.floor(gap * LAPSED_MULTIPLE)), NOW);
  const justOutside = estimateReorder(rhythm(6, gap, Math.ceil(gap * LAPSED_MULTIPLE) + 1), NOW);
  assert.equal(justInside.status, 'DUE');
  assert.equal(justOutside.status, 'LAPSED');
});

test('the median resists one stock-up before a shutdown', () => {
  // Five 30-day gaps and one 180-day gap. A mean would report ~55 days and call a
  // perfectly healthy customer overdue; the median reports the habit.
  const times = [0, 30, 60, 90, 120, 300].map((d) => ({ orderedAt: NOW - (320 - d) * DAY }));
  const e = estimateReorder(times, NOW);
  assert.equal(e.medianIntervalDays, 30);
  // Variability is 0 here, and that is the correct robust answer rather than a bug:
  // four of the five gaps are exactly 30, so the median absolute deviation ignores the
  // single 180-day outlier entirely. The customer's habit really is "every 30 days"; the
  // shutdown was an event, not a change in behaviour. A standard deviation would have
  // reported ~60 and made a steady customer look erratic.
  assert.equal(e.variability, 0);
});

test('two orders is not a rhythm, and the refusal says what would fix it', () => {
  const e = estimateReorder(rhythm(2, 30, 5), NOW);
  assert.equal(e.status, 'INSUFFICIENT_DATA');
  assert.equal(e.medianIntervalDays, null);
  assert.equal(e.daysOverdue, null);
  assert.equal(e.confidence, 'NONE');
  assert.equal(e.insufficient?.need, MIN_INTERVALS_FOR_ESTIMATE);
  assert.match(e.insufficient!.remedy, /at least 3/);
  // Still says when they last ordered — that much IS known.
  assert.equal(e.daysSinceLast, 5);
});

test('no orders at all refuses without pretending there is a last order', () => {
  const e = estimateReorder([], NOW);
  assert.equal(e.status, 'INSUFFICIENT_DATA');
  assert.equal(e.daysSinceLast, null);
  assert.match(explainReorder(e), /No orders on record/);
});

test('three orders estimates, but reports low confidence', () => {
  const e = estimateReorder(rhythm(3, 30, 5), NOW);
  assert.equal(e.status, 'ON_RHYTHM');
  assert.equal(e.intervalCount, 2);
  assert.equal(e.confidence, 'LOW');
  assert.ok(e.intervalCount < INTERVALS_FOR_CONFIDENT_ESTIMATE);
});

test('a bulk import with every order on one date is refused, not modelled', () => {
  const sameDay = Array.from({ length: 8 }, () => ({ orderedAt: NOW - 40 * DAY }));
  const e = estimateReorder(sameDay, NOW);
  assert.equal(e.status, 'INSUFFICIENT_DATA');
  assert.match(e.insufficient!.remedy, /import/i);
});

test('an erratic customer is flagged as erratic in the sentence', () => {
  const times = [0, 5, 60, 68, 200, 210].map((d) => ({ orderedAt: NOW - (215 - d) * DAY }));
  const e = estimateReorder(times, NOW);
  assert.ok(e.variability !== null && e.variability > 0.4);
  assert.match(explainReorder(e), /timing varies a lot/);
});

test('attention ranking puts lapsed above due above healthy, and unknowns last', () => {
  const lapsed = estimateReorder(rhythm(6, 30, 120), NOW);
  const due = estimateReorder(rhythm(6, 30, 45), NOW);
  const healthy = estimateReorder(rhythm(6, 30, 5), NOW);
  const unknown = estimateReorder([], NOW);

  const ranked = [healthy, unknown, lapsed, due]
    .sort((a, b) => attentionRank(b) - attentionRank(a))
    .map((e) => e.status);

  assert.deepEqual(ranked, ['LAPSED', 'DUE', 'ON_RHYTHM', 'INSUFFICIENT_DATA']);
});

test('order history in any order produces the same answer', () => {
  const forwards = rhythm(5, 21, 12);
  const shuffled = [...forwards].reverse();
  assert.deepEqual(estimateReorder(shuffled, NOW), estimateReorder(forwards, NOW));
});
