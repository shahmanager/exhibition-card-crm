import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { absoluteTime } from '../src/lib/format';

test('lead detail loads directly with the authenticated organisation instead of an unauthenticated self-fetch', async () => {
  const page = await readFile(new URL('../src/app/(desk)/leads/[id]/page.tsx', import.meta.url), 'utf8');

  assert.match(page, /getSession/);
  assert.match(page, /getLead/);
  assert.doesNotMatch(page, /fetch\(`\$\{baseUrl\}\/api\/leads/);
});

test('lead detail exposes contact data, transcript, recorded audio, and manager deletion', async () => {
  const detail = await readFile(new URL('../src/components/desk/LeadDetail.tsx', import.meta.url), 'utf8');

  assert.match(detail, /Website \/ domain/);
  assert.match(detail, /Original transcription/);
  assert.match(detail, /English translation/);
  assert.match(detail, /<audio/);
  assert.match(detail, /Delete lead/);
  assert.match(detail, /method:\s*['"]DELETE['"]/);
});

test('manager delete endpoint removes the database lead and every stored media object', async () => {
  const [route, storage] = await Promise.all([
    readFile(new URL('../src/app/api/leads/[id]/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/storage/r2.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(route, /export const DELETE/);
  assert.match(route, /requireManager/);
  assert.match(route, /deleteObject/);
  assert.match(storage, /export async function deleteObject/);
});

test('card extraction requests every address and relevant printed business detail', async () => {
  const extraction = await readFile(new URL('../src/lib/ai/card-extraction.ts', import.meta.url), 'utf8');

  assert.match(extraction, /addresses/);
  assert.match(extraction, /otherRelevantDetails/);
  assert.match(extraction, /ALL distinct physical addresses/);
  assert.match(extraction, /social handles/i);
  assert.match(extraction, /exclude slogans/i);
});

test('dashboard summaries carry the contact channels managers need at a glance', async () => {
  const [types, queries, card] = await Promise.all([
    readFile(new URL('../src/types/index.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/leads/queries.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/desk/LeadCard.tsx', import.meta.url), 'utf8'),
  ]);

  for (const field of ['primaryPhone', 'primaryEmail', 'website']) {
    assert.match(types, new RegExp(field));
    assert.match(queries, new RegExp(field));
    assert.match(card, new RegExp(field));
  }
});

test('voice notes become a structured AI meeting brief instead of only a transcript', async () => {
  const [conversation, detail] = await Promise.all([
    readFile(new URL('../src/lib/ai/conversation.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/desk/LeadDetail.tsx', import.meta.url), 'utf8'),
  ]);

  for (const field of [
    'requirements',
    'quantities',
    'commercialSignals',
    'constraints',
    'commitments',
    'followUpQuestions',
  ]) {
    assert.match(conversation, new RegExp(field));
    assert.match(detail, new RegExp(field));
  }
  assert.match(conversation, /precise CRM meeting brief/i);
  assert.match(detail, /AI meeting brief/);
  assert.match(detail, /Verbatim transcription/);
});

test('lead timestamps render deterministically in exhibition time on server and browser', async () => {
  const formatting = await readFile(new URL('../src/lib/format.ts', import.meta.url), 'utf8');

  assert.equal(absoluteTime('2026-08-26T00:00:00.000Z'), '26 Aug, 5:30 AM');
  assert.doesNotMatch(formatting, /toLocaleString\('en-IN'/);
});
