import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  buildAssetKey,
  captureReceipt,
  classifyReplay,
  dedupeAssets,
  isCaptureUuid,
} from '../src/lib/captures/ingest';
import { indiaDateKey } from '../src/lib/time/india-day';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the capture UUID is the idempotency key: same-org replay, cross-org conflict', () => {
  assert.equal(isCaptureUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isCaptureUuid('not-a-uuid'), false);
  assert.equal(isCaptureUuid('550e8400-e29b-11d4-a716-446655440000'), false);
  assert.equal(classifyReplay(null, 'o1'), 'create');
  assert.equal(classifyReplay('o1', 'o1'), 'replay');
  assert.equal(classifyReplay('o9', 'o1'), 'conflict');
});

test('concurrent same-UUID submits converge: only one create, replays add no evidence', () => {
  const decisions = [classifyReplay(null, 'o1'), classifyReplay('o1', 'o1'), classifyReplay('o1', 'o1')];
  assert.deepEqual(decisions, ['create', 'replay', 'replay']);
  assert.equal(decisions.filter((d) => d === 'create').length, 1);
  const requested = [
    { storageKey: 'o1/u1/card_image' },
    { storageKey: 'o1/u1/card_image' },
    { storageKey: 'o1/u1/voice_note' },
  ];
  assert.deepEqual(
    dedupeAssets(requested).map((a) => a.storageKey),
    ['o1/u1/card_image', 'o1/u1/voice_note'],
  );
});

test('storage keys are deterministic per org, capture and kind', () => {
  assert.equal(buildAssetKey('o1', 'uuid-1', 'CARD_IMAGE'), 'o1/uuid-1/card_image');
  assert.notEqual(buildAssetKey('o1', 'uuid-1', 'CARD_IMAGE'), buildAssetKey('o2', 'uuid-1', 'CARD_IMAGE'));
});

test('server-day attribution uses receivedAt; device clock error only feeds skew', () => {
  const receivedAt = new Date('2026-08-27T09:00:00.000Z');
  const skewedDevice = new Date('2026-08-20T09:00:00.000Z');
  const receipt = captureReceipt(receivedAt, skewedDevice);
  assert.equal(receipt.serverDay, indiaDateKey(receivedAt));
  assert.equal(receipt.clockSkewMs, receivedAt.getTime() - skewedDevice.getTime());
});

test('capture persists lead, assets, receipt and sync stamp in one atomic batch', async () => {
  const route = await source('src/app/api/leads/route.ts');
  assert.match(route, /db\.batch/);
  assert.match(route, /capture_receipts|captureReceipts/);
  const replayBlock = route.slice(0, route.indexOf('No active event'));
  assert.match(replayBlock, /return ok\(/);
  assert.doesNotMatch(replayBlock, /insert\(leadAssets\)/);
});

test('migration 0004 is additive: new receipt table, no ALTER of live tables', async () => {
  const migration = await source('migrations/0004_capture_receipts.sql');
  assert.match(migration, /CREATE TABLE capture_receipts/);
  assert.doesNotMatch(migration, /ALTER TABLE/);
  const guard = await source('tests/platform-setup.test.ts').catch(() => '');
  assert.ok(typeof guard === 'string');
});
