import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { buildCrmLeadView, pickOrgRow, shapeCrmClassifications } from '../src/lib/crm/read';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const leadBase = {
  id: 'l1',
  orgId: 'o1',
  eventId: 'e1',
  clientLeadId: 'u1',
  capturedAt: new Date('2026-08-27T09:00:00.000Z'),
  insight: {
    summary: 'Wants a quote for cartridges.',
    interestedIn: 'TIJ cartridge',
    requirements: ['20 units'],
    commitments: ['Will share machine model'],
    intentType: 'HOT_ENQUIRY',
  },
};

test('CRM reads are manager-only', async () => {
  for (const file of ['src/app/api/crm/leads/[id]/route.ts', 'src/app/api/crm/exhibitions/route.ts']) {
    const text = await source(file);
    assert.match(text, /requireManager/, `${file} must enforce the manager role`);
    assert.doesNotMatch(text, /requireUser\(\)/, `${file} must not accept any authenticated user`);
  }
});

test('workspace isolation: another org sees NOT_FOUND, never the row', async () => {
  assert.equal(pickOrgRow([{ orgId: 'o1' }], 'o9'), null);
  assert.deepEqual(pickOrgRow([{ orgId: 'o1' }], 'o1'), { orgId: 'o1' });
  for (const file of ['src/app/api/crm/leads/[id]/route.ts', 'src/app/api/crm/exhibitions/route.ts']) {
    const text = await source(file);
    assert.match(text, /eq\(\w+\.orgId, orgId\)/, `${file} must scope every query to the caller org`);
  }
  const detail = await source('src/app/api/crm/leads/[id]/route.ts');
  assert.match(detail, /NOT_FOUND/);
});

test('enquiry and soft-order classifications remain distinct in the CRM view', () => {
  assert.deepEqual(shapeCrmClassifications('ENQUIRY'), {
    enquiry: 'ENQUIRY',
    softOrder: null,
    confirmedOrder: null,
    interest: null,
  });
  assert.deepEqual(shapeCrmClassifications('SOFT_ORDER'), {
    enquiry: null,
    softOrder: 'SOFT_ORDER',
    confirmedOrder: null,
    interest: null,
  });
  const view = buildCrmLeadView({ lead: leadBase, evidence: [], proposal: null, sync: { status: 'SYNC_PENDING', attempts: 0, lastError: null }, serverDay: '2026-08-27' });
  assert.equal(view.enquiry, 'HOT_ENQUIRY');
  assert.equal(view.softOrder, null);
});

test('handwritten-note and voice evidence remain separate in the view', () => {
  const view = buildCrmLeadView({
    lead: leadBase,
    evidence: [
      { kind: 'VOICE', storageKey: 'o1/u1/voice_note', mimeType: 'audio/webm', bytes: 5 },
      { kind: 'WRITTEN_NOTE', storageKey: 'o1/u1/card_image#note-1', mimeType: 'image/jpeg', bytes: 9 },
      { kind: 'CARD_PHOTO', storageKey: 'o1/u1/card_image', mimeType: 'image/jpeg', bytes: 11 },
    ],
    proposal: null,
    sync: { status: 'SYNC_PENDING', attempts: 0, lastError: null },
    serverDay: '2026-08-27',
  });
  assert.equal(view.evidence.voice.length, 1);
  assert.equal(view.evidence.writtenNote.length, 1);
  assert.equal(view.evidence.photo.length, 1);
  assert.notEqual(view.evidence.voice[0].storageKey, view.evidence.writtenNote[0].storageKey);
});

test('the view presents summary, products wanted and commitments', () => {
  const view = buildCrmLeadView({ lead: leadBase, evidence: [], proposal: null, sync: { status: 'SYNC_PENDING', attempts: 0, lastError: null }, serverDay: '2026-08-27' });
  assert.equal(view.summary, 'Wants a quote for cartridges.');
  assert.ok(view.productsWanted.includes('TIJ cartridge'));
  assert.ok(view.productsWanted.includes('20 units'));
  assert.deepEqual(view.customerCommitments, ['Will share machine model']);
});

test('server-day attribution comes from the receipt, never the device claim', () => {
  const view = buildCrmLeadView({ lead: leadBase, evidence: [], proposal: null, sync: { status: 'SYNC_FAILED', attempts: 2, lastError: 'Twenty is down.' }, serverDay: '2026-08-27' });
  assert.equal(view.serverDay, '2026-08-27');
  assert.equal(view.sync.status, 'SYNC_FAILED');
  assert.equal(view.sync.attempts, 2);
});
