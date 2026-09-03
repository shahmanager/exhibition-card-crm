import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  buildProjection,
  decideMatch,
  nextSyncState,
  projectCapture,
} from '../src/lib/crm/project';
import { fakeTwentyPort } from '../src/lib/crm/twenty-adapter';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('ambiguous people or companies are never silently attached', async () => {
  const candidates = [
    { id: 'c1', name: 'Acme', email: null, phone: '+911111111111' },
    { id: 'c2', name: 'Acme', email: null, phone: '+911111111111' },
  ];
  assert.equal(decideMatch(candidates), 'ambiguous');
  assert.equal(decideMatch([]), 'none');
  assert.equal(decideMatch([candidates[0]]), 'unique');
  const port = fakeTwentyPort();
  const projection = buildProjection({
    clientLeadId: 'u1',
    fullName: 'Asha',
    companyName: 'Acme',
    email: null,
    phone: '+911111111111',
    domain: null,
    addressFull: null,
  });
  const result = await projectCapture(port, projection, 'ambiguous', 'unique');
  assert.equal(result.deferred, true);
  assert.equal(port.calls.length, 0);
});

test('a unique match projects through the typed adapter, never direct SQL', async () => {
  const port = fakeTwentyPort();
  const projection = buildProjection({
    clientLeadId: 'u1',
    fullName: 'Asha',
    companyName: 'Acme',
    email: 'asha@acme.example',
    phone: null,
    domain: 'acme.example',
    addressFull: 'Mumbai',
  });
  const result = await projectCapture(port, projection, 'unique', 'unique');
  assert.equal(result.deferred, false);
  assert.equal(result.companyId, 'twenty-company-1');
  assert.equal(result.personId, 'twenty-person-1');
  const adapter = await source('src/lib/crm/twenty-adapter.ts');
  assert.match(adapter, /fetch\(/);
  assert.doesNotMatch(adapter, /INSERT INTO/i);
  assert.doesNotMatch(adapter, /db\.(select|insert|update|delete)/);
  for (const file of ['src/lib/crm/project.ts', 'src/app/api/leads/route.ts']) {
    const text = await source(file);
    assert.doesNotMatch(text, /INSERT INTO (twenty|company|person)/i, `${file} must not write CRM tables directly`);
  }
});

test('a failed Twenty projection stays visible and retryable; the capture survives', async () => {
  const port = fakeTwentyPort(new Error('Twenty is down.'));
  const projection = buildProjection({
    clientLeadId: 'u1',
    fullName: 'Asha',
    companyName: null,
    email: null,
    phone: null,
    domain: null,
    addressFull: null,
  });
  await assert.rejects(() => projectCapture(port, projection, 'none', 'none'), /Twenty is down/);
  const pending = nextSyncState({ status: 'SYNC_PENDING', attempts: 0, lastError: null }, new Error('Twenty is down.'));
  assert.equal(pending.status, 'SYNC_FAILED');
  assert.equal(pending.attempts, 1);
  assert.equal(pending.lastError, 'Twenty is down.');
  const recovered = nextSyncState(pending, null);
  assert.equal(recovered.status, 'SYNCED');
  const project = await source('src/lib/crm/project.ts');
  assert.doesNotMatch(project, /\.delete\(/);
});

test('domain write and outbox event are atomic in one batch', async () => {
  const route = await source('src/app/api/leads/route.ts');
  assert.match(route, /db\.insert\(leads\)/);
  const batchStart = route.indexOf('const statements');
  const batchEnd = route.indexOf('await db.batch');
  const block = route.slice(batchStart, batchEnd);
  assert.match(block, /insertLead/);
  assert.match(block, /insert\(crmOutbox\)/);
  assert.match(block, /insert\(crmSyncState\)/);
  assert.match(block, /insert\(captureReceipts\)/);
});

test('migration 0005 is additive: outbox plus sync state, no ALTER', async () => {
  const migration = await source('migrations/0005_crm_outbox.sql');
  assert.match(migration, /CREATE TABLE crm_outbox/);
  assert.match(migration, /CREATE TABLE crm_sync_state/);
  assert.match(migration, /SYNC_PENDING/);
  assert.doesNotMatch(migration, /ALTER TABLE/);
});
