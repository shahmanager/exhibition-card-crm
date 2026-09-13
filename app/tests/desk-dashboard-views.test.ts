/**
 * Desk Mode dashboard: saved-view semantics and design-system guards.
 *
 * The predicate tests pin a product definition ("needs action") that the summary strip
 * and the segmented views must agree on. The source guards pin the parts of the
 * redesign that are cheap to regress silently — an unreviewed dark theme creeping back
 * in, or uppercase micro-labels returning one component at a time.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import type { LeadSummary } from '../src/types';
import { countByView, filterByView, isCapped, isHot, isOrder, needsAction, needsReview } from '../src/lib/leads/views';

function lead(overrides: Partial<LeadSummary> = {}): LeadSummary {
  return {
    id: crypto.randomUUID(),
    fullName: 'Anil Deshmukh',
    companyName: 'Sunrise Fabrication Works',
    primaryPhone: '+91 98200 41122',
    primaryEmail: null,
    website: null,
    temperature: 'WARM',
    leadScore: 50,
    summary: 'Discussed press-brake tooling.',
    intentType: 'ENQUIRY',
    productsWanted: ['Press brake tooling'],
    nextAction: null,
    stage: 'NEW',
    processingStatus: 'DONE',
    capturedByName: 'Ramesh',
    capturedAt: new Date().toISOString(),
    needsReview: false,
    ...overrides,
  };
}

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('needs-action covers open leads with a next step or stated commercial intent', () => {
  assert.equal(needsAction(lead({ nextAction: 'Send rate card' })), true);
  assert.equal(needsAction(lead({ intentType: 'CONFIRMED_ORDER' })), true);
  assert.equal(needsAction(lead({ intentType: 'HOT_ENQUIRY' })), true);
  assert.equal(needsAction(lead()), false, 'no next action and no commercial urgency is not action');
});

test('a closed lead never appears in needs-action even with a next action attached', () => {
  // The failure mode of a plain "has a next action" filter: a won order keeps the next
  // action it was won with, and permanently occupies the manager's work queue.
  assert.equal(needsAction(lead({ stage: 'WON', nextAction: 'Confirm dispatch', intentType: 'CONFIRMED_ORDER' })), false);
  assert.equal(needsAction(lead({ stage: 'LOST', nextAction: 'Follow up next quarter' })), false);
});

test('orders and hot are separate questions', () => {
  assert.equal(isOrder(lead({ intentType: 'SOFT_ORDER' })), true);
  assert.equal(isOrder(lead({ intentType: 'HOT_ENQUIRY' })), false);
  assert.equal(isHot(lead({ intentType: 'HOT_ENQUIRY', temperature: 'WARM' })), true);
  assert.equal(isHot(lead({ temperature: 'HOT', intentType: 'ENQUIRY' })), true);
  assert.equal(isHot(lead({ temperature: 'COLD', intentType: 'ENQUIRY' })), false);
});

test('a failed extraction is review work, not an invisible row', () => {
  assert.equal(needsReview(lead({ processingStatus: 'FAILED' })), true);
  assert.equal(needsReview(lead({ needsReview: true })), true);
  assert.equal(needsReview(lead()), false);
});

test('summary counts agree exactly with the rows each view lists', () => {
  const leads = [
    lead({ intentType: 'CONFIRMED_ORDER', temperature: 'HOT' }),
    lead({ intentType: 'SOFT_ORDER', stage: 'WON' }),
    lead({ nextAction: 'Call Monday', temperature: 'HOT' }),
    lead({ processingStatus: 'FAILED', intentType: null, productsWanted: [] }),
    lead({ temperature: 'COLD', intentType: 'GENERAL_INTEREST' }),
  ];
  const counts = countByView(leads);

  for (const view of ['action', 'orders', 'hot', 'review', 'all'] as const) {
    assert.equal(counts[view], filterByView(view, leads).length, `${view} count must match its rows`);
  }
  assert.equal(counts.all, 5);
});

test('a full page is reported as capped so counts are never presented as org-wide', () => {
  assert.equal(isCapped(Array.from({ length: 200 }, () => lead())), true);
  assert.equal(isCapped([lead()]), false);
});

test('the leads table drives views and counts from the shared predicates and admits truncation', async () => {
  const leads = await source('src/components/desk/LeadsClient.tsx');

  assert.match(leads, /from '@\/lib\/leads\/views'/);
  assert.match(leads, /countByView/);
  assert.match(leads, /filterByView/);
  assert.match(leads, /isCapped/);
  assert.match(leads, /newest 200/i, 'the capped state must be stated on screen');
});

test('both lead screens read one feed, so a brief claim and a row count cannot disagree', async () => {
  const [today, leads] = await Promise.all([
    source('src/components/desk/TodayBrief.tsx'),
    source('src/components/desk/LeadsClient.tsx'),
  ]);

  for (const [name, text] of [['TodayBrief', today], ['LeadsClient', leads]] as const) {
    assert.match(text, /useLeadFeed/, `${name} must read the shared feed`);
    assert.doesNotMatch(text, /fetch\(['"`]\/api\/leads/, `${name} must not fetch leads itself`);
  }
});

test('manager navigation exposes capture, the day report, and sign out', async () => {
  const shell = await source('src/components/desk/Shell.tsx');

  assert.match(shell, /href:\s*['"]\/capture['"]/);
  assert.match(shell, /href:\s*['"]\/report\/day['"]/, 'the day report exists and must be reachable');
  assert.match(shell, /SignOutButton/);
  assert.match(shell, /aria-expanded/, 'mobile navigation is a disclosure, not six tiny tabs');
});

test('the product ships one reviewed light theme rather than an automatic dark palette', async () => {
  const [css, tailwind, layout] = await Promise.all([
    source('src/app/globals.css'),
    source('tailwind.config.ts'),
    source('src/app/layout.tsx'),
  ]);

  assert.doesNotMatch(css, /@media \(prefers-color-scheme: dark\)/);
  assert.match(css, /color-scheme:\s*light/);
  assert.match(tailwind, /darkMode:\s*'class'/);
  assert.doesNotMatch(layout, /prefers-color-scheme: dark/);
});

test('redesigned desk surfaces do not reintroduce all-caps micro-labels', async () => {
  const files = [
    'src/components/desk/Shell.tsx',
    'src/components/desk/LeadsClient.tsx',
    'src/components/desk/TodayBrief.tsx',
    'src/components/desk/LeadTableRow.tsx',
    'src/components/desk/LeadCard.tsx',
    'src/components/desk/SummaryStrip.tsx',
    'src/components/desk/LeadDetail.tsx',
    'src/components/desk/TeamCard.tsx',
    'src/app/(desk)/review/components/ReviewClient.tsx',
    'src/app/(desk)/ask/components/AskClient.tsx',
    'src/app/(desk)/report/day/page.tsx',
    'src/app/(desk)/team/TeamPageClient.tsx',
    'src/app/(desk)/settings/page.tsx',
  ];
  for (const file of files) {
    const text = await source(file);
    assert.doesNotMatch(text, /text-label[^'"`]*uppercase|uppercase[^'"`]*text-label/, `${file} must use sentence-case metadata`);
  }
});
