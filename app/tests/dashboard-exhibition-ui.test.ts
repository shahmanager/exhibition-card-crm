import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { parseLeadLimit } from '../src/lib/leads/queries';

test('dashboard may request the documented 200-lead exhibition view', () => {
  assert.equal(parseLeadLimit('200'), 200);
  assert.throws(() => parseLeadLimit('201'), /between 1 and 200/);
});

test('manager navigation exposes capture and logout actions', async () => {
  const [shell, signOut] = await Promise.all([
    readFile(new URL('../src/components/desk/Shell.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/auth/SignOutButton.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(shell, /href:\s*['"]\/capture['"]/);
  assert.match(shell, /SignOutButton/);
  assert.match(signOut, /\/api\/auth\/logout/);
  assert.match(signOut, /Sign out/);
});

test('capture screen uses clear English-only exhibition instructions', async () => {
  const capture = await readFile(new URL('../src/components/capture/CollectScreen.tsx', import.meta.url), 'utf8');

  assert.match(capture, /response\.status === 401 \|\| response\.status === 403/);
  assert.match(capture, /\/login\?next=%2Fcapture/);
  assert.doesNotMatch(capture, /[\u0900-\u097F]/);
  assert.doesNotMatch(capture, /No visiting card\? Tap here/i);
});

test('capture supports reliable tap recording and multi-photo gallery selection', async () => {
  const capture = await readFile(new URL('../src/components/capture/CollectScreen.tsx', import.meta.url), 'utf8');

  assert.match(capture, /START VOICE NOTE/);
  assert.match(capture, /STOP RECORDING/);
  assert.doesNotMatch(capture, /HOLD TO SPEAK/);
  assert.doesNotMatch(capture, /onPointerDown/);
  assert.match(capture, /multiple/);
  assert.match(capture, /CHOOSE PHOTOS/);
});

test('queued uploads include the client lead id required by the signing route', async () => {
  const queue = await readFile(new URL('../src/lib/offline/queue.ts', import.meta.url), 'utf8');

  assert.match(queue, /clientLeadId:\s*lead\.clientLeadId/);
});
