import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  correctProposal,
  fixtureProvider,
  runExtraction,
  validateExtractionOutput,
} from '../src/lib/commercial/proposals';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const valid = {
  identity: { fullName: 'Asha Shah', emails: ['asha@acme.example'], phones: [] },
  address: { addressFull: 'Andheri East, Mumbai', city: 'Mumbai', state: 'Maharashtra', country: 'India' },
  websiteDomain: 'acme.example',
  printedInfo: ['Dealer in office printers'],
  handwrittenInfo: ['Needs 20 cartridges urgently'],
  voiceSummary: 'Wants a quote for 20 cartridges next week.',
  productsWanted: ['TIJ cartridge'],
  quantities: ['20 units'],
  customerCommitments: ['Will share machine model on call'],
  salespersonCommitments: ['Send quote by Friday'],
  classification: 'HOT_SOFT_ORDER',
  confidence: 'MEDIUM',
  evidenceRefs: ['o1/u1/voice_note'],
};

test('invalid extraction schema is rejected with named issues', () => {
  const outcome = validateExtractionOutput({ ...valid, classification: 'MAYBE', evidenceRefs: [] });
  assert.equal(outcome.status, 'INVALID');
  if (outcome.status !== 'INVALID') assert.fail('narrowing');
  assert.ok(outcome.issues.some((i) => i.includes('classification')));
  assert.ok(outcome.issues.some((i) => i.includes('evidenceRefs')));
});

test('missing AI output never marks extraction successful', () => {
  for (const empty of [null, undefined, {}]) {
    const outcome = validateExtractionOutput(empty);
    assert.equal(outcome.status, 'EMPTY');
  }
});

test('enquiry and hot soft-order classifications stay distinct', () => {
  const enquiry = validateExtractionOutput({ ...valid, classification: 'ENQUIRY' });
  const hot = validateExtractionOutput({ ...valid, classification: 'HOT_SOFT_ORDER' });
  assert.equal(enquiry.status, 'SUCCEEDED');
  assert.equal(hot.status, 'SUCCEEDED');
  if (enquiry.status !== 'SUCCEEDED' || hot.status !== 'SUCCEEDED') assert.fail('narrowing');
  assert.notEqual(enquiry.proposal.classification, hot.proposal.classification);
  assert.equal(enquiry.proposal.classification, 'ENQUIRY');
  assert.equal(hot.proposal.classification, 'HOT_SOFT_ORDER');
});

test('every proposal is correctable and retains provenance', () => {
  const outcome = validateExtractionOutput(valid);
  assert.equal(outcome.status, 'SUCCEEDED');
  if (outcome.status !== 'SUCCEEDED') assert.fail('narrowing');
  const current = {
    version: 1,
    payload: outcome.proposal,
    provenance: { runId: 'r1', modelId: 'fixture', evidenceRefs: ['o1/u1/voice_note'], correctedBy: null, supersedes: null },
  };
  const corrected = correctProposal(current, { quantities: ['25 units'] }, 'manager-1');
  assert.equal(corrected.version, 2);
  assert.equal(corrected.status, 'CORRECTED');
  assert.deepEqual(corrected.payload.quantities, ['25 units']);
  assert.equal(corrected.provenance.supersedes, 1);
  assert.equal(corrected.provenance.correctedBy, 'manager-1');
  assert.deepEqual(corrected.provenance.evidenceRefs, ['o1/u1/voice_note']);
  assert.equal(current.version, 1);
  assert.deepEqual(current.payload.quantities, ['20 units']);
});

test('a fixture provider validates end to end without any live model claim', async () => {
  const result = await runExtraction(fixtureProvider('fixture-1', valid), {
    runId: 'r1',
    evidenceRefs: ['o1/u1/voice_note'],
  });
  assert.equal(result.status, 'SUCCEEDED');
  assert.equal(result.provenance?.modelId, 'fixture-1');
  const failing = await runExtraction(fixtureProvider('fixture-1', null), { runId: 'r2', evidenceRefs: [] });
  assert.equal(failing.status, 'EMPTY');
  assert.equal(failing.provenance, null);
});

test('proposals never execute: no sends, orders, CRM writes or model calls', async () => {
  const lib = await source('src/lib/commercial/proposals.ts');
  assert.doesNotMatch(lib, /fetch\(/);
  assert.doesNotMatch(lib, /upsert(Company|Person)/);
  assert.doesNotMatch(lib, /processLead/);
  assert.doesNotMatch(lib, /@google\/genai|gemini/i);
});

test('migration 0007 is additive: runs plus versioned proposals', async () => {
  const migration = await source('migrations/0007_proposals.sql');
  assert.match(migration, /CREATE TABLE extraction_runs/);
  assert.match(migration, /CREATE TABLE commercial_proposals/);
  assert.match(migration, /CORRECTED/);
  assert.doesNotMatch(migration, /ALTER TABLE/);
});
