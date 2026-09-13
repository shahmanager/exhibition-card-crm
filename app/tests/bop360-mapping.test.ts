import assert from 'node:assert/strict';
import test from 'node:test';

import { buildCapturePayload, type MappableLead } from '../src/lib/bop360/mapping';

const syntheticLead = (overrides: Partial<MappableLead> = {}): MappableLead => ({
  clientLeadId: '44444444-4444-4444-8444-444444444444',
  capturedAt: new Date('2026-09-07T10:00:00.000Z'),
  capturedByName: 'Ramesh',
  noteTranscript: null,
  noteTranscriptEn: null,
  extraction: {
    fullName: 'Asha Shah',
    jobTitle: 'Purchase Manager',
    companyName: 'Acme Industries',
    phones: ['+919820012345'],
    emails: ['asha@acme.example'],
    website: 'https://acme.example',
    addressFull: 'Plot 12, MIDC Bhosari, Pune',
    addresses: ['Plot 12, MIDC Bhosari, Pune'],
    otherRelevantDetails: ['Deals in industrial drums'],
    writtenNotes: ['Need 10 drums, quote fast'],
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    gstin: '27AAAAA0000A1Z5',
    rawText: 'ACME INDUSTRIES Asha Shah',
    fieldConfidence: { fullName: 'HIGH' },
  },
  insight: {
    intentType: 'SOFT_ORDER',
    intentEvidence: ['wants to purchase 10 drums'],
    interestedIn: 'industrial drums',
    requirements: ['10 pieces, 200L'],
    quantities: ['10 pieces'],
    commercialSignals: ['asked for a quote'],
    constraints: ['delivery in 2 weeks'],
    commitments: ['will confirm after quote'],
    followUpQuestions: ['which grade?'],
    painPoint: 'late supplier',
    budgetSignal: null,
    timeline: '2 weeks',
    nextAction: 'send quote',
    temperature: 'HOT',
    leadScore: 82,
    scoreReason: 'explicit quantity and quote ask',
    tags: [],
    summary: 'Wants 10 drums with a fast quote.',
  },
  assets: [
    { kind: 'CARD_IMAGE', storageKey: 'org-1/44444444-4444-4444-8444-444444444444/card_image', mimeType: 'image/jpeg', bytes: 1200 },
    { kind: 'VOICE_NOTE', storageKey: 'org-1/44444444-4444-4444-8444-444444444444/voice_note', mimeType: 'audio/webm', bytes: 3400 },
  ],
  ...overrides,
});

const TARGET = { exhibitionId: 'exh-1', sessionId: 'sess-1' };

test('the device UUID is the capture UUID and timestamps stay strict UTC', () => {
  const payload = buildCapturePayload(syntheticLead(), TARGET);
  assert.equal(payload.captureUuid, '44444444-4444-4444-8444-444444444444');
  assert.equal(payload.capturedAt, '2026-09-07T10:00:00.000Z');
  assert.match(payload.capturedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(payload.exhibitionId, 'exh-1');
  assert.equal(payload.sessionId, 'sess-1');
});

test('contact, address, website and GSTIN survive; linker keys are populated', () => {
  const { cardFields } = buildCapturePayload(syntheticLead(), TARGET);
  assert.equal(cardFields.company, 'Acme Industries');
  assert.equal(cardFields.name, 'Asha Shah');
  assert.equal(cardFields.email, 'asha@acme.example');
  assert.deepEqual(cardFields.phones, ['+919820012345']);
  assert.equal(cardFields.website, 'https://acme.example');
  assert.equal(cardFields.address, 'Plot 12, MIDC Bhosari, Pune');
  assert.equal(cardFields.gstin, '27AAAAA0000A1Z5');
  assert.equal(cardFields.jobTitle, 'Purchase Manager');
});

test('CARD, NOTE and VOICE evidence stay attached with references and text', () => {
  const { evidence } = buildCapturePayload(syntheticLead(), TARGET);
  assert.deepEqual(evidence.map((item) => item.kind), ['CARD', 'NOTE', 'VOICE']);
  const card = evidence[0];
  assert.equal(card.objectKey, 'org-1/44444444-4444-4444-8444-444444444444/card_image');
  assert.equal(card.transcript, 'ACME INDUSTRIES Asha Shah');
  assert.equal(evidence[1].transcript, 'Need 10 drums, quote fast');
  assert.equal(evidence[2].objectKey, 'org-1/44444444-4444-4444-8444-444444444444/voice_note');
});

test('commercial insight becomes NEEDS, PRODUCTS and SOFT_ORDER proposals', () => {
  const { proposals } = buildCapturePayload(syntheticLead(), TARGET);
  const kinds = proposals.map((proposal) => proposal.kind).sort();
  assert.deepEqual(kinds, ['NEEDS', 'PRODUCTS', 'SOFT_ORDER']);
  for (const proposal of proposals) {
    assert.ok(proposal.evidenceIndex >= 0 && proposal.evidenceIndex < 3);
  }
  assert.deepEqual(proposals.find((proposal) => proposal.kind === 'NEEDS')?.body, { needs: ['10 pieces, 200L'] });
  const products = proposals.find((proposal) => proposal.kind === 'PRODUCTS')?.body as { products: Array<{ name: string; quantities: string[]; commercialSignals: string[] }> };
  assert.equal(products.products[0].name, 'industrial drums');
  assert.deepEqual(products.products[0].quantities, ['10 pieces']);
  const softOrder = proposals.find((proposal) => proposal.kind === 'SOFT_ORDER')?.body as { commitments: string[] };
  assert.deepEqual(softOrder.commitments, ['will confirm after quote']);
});

test('an enquiry intent maps to ENQUIRY, never a soft order', () => {
  const lead = syntheticLead({
    insight: { ...syntheticLead().insight!, intentType: 'HOT_ENQUIRY', requirements: [] },
  });
  const kinds = buildCapturePayload(lead, TARGET).proposals.map((proposal) => proposal.kind);
  assert.ok(!kinds.includes('SOFT_ORDER'));
  assert.ok(!kinds.includes('NEEDS'));
  assert.ok(kinds.includes('ENQUIRY'));
});

test('a lead with no voice asset still carries its typed note as VOICE evidence', () => {
  const lead = syntheticLead({
    assets: [syntheticLead().assets[0]],
    noteTranscript: 'Met at hall 3, wants catalogue',
    noteTranscriptEn: null,
  });
  const voice = buildCapturePayload(lead, TARGET).evidence.find((item) => item.kind === 'VOICE');
  assert.equal(voice?.transcript, 'Met at hall 3, wants catalogue');
  assert.equal(voice?.objectKey, undefined);
});

test('no insight means no proposals, but card evidence still crosses', () => {
  const payload = buildCapturePayload(syntheticLead({ insight: null }), TARGET);
  assert.deepEqual(payload.proposals, []);
  assert.ok(payload.evidence.some((item) => item.kind === 'CARD'));
});
