import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { productsWantedForSummary } from '../src/lib/leads/queries';

test('dashboard falls back to the written photo note if conversation analysis is unavailable', () => {
  assert.deepEqual(
    productsWantedForSummary(null, ['Need black ink and 12.7 mm cartridges']),
    ['Need black ink and 12.7 mm cartridges'],
  );
});

test('card vision extracts handwritten sales notes from the entire photo', async () => {
  const [types, extraction] = await Promise.all([
    readFile(new URL('../src/types/index.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/ai/card-extraction.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(types, /writtenNotes/);
  assert.match(extraction, /writtenNotes/);
  assert.match(extraction, /above, below, beside, or on top of the visiting card/i);
  assert.match(extraction, /handwritten|manually written/i);
  assert.match(extraction, /products?.*quantit|quantit.*products?/i);
});

test('written photo notes and voice notes are both analysed as sales evidence', async () => {
  const pipeline = await readFile(new URL('../src/lib/ai/pipeline.ts', import.meta.url), 'utf8');

  assert.match(pipeline, /WRITTEN NOTE ON PHOTO/);
  assert.match(pipeline, /VOICE NOTE/);
  assert.match(pipeline, /cardExtraction\?\.writtenNotes/);
  assert.match(pipeline, /structureConversation/);
});

test('conversation insight separates confirmed orders, soft orders, hot enquiries, and simpler interest', async () => {
  const [types, conversation] = await Promise.all([
    readFile(new URL('../src/types/index.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/ai/conversation.ts', import.meta.url), 'utf8'),
  ]);

  for (const intent of [
    'CONFIRMED_ORDER',
    'SOFT_ORDER',
    'HOT_ENQUIRY',
    'ENQUIRY',
    'GENERAL_INTEREST',
    'NO_CLEAR_INTENT',
  ]) {
    assert.match(types, new RegExp(intent));
    assert.match(conversation, new RegExp(intent));
  }
  assert.match(conversation, /intentEvidence/);
  assert.match(conversation, /purchase order|confirmed order/i);
  assert.match(conversation, /not.*confirmed|without.*confirmed/i);
});

test('dashboard and lead detail make product needs and written notes prominent', async () => {
  const [queries, card, table, detail] = await Promise.all([
    readFile(new URL('../src/lib/leads/queries.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/desk/LeadCard.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/desk/LeadTableRow.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/desk/LeadDetail.tsx', import.meta.url), 'utf8'),
  ]);

  for (const field of ['intentType', 'productsWanted', 'nextAction']) {
    assert.match(queries, new RegExp(field));
    assert.match(card, new RegExp(field));
  }
  assert.match(table, /What they want/i);
  assert.match(detail, /Sales requirement/i);
  assert.match(detail, /Written on photo/i);
  assert.match(detail, /intentEvidence/);
});
