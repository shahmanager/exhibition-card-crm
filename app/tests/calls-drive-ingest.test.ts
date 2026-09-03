import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  callMediaKey,
  driveExternalRef,
  fixtureDrivePort,
  parseRecordingFilename,
  pollFolder,
} from '../src/lib/calls/drive';
import { coverageStatement, isStaleDevice } from '../src/lib/calls/coverage';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('OEM filenames yield a peer number and a call time', () => {
  const samsung = parseRecordingFilename('Call recording Asha_+919820041122_20260903_143022.m4a');
  assert.equal(samsung.unparseable, false);
  assert.equal(samsung.peer, '+919820041122');
  assert.ok(samsung.occurredAt instanceof Date);
  const xiaomi = parseRecordingFilename('call_rec_9820041122_2026-09-03.mp3');
  assert.equal(xiaomi.unparseable, false);
  assert.equal(xiaomi.peer, '+9820041122');
});

test('a non-audio file or a numberless name joins the unparseable queue, never the void', () => {
  assert.equal(parseRecordingFilename('photo.jpg').unparseable, true);
  assert.equal(parseRecordingFilename('Call recording_unknown.m4a').unparseable, true);
});

test('a redelivered Drive file creates one interaction, and keys stay namespaced', async () => {
  const port = fixtureDrivePort(
    [{ id: 'f1', name: 'Call recording_+919820041122_20260903_143022.m4a', mimeType: 'audio/mpeg', modifiedTime: '2026-09-03T14:30:00Z', sizeBytes: 100 }],
    { f1: { bytes: new Uint8Array([1, 2, 3]), mimeType: 'audio/mpeg' } },
  );
  const seen = new Set<string>();
  const ingested: Array<{ peer: string | null; externalRef: string; mediaKey: string | null }> = [];
  const stored: string[] = [];
  const deps = {
    list: (folderId: string, cursor: string | null) => port.listFiles(folderId, cursor),
    download: (fileId: string) => port.download(fileId),
    store: async (key: string) => { stored.push(key); },
    ingest: async (item: { peer: string | null; occurredAt: Date; externalRef: string; mediaKey: string | null }) => {
      ingested.push({ peer: item.peer, externalRef: item.externalRef, mediaKey: item.mediaKey });
      if (seen.has(item.externalRef)) return { created: false };
      seen.add(item.externalRef);
      return { created: true };
    },
    saveCursor: async () => {},
  };
  const first = await pollFolder('o1', 'folder-1', null, deps);
  const second = await pollFolder('o1', 'folder-1', 'cursor-2', deps);
  assert.equal(first.created, 1);
  assert.equal(second.created, 0);
  assert.equal(ingested[0].externalRef, driveExternalRef('f1'));
  assert.equal(ingested[0].mediaKey, callMediaKey('o1', 'f1'));
  assert.ok(stored[0].startsWith('o1/calls/'));
});

test('oversize recordings are refused, never truncated', async () => {
  const port = fixtureDrivePort(
    [{ id: 'big', name: 'Call recording_+919820041122_20260903_143022.m4a', mimeType: 'audio/mpeg', modifiedTime: '2026-09-03T14:30:00Z', sizeBytes: 99 * 1024 * 1024 }],
    {},
  );
  let downloads = 0;
  const outcome = await pollFolder('o1', 'folder-1', null, {
    list: (f, c) => port.listFiles(f, c),
    download: async (id) => { downloads += 1; return port.download(id); },
    store: async () => {},
    ingest: async () => ({ created: true }),
    saveCursor: async () => {},
  });
  assert.equal(outcome.skipped, 1);
  assert.equal(downloads, 0);
});

test('coverage states what is recorded and what is silent', () => {
  const none = coverageStatement([]);
  assert.match(none.sentence, /unknown/);
  const all = coverageStatement([{ userId: 'u1', userName: 'Ramesh', source: 'ANDROID_AUTO', lastSeenAt: new Date() }]);
  assert.match(all.sentence, /All 1 audited/);
  const partial = coverageStatement([
    { userId: 'u1', userName: 'Ramesh', source: 'ANDROID_AUTO', lastSeenAt: new Date() },
    { userId: 'u2', userName: 'Sita', source: 'IPHONE_MANUAL', lastSeenAt: null },
  ]);
  assert.match(partial.sentence, /1 of 2/);
  assert.match(partial.sentence, /Sita/);
  assert.deepEqual(partial.uncovered, ['Sita']);
});

test('a device silent for days raises an alert instead of fading quietly', () => {
  const now = new Date('2026-09-03T10:00:00Z');
  assert.equal(isStaleDevice({ userId: 'u1', userName: 'R', source: 'ANDROID_AUTO', lastSeenAt: new Date('2026-08-28T10:00:00Z') }, now), true);
  assert.equal(isStaleDevice({ userId: 'u1', userName: 'R', source: 'ANDROID_AUTO', lastSeenAt: new Date('2026-09-02T10:00:00Z') }, now), false);
  assert.equal(isStaleDevice({ userId: 'u2', userName: 'S', source: 'IPHONE_MANUAL', lastSeenAt: null }, now), false);
});

test('the poller answers to a token, the coverage answers to a manager', async () => {
  const poll = await source('src/app/api/calls/poll/route.ts');
  assert.match(poll, /requireInternalToken/);
  assert.match(poll, /sourceSystem: 'drive'/);
  const coverage = await source('src/app/api/calls/coverage/route.ts');
  assert.match(coverage, /requireManager/);
  assert.match(coverage, /eq\(\w+\.orgId, orgId\)/);
});

test('call audio is never auto-deleted', async () => {
  for (const file of ['src/lib/calls/drive.ts', 'src/lib/calls/coverage.ts', 'src/lib/interactions/ingest.ts', 'src/lib/interactions/transcribe.ts']) {
    const text = await source(file);
    assert.doesNotMatch(text, /deleteObject/, `${file} must not delete call audio`);
    assert.doesNotMatch(text, /\.delete\(/, `${file} must not delete interaction rows`);
  }
  const storage = await source('src/lib/storage/r2.ts');
  assert.doesNotMatch(storage, /expirationTtl/, 'stored media must not carry an expiry');
  const migration = await source('migrations/0008_call_sources.sql');
  assert.match(migration, /CREATE TABLE call_sources/);
  assert.doesNotMatch(migration, /ALTER TABLE/);
});
