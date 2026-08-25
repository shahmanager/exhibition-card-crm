import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { readAfterWrite } from '../src/lib/storage/read-after-write';

test('retries an eventually-consistent object read until bytes are visible', async () => {
  let reads = 0;
  const waits: number[] = [];
  const value = await readAfterWrite(
    async () => (++reads < 3 ? null : new Uint8Array([1, 2, 3])),
    [0, 10, 20],
    async (milliseconds) => { waits.push(milliseconds); },
  );

  assert.deepEqual(Array.from(value ?? []), [1, 2, 3]);
  assert.equal(reads, 3);
  assert.deepEqual(waits, [10, 20]);
});

test('media persists and the Worker pipeline uses ESM storage imports', async () => {
  const [storage, pipeline] = await Promise.all([
    readFile(new URL('../src/lib/storage/r2.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/ai/pipeline.ts', import.meta.url), 'utf8'),
  ]);

  assert.doesNotMatch(storage, /expirationTtl/);
  assert.doesNotMatch(pipeline, /\brequire\s*\(/);
  assert.match(pipeline, /readAfterWrite/);
});
