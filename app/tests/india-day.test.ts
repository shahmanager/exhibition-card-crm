/**
 * The IST day boundary.
 *
 * These tests run in whatever timezone the machine is set to, and must pass in all of
 * them — that is the entire point. The bug they pin looked correct on a laptop in
 * Mumbai and was wrong on the Worker, because `Date.prototype.setHours` and `getHours`
 * read the runtime's local zone rather than the client's.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { indiaDateKey, indiaDayEnd, indiaDayStart, indiaHour } from '../src/lib/time/india-day';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the day starts at 18:30 UTC the previous evening, which is 00:00 IST', () => {
  // 09:00 UTC on 27 Aug is 14:30 IST on 27 Aug. That IST day began at 18:30 UTC on the 26th.
  const at = new Date('2026-08-27T09:00:00.000Z');
  assert.equal(indiaDayStart(at).toISOString(), '2026-08-26T18:30:00.000Z');
  assert.equal(indiaDayEnd(at).toISOString(), '2026-08-27T18:30:00.000Z');
  assert.equal(indiaDayEnd(at).getTime() - indiaDayStart(at).getTime(), 24 * 60 * 60 * 1000);
});

test('an early-morning IST capture belongs to today, not yesterday', () => {
  // 22:00 UTC on 26 Aug is 03:30 IST on 27 Aug. The old UTC boundary put this in the
  // 26th, so a lead captured at half past three in the morning vanished from "today".
  const capture = new Date('2026-08-26T22:00:00.000Z');
  const duringTheDay = new Date('2026-08-27T09:00:00.000Z');

  assert.ok(capture >= indiaDayStart(duringTheDay), 'capture must fall inside the IST day');
  assert.ok(capture < indiaDayEnd(duringTheDay));
  assert.equal(indiaDateKey(capture), '2026-08-27');
});

test('the printed report is stamped with the IST date', () => {
  // Before 05:30 IST the old code stamped the previous day onto a report handed to
  // the client.
  assert.equal(indiaDateKey(new Date('2026-08-26T20:00:00.000Z')), '2026-08-27');
  assert.equal(indiaDateKey(new Date('2026-08-26T18:00:00.000Z')), '2026-08-26');
  assert.equal(indiaDateKey(new Date('2026-08-27T09:00:00.000Z')), '2026-08-27');
});

test('hourly buckets are IST hours, so an afternoon capture is not charted as morning', () => {
  assert.equal(indiaHour(new Date('2026-08-27T09:00:00.000Z')), 14); // 14:30 IST
  assert.equal(indiaHour(new Date('2026-08-26T18:30:00.000Z')), 0); // midnight IST
  assert.equal(indiaHour(new Date('2026-08-27T18:29:00.000Z')), 23); // last hour of the day
});

test('no server route decides "today" with the runtime local clock any more', async () => {
  for (const route of ['src/app/api/stats/today/route.ts', 'src/app/api/report/day/route.ts']) {
    const text = await source(route);
    assert.match(text, /india-day/, `${route} must use the IST day helper`);
    assert.doesNotMatch(text, /setHours\(/, `${route} must not use local-timezone setHours`);
    assert.doesNotMatch(text, /getHours\(/, `${route} must not bucket by local-timezone hours`);
  }
});
