import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  attributeServerDay,
  ensureSingleActive,
  isWithinExhibition,
  parseExhibitionRange,
  resolveCaptureExhibition,
} from '../src/lib/exhibitions/lifecycle';
import { indiaDateKey } from '../src/lib/time/india-day';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('exhibition dates must parse and endsOn must not precede startsOn', () => {
  assert.deepEqual(parseExhibitionRange('2026-09-01', '2026-09-03'), {
    startsOn: '2026-09-01',
    endsOn: '2026-09-03',
  });
  assert.throws(() => parseExhibitionRange('not-a-date', '2026-09-03'), /valid dates/);
  assert.throws(() => parseExhibitionRange('2026-09-03', '2026-09-01'), /before startsOn/);
});

test('at most one active exhibition survives resolution', () => {
  const rows = [
    { id: 'a', orgId: 'o1', startsOn: '2026-09-01', endsOn: '2026-09-03', isActive: true },
    { id: 'b', orgId: 'o1', startsOn: '2026-10-01', endsOn: '2026-10-03', isActive: false },
  ];
  assert.equal(resolveCaptureExhibition(rows, 'o1')?.id, 'a');
  assert.equal(resolveCaptureExhibition(rows, 'other')?.id, undefined);
  assert.throws(
    () =>
      ensureSingleActive([
        { id: 'a', isActive: true },
        { id: 'b', isActive: true },
      ]),
    /Exactly one active/,
  );
});

test('within-exhibition check uses the stored date range', () => {
  const event = { startsOn: '2026-09-01', endsOn: '2026-09-03' };
  assert.equal(isWithinExhibition(event, new Date('2026-09-02T12:00:00Z')), true);
  assert.equal(isWithinExhibition(event, new Date('2026-09-10T12:00:00Z')), false);
});

test('device clock error does not change server-day attribution', () => {
  const receivedAt = new Date('2026-08-27T09:00:00.000Z');
  const saneDevice = new Date('2026-08-27T08:59:30.000Z');
  const skewedDevice = new Date('2026-08-26T10:00:00.000Z');
  const sane = attributeServerDay(receivedAt, saneDevice);
  const skewed = attributeServerDay(receivedAt, skewedDevice);
  assert.equal(sane.serverDay, indiaDateKey(receivedAt));
  assert.equal(skewed.serverDay, indiaDateKey(receivedAt));
  assert.equal(skewed.serverDay, sane.serverDay);
  assert.ok(skewed.clockSkewMs > sane.clockSkewMs);
  assert.equal(skewed.deviceDay, indiaDateKey(skewedDevice));
});

test('event creation validates the exhibition range through the lifecycle helper', async () => {
  const text = await source('src/app/api/events/route.ts');
  assert.match(text, /parseExhibitionRange/);
});
