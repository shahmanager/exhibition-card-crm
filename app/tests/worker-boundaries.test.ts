import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { httpStatusFromError } from '../src/lib/ai/error-status';
import { enforceByteLength } from '../src/lib/storage/upload-stream';

test('AI retry policy uses structured status fields, never digits in prose', () => {
  assert.equal(httpStatusFromError({ statusCode: 429 }), 429);
  assert.equal(httpStatusFromError({ status: '503' }), 503);
  assert.equal(httpStatusFromError({ code: 'INVALID_ARGUMENT' }), 400);
  assert.equal(httpStatusFromError(new Error('Customer order 4000 was mentioned')), null);
});

test('chunked uploads are accepted only when their streamed byte count is exact', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const exact = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  assert.deepEqual(Array.from(new Uint8Array(await new Response(enforceByteLength(exact, 3)).arrayBuffer())), [1, 2, 3]);

  const tooLarge = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  await assert.rejects(() => new Response(enforceByteLength(tooLarge, 2)).arrayBuffer(), /length/i);

  const tooSmall = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
  await assert.rejects(() => new Response(enforceByteLength(tooSmall, 4)).arrayBuffer(), /length/i);
});

test('Worker authentication and upload routes avoid CommonJS and optional length rejection', async () => {
  const [guard, processRoute, uploadRoute] = await Promise.all([
    readFile(new URL('../src/lib/api/guard.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/process/[leadId]/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/uploads/put/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.doesNotMatch(guard, /\brequire\s*\(/);
  assert.match(processRoute, /requireInternalToken/);
  assert.match(uploadRoute, /contentLength !== null &&/);
  assert.match(uploadRoute, /enforceByteLength/);
});
