/**
 * The call plan.
 *
 * A salesperson reads this out loud with a customer on the line. The failure that
 * matters is not an ugly sentence — it is being contradicted: suggesting a cartridge the
 * customer's machine cannot take, or claiming a rhythm for someone with two orders. One
 * of those and the screen stops being opened.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { buildCallPlan, findOpportunities, type PlaybookInput } from '../src/lib/analytics/playbook';
import { estimateReorder } from '../src/lib/analytics/reorder';
import { CATALOG, findSku } from '../src/lib/products/catalog';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-08-27T12:00:00.000Z');

/** Orders every `gap` days, most recent `lastDaysAgo` ago. */
const rhythm = (count: number, gap: number, lastDaysAgo: number) =>
  Array.from({ length: count }, (_, i) => ({ orderedAt: NOW - (lastDaysAgo + (count - 1 - i) * gap) * DAY }));

const PRINTER = CATALOG.find((c) => c.kind === 'PRINTER' && (c.fits?.length ?? 0) > 1)!;

function input(over: Partial<PlaybookInput> = {}): PlaybookInput {
  return {
    customerName: 'Sharma Pharma Packaging',
    channel: 'DIRECT',
    reorder: estimateReorder(rhythm(6, 30, 10), NOW),
    machineSkus: [PRINTER.sku],
    purchasedSkus: [],
    topProductName: 'HP 2510 cartridge',
    lastConversation: null,
    lifetimePaise: 19_90_00_00,
    ...over,
  };
}

test('a lapsed customer opens on the machine, not on the order', () => {
  // A customer who has moved supplier will not answer "why have you stopped buying?".
  // They will answer "is the machine running alright?".
  const plan = buildCallPlan(input({ reorder: estimateReorder(rhythm(6, 30, 95), NOW) }));
  assert.match(plan.why, /Silent for 95 days/);
  assert.match(plan.opening, /machine is running alright/);
  assert.equal(plan.ask[0], 'Are they still running the machine at all?');
  assert.equal(plan.quiet, false);
});

test('a due customer is given the actual numbers to say', () => {
  const plan = buildCallPlan(input({ reorder: estimateReorder(rhythm(6, 30, 44), NOW) }));
  assert.match(plan.why, /14 days past/);
  assert.match(plan.opening, /every 30 days/);
  assert.match(plan.opening, /been 44/);
});

test('a customer ordering on time is told there is no reason to call', () => {
  // Manufacturing a reason is how a CRM trains its users to ignore it.
  const plan = buildCallPlan(input({ purchasedSkus: allFits() }));
  assert.equal(plan.quiet, true);
  assert.match(plan.opening, /Nothing to chase/);
  assert.equal(plan.offer.length, 0);
});

test('a customer with too little history gets a learning call, not a sales script', () => {
  const plan = buildCallPlan(input({ reorder: estimateReorder(rhythm(2, 30, 5), NOW) }));
  assert.match(plan.why, /not enough to know their rhythm/);
  assert.match(plan.opening, /not for closing/);
  assert.equal(plan.ask[0], 'What are they printing, on what, and how often?');
});

test('an unknown machine becomes the first thing to ask about', () => {
  // Without it nothing can be recommended with confidence, ever — so it outranks
  // whatever else the call was for.
  const plan = buildCallPlan(input({ machineSkus: [] }));
  assert.ok(plan.ask.some((a) => /Which printer are they actually running/.test(a)));
  assert.equal(plan.offer.length, 0, 'no machine means no compatibility claim is possible');
});

test('a dealer is described as a dealer, because their timing means something different', () => {
  const plan = buildCallPlan(input({ channel: 'DEALER' }));
  assert.match(plan.know.join(' '), /reflects their stock levels/);
});

test('the last conversation is carried into the plan verbatim', () => {
  const plan = buildCallPlan(input({
    lastConversation: { summary: 'Asked for a price on 10 boxes of 2510.', daysAgo: 3 },
  }));
  assert.match(plan.know.join(' '), /Asked for a price on 10 boxes of 2510\./);
  assert.match(plan.know.join(' '), /3 days ago/);
});

// ── Opportunities ────────────────────────────────────────────────────────────────

test('only cartridges that physically fit the machine are offered', () => {
  const machine = findSku(PRINTER.sku)!;
  const offers = findOpportunities([machine], []);
  assert.ok(offers.length > 0);
  for (const offer of offers) {
    assert.ok(
      (machine.fits ?? []).includes(offer.sku),
      `${offer.sku} does not fit ${machine.sku} and must never be suggested`,
    );
  }
});

test('something the customer already buys is never offered back to them', () => {
  const machine = findSku(PRINTER.sku)!;
  const owned = (machine.fits ?? [])[0];
  const offers = findOpportunities([machine], [owned]);
  assert.equal(offers.some((o) => o.sku === owned), false);
});

test('every offer says why this customer specifically', () => {
  const offers = findOpportunities([findSku(PRINTER.sku)!], []);
  for (const offer of offers) {
    assert.match(offer.because, /already run/);
  }
});

test('two machines sharing a compatible cartridge suggest it once, not twice', () => {
  const printers = CATALOG.filter((c) => c.kind === 'PRINTER');
  const offers = findOpportunities(printers, []);
  const skus = offers.map((o) => o.sku);
  assert.equal(new Set(skus).size, skus.length);
});

test('no machine on record means no suggestion at all', () => {
  assert.deepEqual(findOpportunities([], []), []);
});

test('the plan never contains an undefined or NaN where a number was meant', () => {
  // The plan is prose built from numbers, which is exactly where a null slips through
  // and reaches a salesperson's mouth as "it has been null days".
  for (const reorder of [
    estimateReorder(rhythm(6, 30, 95), NOW),
    estimateReorder(rhythm(6, 30, 44), NOW),
    estimateReorder(rhythm(6, 30, 5), NOW),
    estimateReorder(rhythm(2, 30, 5), NOW),
    estimateReorder([], NOW),
  ]) {
    const plan = buildCallPlan(input({ reorder }));
    const text = [plan.why, plan.opening, ...plan.ask, ...plan.know].join(' ');
    assert.equal(/undefined|NaN|null/.test(text), false, text);
  }
});

function allFits(): string[] {
  return findSku(PRINTER.sku)?.fits ?? [];
}
