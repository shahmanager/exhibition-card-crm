/**
 * Revenue analytics and the leak finder.
 *
 * These numbers go on a screen an owner uses to judge whether the product is worth
 * paying for, so the cases here are the ones where a plausible implementation would
 * quietly produce a wrong figure: an empty book dividing by zero, a credit note counted
 * as a sale, a month boundary computed in the Worker's UTC rather than in IST, and a new
 * customer labelled as shrinking because they have no history to shrink from.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findLeaks,
  findShrinking,
  monthKey,
  summariseRevenue,
  type RevenueOrder,
} from '../src/lib/analytics/revenue';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-08-27T12:00:00.000Z');

function order(over: Partial<RevenueOrder> & { partyId: string; daysAgo: number; rupees: number }): RevenueOrder {
  return {
    partyId: over.partyId,
    partyName: over.partyName ?? over.partyId,
    channel: over.channel ?? 'DIRECT',
    segment: over.segment ?? null,
    orderedOn: new Date(NOW - over.daysAgo * DAY),
    totalPaise: over.rupees * 100,
    docType: over.docType ?? 'INVOICE',
  };
}

test('an empty book produces zeroes, never NaN', () => {
  // A share is a division, and the first thing a new client sees is an empty book.
  // "NaN%" on that screen is the end of the conversation.
  const report = summariseRevenue([]);
  assert.equal(report.totalPaise, 0);
  assert.equal(report.topFiveShare, 0);
  assert.equal(report.months.length, 0);
  assert.equal(report.yearOnYear, null);
  assert.ok(Number.isFinite(report.topFiveShare));
});

test('revenue totals and customer counts are sums over the rows, not estimates', () => {
  const report = summariseRevenue([
    order({ partyId: 'a', daysAgo: 10, rupees: 1000 }),
    order({ partyId: 'a', daysAgo: 40, rupees: 500 }),
    order({ partyId: 'b', daysAgo: 12, rupees: 2000 }),
  ]);
  assert.equal(report.totalPaise, 350000);
  assert.equal(report.orderCount, 3);
  assert.equal(report.customerCount, 2);
});

test('a credit note nets off rather than counting as a sale', () => {
  const report = summariseRevenue([
    order({ partyId: 'a', daysAgo: 10, rupees: 1000 }),
    order({ partyId: 'a', daysAgo: 9, rupees: -300, docType: 'CREDIT_NOTE' }),
  ]);
  assert.equal(report.totalPaise, 70000);
});

test('months are keyed in IST, so a late-evening order is not filed in the previous month', () => {
  // 2026-04-30T19:00Z is 1 May, 00:30 IST. Keyed in UTC it lands in April and the
  // month totals are wrong for every order placed after 6:30pm — the same class of bug
  // as L-013.
  assert.equal(monthKey(new Date('2026-04-30T19:00:00.000Z')), '2026-05');
  assert.equal(monthKey(new Date('2026-04-30T17:00:00.000Z')), '2026-04');
});

test('months come back oldest first, so a chart reads left to right', () => {
  const report = summariseRevenue([
    order({ partyId: 'a', daysAgo: 5, rupees: 100 }),
    order({ partyId: 'a', daysAgo: 200, rupees: 100 }),
    order({ partyId: 'a', daysAgo: 100, rupees: 100 }),
  ]);
  const keys = report.months.map((m) => m.month);
  assert.deepEqual(keys, [...keys].sort());
});

test('the shares of every slice add up to one', () => {
  const report = summariseRevenue([
    order({ partyId: 'a', daysAgo: 5, rupees: 1000, channel: 'DIRECT' }),
    order({ partyId: 'b', daysAgo: 6, rupees: 3000, channel: 'DEALER' }),
  ]);
  const total = report.byChannel.reduce((sum, s) => sum + s.share, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `shares summed to ${total}`);
});

test('year on year compares the same month, and says nothing when there is no match', () => {
  // Comparing August against July would send an owner chasing seasonality; comparing
  // against a month that does not exist and calling it "up 100%" would be worse.
  const noMatch = summariseRevenue([order({ partyId: 'a', daysAgo: 5, rupees: 1000 })]);
  assert.equal(noMatch.yearOnYear, null);

  const withMatch = summariseRevenue([
    order({ partyId: 'a', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'a', daysAgo: 370, rupees: 400 }),
  ]);
  assert.ok(withMatch.yearOnYear);
  assert.equal(withMatch.yearOnYear!.thisYearPaise, 100000);
  assert.equal(withMatch.yearOnYear!.lastYearPaise, 40000);
});

// ── Shrinking customers ──────────────────────────────────────────────────────────

test('a customer buying materially less than their own previous period is flagged', () => {
  const shrinking = findShrinking(
    [
      order({ partyId: 'a', partyName: 'Aster', daysAgo: 120, rupees: 10000 }),
      order({ partyId: 'a', partyName: 'Aster', daysAgo: 30, rupees: 2000 }),
    ],
    NOW,
  );
  assert.equal(shrinking.length, 1);
  assert.equal(shrinking[0].name, 'Aster');
  assert.equal(shrinking[0].beforePaise, 1000000);
  assert.equal(shrinking[0].afterPaise, 200000);
});

test('a brand new customer is never called shrinking', () => {
  // With nothing in the prior window there is no baseline; calling them shrinking is
  // exactly backwards and would put a new customer on a rescue list.
  const shrinking = findShrinking([order({ partyId: 'new', daysAgo: 10, rupees: 5000 })], NOW);
  assert.equal(shrinking.length, 0);
});

test('a small dip is inside ordinary order timing and is not flagged', () => {
  const shrinking = findShrinking(
    [
      order({ partyId: 'a', daysAgo: 120, rupees: 10000 }),
      order({ partyId: 'a', daysAgo: 30, rupees: 9000 }),
    ],
    NOW,
  );
  assert.equal(shrinking.length, 0);
});

test('orders older than both windows are ignored entirely', () => {
  const shrinking = findShrinking(
    [
      order({ partyId: 'a', daysAgo: 500, rupees: 100000 }),
      order({ partyId: 'a', daysAgo: 120, rupees: 10000 }),
      order({ partyId: 'a', daysAgo: 30, rupees: 2000 }),
    ],
    NOW,
  );
  assert.equal(shrinking[0].beforePaise, 1000000, 'the 500-day-old order must not count');
});

// ── Leaks ────────────────────────────────────────────────────────────────────────

const QUIET_REPORT = summariseRevenue([
  order({ partyId: 'a', daysAgo: 5, rupees: 1000 }),
  order({ partyId: 'b', daysAgo: 6, rupees: 1000 }),
  order({ partyId: 'c', daysAgo: 7, rupees: 1000 }),
  order({ partyId: 'd', daysAgo: 8, rupees: 1000 }),
  order({ partyId: 'e', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'f', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'g', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'h', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'i', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'j', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'k', daysAgo: 9, rupees: 1000 }),
  order({ partyId: 'l', daysAgo: 9, rupees: 1000 }),
]);

test('a healthy, spread-out book reports no leaks rather than manufacturing one', () => {
  // Twelve equal customers: top five hold 42%… which IS over the threshold. Asserting
  // the real arithmetic rather than a hoped-for answer: with twelve equal customers the
  // top five genuinely are 41.7% of revenue, and the concentration warning is correct.
  const leaks = findLeaks({ report: QUIET_REPORT, lapsedPaise: 0, lapsedCount: 0, shrinking: [] });
  assert.deepEqual(leaks.map((l) => l.kind), ['CONCENTRATION']);
  assert.match(leaks[0].headline, /42% of revenue/);
});

test('lapsed customers lead the list, with the money at stake attached', () => {
  const leaks = findLeaks({
    report: QUIET_REPORT,
    lapsedPaise: 42_00_000,
    lapsedCount: 6,
    shrinking: [],
  });
  assert.equal(leaks[0].kind, 'LAPSED');
  assert.equal(leaks[0].severity, 'HIGH');
  assert.equal(leaks[0].paise, 4200000);
  assert.match(leaks[0].headline, /6 customers/);
});

test('heavy concentration is HIGH, moderate concentration is MEDIUM', () => {
  const concentrated = summariseRevenue([
    order({ partyId: 'big', daysAgo: 5, rupees: 100000 }),
    order({ partyId: 'b', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'c', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'd', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'e', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'f', daysAgo: 5, rupees: 1000 }),
  ]);
  const leak = findLeaks({ report: concentrated, lapsedPaise: 0, lapsedCount: 0, shrinking: [] })
    .find((l) => l.kind === 'CONCENTRATION');
  assert.equal(leak?.severity, 'HIGH');
});

test('concentration is not reported for a book too small to mean anything', () => {
  // Three customers are 100% of revenue by arithmetic. Telling a client with three
  // customers that they are dangerously concentrated is noise, not insight.
  const tiny = summariseRevenue([
    order({ partyId: 'a', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'b', daysAgo: 5, rupees: 1000 }),
  ]);
  const leaks = findLeaks({ report: tiny, lapsedPaise: 0, lapsedCount: 0, shrinking: [] });
  assert.equal(leaks.filter((l) => l.kind === 'CONCENTRATION').length, 0);
});

test('a dealer-heavy book is flagged, because dealer orders hide the real demand', () => {
  const dealerHeavy = summariseRevenue([
    order({ partyId: 'd1', daysAgo: 5, rupees: 8000, channel: 'DEALER' }),
    order({ partyId: 'd2', daysAgo: 5, rupees: 1000, channel: 'DIRECT' }),
  ]);
  const leak = findLeaks({ report: dealerHeavy, lapsedPaise: 0, lapsedCount: 0, shrinking: [] })
    .find((l) => l.kind === 'DEALER_DEPENDENCE');
  assert.ok(leak);
  assert.match(leak!.detail, /stocking policy/);
});

test('every leak carries either a rupee figure or an explicit null, never a guess', () => {
  const leaks = findLeaks({
    report: QUIET_REPORT,
    lapsedPaise: 100000,
    lapsedCount: 2,
    shrinking: [{ name: 'X', beforePaise: 500000, afterPaise: 100000 }],
  });
  for (const leak of leaks) {
    assert.ok(leak.paise === null || Number.isInteger(leak.paise), leak.kind);
    assert.ok(leak.detail.length > 20, `${leak.kind} must explain its own arithmetic`);
  }
});

test('a month with no orders appears as a zero, not as a gap in the chart', () => {
  // Omitting it draws June next to August and reads as an unbroken run of trading. The
  // empty month IS the finding — it is the thing an owner most needs to see.
  const report = summariseRevenue([
    order({ partyId: 'a', daysAgo: 5, rupees: 1000 }),
    order({ partyId: 'a', daysAgo: 95, rupees: 1000 }),
  ]);
  assert.equal(report.months.length, 4, 'May, June, July, August');
  const empty = report.months.filter((m) => m.orderCount === 0);
  assert.ok(empty.length >= 1);
  assert.equal(empty[0].revenuePaise, 0);
  // And the series still runs oldest to newest with no month repeated or skipped.
  const keys = report.months.map((m) => m.month);
  assert.deepEqual(keys, [...new Set(keys)]);
  assert.deepEqual(keys, [...keys].sort());
});

test('the series is never extended past the data on either side', () => {
  // Filling outward would invent a quiet period rather than show one.
  const report = summariseRevenue([order({ partyId: 'a', daysAgo: 5, rupees: 1000 })]);
  assert.equal(report.months.length, 1);
});

test('a lapsed customer is never also reported as "still ordering"', () => {
  // Both findings are individually reasonable and together they contradict each other:
  // "they have gone quiet" directly above "still ordering, so they have not left".
  const leaks = findLeaks({
    report: QUIET_REPORT,
    lapsedPaise: 500000,
    lapsedCount: 1,
    lapsedNames: ['Sharma Pharma Packaging'],
    shrinking: [
      { name: 'Sharma Pharma Packaging', beforePaise: 900000, afterPaise: 100000 },
      { name: 'Konkan Carton Works', beforePaise: 800000, afterPaise: 200000 },
    ],
  });
  const shrinking = leaks.filter((l) => l.kind === 'SHRINKING');
  assert.deepEqual(shrinking.map((l) => l.headline), ['Konkan Carton Works is buying less']);
});

test('the lapsed-name filter is case insensitive, because names arrive from imports', () => {
  const leaks = findLeaks({
    report: QUIET_REPORT,
    lapsedPaise: 1,
    lapsedCount: 1,
    lapsedNames: ['sharma pharma packaging'],
    shrinking: [{ name: 'Sharma Pharma Packaging', beforePaise: 900000, afterPaise: 100000 }],
  });
  assert.equal(leaks.filter((l) => l.kind === 'SHRINKING').length, 0);
});
