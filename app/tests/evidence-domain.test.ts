import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  assertSingleCaptureScope,
  dedupeEvidenceRefs,
  evidenceKindForAsset,
  parseEvidenceRef,
} from '../src/lib/evidence/items';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('voice and handwritten-note evidence stay separate and traceable', () => {
  assert.equal(evidenceKindForAsset('CARD_IMAGE'), 'CARD_PHOTO');
  assert.equal(evidenceKindForAsset('VOICE_NOTE'), 'VOICE');
  const voice = parseEvidenceRef({ kind: 'VOICE', storageKey: 'o1/u1/voice_note', mimeType: 'audio/webm', bytes: 12 });
  const note = parseEvidenceRef({ kind: 'WRITTEN_NOTE', storageKey: 'o1/u1/card_image#note-1', mimeType: 'image/jpeg', bytes: 99 });
  assert.notEqual(voice.kind, note.kind);
  assert.notEqual(voice.storageKey, note.storageKey);
});

test('evidence metadata carries keys, never blobs', () => {
  assert.throws(() => parseEvidenceRef({ kind: 'VOICE', storageKey: 'k', mimeType: 'm', bytes: 1, data: 'base64…' }), /never blobs/);
  assert.throws(() => parseEvidenceRef({ kind: 'VOICE', storageKey: 'k', mimeType: 'm', bytes: 1, content: '…' }), /never blobs/);
  assert.throws(() => parseEvidenceRef({ kind: 'TAPE', storageKey: 'k', mimeType: 'm', bytes: 1 }), /Unknown evidence kind/);
});

test('replays cannot duplicate evidence references', () => {
  const refs = [
    parseEvidenceRef({ kind: 'CARD_PHOTO', storageKey: 'o1/u1/card_image', mimeType: 'image/jpeg', bytes: 10 }),
    parseEvidenceRef({ kind: 'CARD_PHOTO', storageKey: 'o1/u1/card_image', mimeType: 'image/jpeg', bytes: 10 }),
    parseEvidenceRef({ kind: 'VOICE', storageKey: 'o1/u1/voice_note', mimeType: 'audio/webm', bytes: 5 }),
  ];
  assert.equal(dedupeEvidenceRefs(refs).length, 2);
});

test('one conversation is never copied onto unrelated batch captures', () => {
  const refs = [parseEvidenceRef({ kind: 'VOICE', storageKey: 'o1/u1/voice_note', mimeType: 'audio/webm', bytes: 5 })];
  assert.doesNotThrow(() => assertSingleCaptureScope(refs, 'u1'));
  assert.throws(() => assertSingleCaptureScope(refs, 'unrelated-uuid'), /must not attach to another capture/);
});

test('evidence rows are write-once: no update or delete path exists', async () => {
  for (const file of ['src/lib/evidence/items.ts', 'src/app/api/leads/route.ts']) {
    const text = await source(file);
    assert.doesNotMatch(text, /update\(evidenceItems\)/, `${file} must not update evidence`);
    assert.doesNotMatch(text, /delete\(evidenceItems\)|db\.delete\(evidence/, `${file} must not delete evidence`);
  }
  const route = await source('src/app/api/leads/route.ts');
  assert.match(route, /insert\(evidenceItems\)/);
});

test('migration 0006 is additive with replay-proof uniqueness and no blob column', async () => {
  const migration = await source('migrations/0006_evidence.sql');
  assert.match(migration, /CREATE TABLE evidence_items/);
  assert.match(migration, /UNIQUE INDEX evidence_items_key_idx ON evidence_items\(storage_key\)/);
  assert.match(migration, /WRITTEN_NOTE/);
  assert.doesNotMatch(migration, /ALTER TABLE/);
  assert.doesNotMatch(migration, /BLOB/i);
});
