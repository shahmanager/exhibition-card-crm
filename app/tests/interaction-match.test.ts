/**
 * Matching a conversation to a customer.
 *
 * The failure this guards against has no error message: a recorded call attached to the
 * wrong business puts one customer's pricing and complaints on another customer's
 * record, where the next salesperson to open it will read them as fact. Every test here
 * is a case where a plausible-looking heuristic would have made that mistake.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lastTenDigits,
  matchInteraction,
  type ChannelIndexEntry,
  type LeadIndexEntry,
} from '../src/lib/interactions/match';

const channel = (partyId: string, partyName: string, valueNorm: string): ChannelIndexEntry => ({
  partyId, partyName, valueNorm,
});

const BOOK: ChannelIndexEntry[] = [
  channel('p1', 'Sharma Pharma Packaging', '+919892533418'),
  channel('p1', 'Sharma Pharma Packaging', '+912228411234'),
  channel('p2', 'Deccan Woodcraft', '+919822010945'),
];

test('one customer holding the number is a match, and says why', () => {
  const result = matchInteraction('+919892533418', BOOK);
  assert.equal(result.status, 'MATCHED');
  assert.equal(result.partyId, 'p1');
  assert.match(result.explanation, /Sharma Pharma Packaging/);
});

test('a customer with several numbers is matched on any of them', () => {
  assert.equal(matchInteraction('+912228411234', BOOK).partyId, 'p1');
});

test('the same number listed twice for one customer is still one match, not ambiguity', () => {
  // Duplicated contact rows are ordinary — an import and a salesperson both added it.
  // Treating that as "two candidates" would send a clean match to a human queue.
  const withDuplicate = [...BOOK, channel('p1', 'Sharma Pharma Packaging', '+919892533418')];
  assert.equal(matchInteraction('+919892533418', withDuplicate).status, 'MATCHED');
});

test('a switchboard shared by two businesses is ambiguous, never the first one found', () => {
  // Two group companies on one landline is common. Picking either would be wrong half
  // the time, and wrong silently.
  const shared = [...BOOK, channel('p3', 'Sharma Exports', '+912228411234')];
  const result = matchInteraction('+912228411234', shared);
  assert.equal(result.status, 'AMBIGUOUS');
  assert.equal(result.partyId, null, 'an ambiguous match must never carry a party');
  assert.deepEqual(result.candidates.map((c) => c.label).sort(), [
    'Sharma Exports',
    'Sharma Pharma Packaging',
  ]);
});

test('the same subscriber written three different ways still finds their record', () => {
  // A call log gives +91…, a Tally ledger gives 10 digits, a spreadsheet gives 0…. All
  // three are one person, and failing to see that files their calls against nobody.
  for (const written of ['9892533418', '09892533418', '+919892533418']) {
    const result = matchInteraction(written, BOOK);
    assert.equal(result.status, 'MATCHED', written);
    assert.equal(result.partyId, 'p1', written);
  }
});

test('a loose match says it was loose, so the evidence is visible', () => {
  const result = matchInteraction('9892533418', BOOK);
  assert.match(result.explanation, /last ten digits/);
});

test('an unknown number is unmatched, and the sentence says what to do', () => {
  const result = matchInteraction('+919000000123', BOOK);
  assert.equal(result.status, 'UNMATCHED');
  assert.equal(result.partyId, null);
  assert.match(result.explanation, /Attach it to a customer/);
});

test('no number at all is unmatched rather than an error', () => {
  const result = matchInteraction(null, BOOK);
  assert.equal(result.status, 'UNMATCHED');
  assert.equal(result.candidates.length, 0);
});

test('a captured lead is a candidate, never an automatic match', () => {
  // A lead is someone we met once at a stand. Promoting that to "this is their customer
  // record" is a commercial decision, not a string comparison.
  const leads: LeadIndexEntry[] = [
    { leadId: 'l1', leadName: 'R Verma', companyName: 'Verma Textiles', phoneNorm: '+919920930017' },
  ];
  const result = matchInteraction('+919920930017', BOOK, leads);
  assert.equal(result.status, 'AMBIGUOUS');
  assert.equal(result.partyId, null);
  assert.equal(result.candidates[0].leadId, 'l1');
  assert.equal(result.candidates[0].label, 'Verma Textiles');
});

test('a customer wins over a lead holding the same number', () => {
  // The customer record is the stronger fact; a stale lead should not drag a real
  // customer's call into a review queue.
  const leads: LeadIndexEntry[] = [
    { leadId: 'l1', leadName: 'Old Card', companyName: 'Sharma Pharma', phoneNorm: '+919892533418' },
  ];
  const result = matchInteraction('+919892533418', BOOK, leads);
  assert.equal(result.status, 'MATCHED');
  assert.equal(result.partyId, 'p1');
});

test('an empty customer book matches nothing rather than throwing', () => {
  assert.equal(matchInteraction('+919892533418', []).status, 'UNMATCHED');
});

test('a MATCHED decision is the only kind that carries a party id', () => {
  const shared = [...BOOK, channel('p3', 'Sharma Exports', '+912228411234')];
  for (const peer of ['+912228411234', '+919000000123', null]) {
    const result = matchInteraction(peer, shared);
    if (result.status !== 'MATCHED') assert.equal(result.partyId, null, String(peer));
  }
});

test('last ten digits ignores formatting and refuses a short number', () => {
  assert.equal(lastTenDigits('+91 98925 33418'), '9892533418');
  assert.equal(lastTenDigits('98925'), null);
});
