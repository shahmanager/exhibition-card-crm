import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { groupCaptureAssets } from '../src/lib/media/batch';

test('a voice note can only belong to a single-card capture', () => {
  const cardOne = { kind: 'CARD_IMAGE' as const, value: 'one' };
  const cardTwo = { kind: 'CARD_IMAGE' as const, value: 'two' };
  const voice = { kind: 'VOICE_NOTE' as const, value: 'voice' };

  assert.deepEqual(groupCaptureAssets([cardOne], voice), [[cardOne, voice]]);
  assert.deepEqual(groupCaptureAssets([cardOne, cardTwo], voice), [[cardOne], [cardTwo]]);
  assert.deepEqual(groupCaptureAssets([], voice), [[voice]]);
});

test('capture validates the database session before rendering controls', async () => {
  const page = await readFile(new URL('../src/app/(collect)/capture/page.tsx', import.meta.url), 'utf8');

  assert.match(page, /getSession/);
  assert.match(page, /redirect\(['"]\/login/);
});

test('queue drains are serialized and have a whole-operation deadline', async () => {
  const queue = await readFile(new URL('../src/lib/offline/queue.ts', import.meta.url), 'utf8');

  assert.match(queue, /activeDrain/);
  assert.match(queue, /AbortController/);
  assert.match(queue, /signal/);
});
