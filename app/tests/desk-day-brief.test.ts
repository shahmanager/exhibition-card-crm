/**
 * The day brief: arithmetic, exclusivity, and the boundaries that decide a sentence.
 *
 * The brief makes numbered claims at the top of the first screen a manager sees. These
 * tests exist because a wrong number there is invisible — the prose still reads
 * perfectly — and because the whole design depends on a count never disagreeing with
 * the rows it links to.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import type { LeadSummary } from '../src/types';
import {
  COLD_AFTER_MS,
  buildDayBrief,
  isGoingCold,
  isOrderAwaitingStep,
  isSameIndiaDay,
  monogram,
  monogramTone,
} from '../src/lib/leads/brief';

const NOW = Date.parse('2026-08-27T09:00:00.000Z'); // 14:30 IST

function lead(overrides: Partial<LeadSummary> = {}): LeadSummary {
  return {
    id: crypto.randomUUID(),
    fullName: 'Anil Deshmukh',
    companyName: 'Sunrise Fabrication Works',
    primaryPhone: null,
    primaryEmail: null,
    website: null,
    temperature: 'WARM',
    leadScore: 50,
    summary: null,
    intentType: 'ENQUIRY',
    productsWanted: [],
    nextAction: null,
    stage: 'NEW',
    processingStatus: 'DONE',
    capturedByName: 'Ramesh',
    capturedAt: new Date(NOW - 60_000).toISOString(),
    needsReview: false,
    ...overrides,
  };
}

const ago = (ms: number) => new Date(NOW - ms).toISOString();
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const plain = (segments: { text: string }[]) => segments.map((s) => s.text).join('');

test('every count in the prose equals the length of the group it links to', () => {
  const leads = [
    lead({ intentType: 'CONFIRMED_ORDER', stage: 'NEW' }),
    lead({ intentType: 'SOFT_ORDER', stage: 'CONTACTED' }),
    lead({ intentType: 'HOT_ENQUIRY', temperature: 'HOT', stage: 'NEW', capturedAt: ago(6 * 60 * 60 * 1000) }),
    lead({ needsReview: true }),
    lead({ processingStatus: 'FAILED', intentType: null }),
    lead({ temperature: 'COLD', intentType: 'GENERAL_INTEREST' }),
  ];

  const brief = buildDayBrief(leads, NOW);
  const byId = Object.fromEntries(brief.groups.map((g) => [g.id, g.leads.length]));

  assert.equal(brief.counts.ordersOpen, byId['orders-open']);
  assert.equal(brief.counts.goingCold, byId['going-cold']);
  assert.equal(brief.counts.unsure, byId['unsure']);
  assert.equal(brief.counts.ordersOpen, 2);
  assert.equal(brief.counts.goingCold, 1);
  assert.equal(brief.counts.unsure, 2);
});

test('a lead appears in exactly one group', () => {
  // Both an open order AND flagged for review: it belongs under the order, because the
  // order is the action. Showing it twice would break the arithmetic in the paragraph.
  const both = lead({ intentType: 'CONFIRMED_ORDER', stage: 'NEW', needsReview: true });
  const brief = buildDayBrief([both], NOW);

  const appearances = brief.groups.flatMap((g) => g.leads).filter((l) => l.id === both.id);
  assert.equal(appearances.length, 1);
  assert.equal(brief.groups[0].id, 'orders-open');
  assert.equal(brief.counts.unsure, 0);
});

test('a closed order is not waiting on anything', () => {
  assert.equal(isOrderAwaitingStep(lead({ intentType: 'CONFIRMED_ORDER', stage: 'WON' })), false);
  assert.equal(isOrderAwaitingStep(lead({ intentType: 'SOFT_ORDER', stage: 'LOST' })), false);
  assert.equal(isOrderAwaitingStep(lead({ intentType: 'SOFT_ORDER', stage: 'QUALIFIED' })), true);
});

test('going cold is exactly four hours at NEW, not a minute before', () => {
  const hot = { temperature: 'HOT' as const, stage: 'NEW' as const };
  assert.equal(isGoingCold(lead({ ...hot, capturedAt: ago(COLD_AFTER_MS - 60_000) }), NOW), false);
  assert.equal(isGoingCold(lead({ ...hot, capturedAt: ago(COLD_AFTER_MS) }), NOW), true);
  // Advanced past NEW: somebody is on it, so silence is no longer the story.
  assert.equal(
    isGoingCold(lead({ temperature: 'HOT', stage: 'CONTACTED', capturedAt: ago(COLD_AFTER_MS * 2) }), NOW),
    false,
  );
  // Not hot at all.
  assert.equal(
    isGoingCold(lead({ temperature: 'COLD', stage: 'NEW', capturedAt: ago(COLD_AFTER_MS * 2) }), NOW),
    false,
  );
});

test('"today" is an IST calendar day, not the last 24 hours', () => {
  // 20:00 UTC on 26 Aug is 01:30 IST on 27 Aug — the same IST day as NOW, and it must
  // count as today even though it is more than 12 hours earlier.
  assert.equal(isSameIndiaDay(Date.parse('2026-08-26T20:00:00.000Z'), NOW), true);
  // 18:00 UTC on 26 Aug is 23:30 IST on 26 Aug — the previous IST day.
  assert.equal(isSameIndiaDay(Date.parse('2026-08-26T18:00:00.000Z'), NOW), false);

  const brief = buildDayBrief(
    [
      lead({ capturedAt: '2026-08-26T20:00:00.000Z' }),
      lead({ capturedAt: '2026-08-26T18:00:00.000Z' }),
    ],
    NOW,
  );
  assert.equal(brief.counts.capturedToday, 1);
});

test('an empty day says so instead of claiming zero leads were captured', () => {
  const brief = buildDayBrief([], NOW);
  assert.equal(brief.counts.capturedToday, 0);
  assert.match(plain(brief.sentences[0]), /Nothing has been captured today yet/);
  assert.equal(brief.allClear, true);
  assert.equal(brief.groups.length, 0);
});

test('a clear day is stated, not left as an empty screen', () => {
  const brief = buildDayBrief([lead({ stage: 'WON', intentType: 'CONFIRMED_ORDER' })], NOW);
  assert.equal(brief.allClear, true);
  assert.match(plain(brief.sentences.at(-1)!), /Nothing is waiting on you/);
});

test('singular and plural are both written, because "1 orders are waiting" reads as a bug', () => {
  const one = buildDayBrief([lead({ intentType: 'CONFIRMED_ORDER' })], NOW);
  assert.match(plain(one.sentences[1]), /1 order is still waiting/);

  const two = buildDayBrief(
    [lead({ intentType: 'CONFIRMED_ORDER' }), lead({ intentType: 'SOFT_ORDER' })],
    NOW,
  );
  assert.match(plain(two.sentences[1]), /2 orders are still waiting/);
});

test('the oldest waiting order is the one named in the sentence', () => {
  const brief = buildDayBrief(
    [
      lead({ intentType: 'CONFIRMED_ORDER', fullName: 'Recent', companyName: 'New Co', capturedAt: ago(60_000) }),
      lead({ intentType: 'SOFT_ORDER', fullName: 'Waiting Longest', companyName: 'Old Co', capturedAt: ago(9e6) }),
    ],
    NOW,
  );
  assert.match(plain(brief.sentences[1]), /Waiting Longest at Old Co/);
  assert.equal(brief.groups[0].leads[0].fullName, 'Waiting Longest');
});

test('every fact segment points at a group that exists, or at nothing', () => {
  const brief = buildDayBrief(
    [lead({ intentType: 'CONFIRMED_ORDER' }), lead({ needsReview: true })],
    NOW,
  );
  const ids = new Set(brief.groups.map((g) => g.id));
  for (const sentence of brief.sentences) {
    for (const seg of sentence) {
      if (seg.kind === 'fact' && seg.groupId !== null) {
        assert.ok(ids.has(seg.groupId), `sentence links to missing group ${seg.groupId}`);
      }
    }
  }
});

test('monograms never render blank, and their colour carries the urgency', () => {
  assert.equal(monogram(lead({ companyName: 'Sunrise Fabrication Works' })), 'SF');
  assert.equal(monogram(lead({ companyName: 'Meridian' })), 'ME');
  assert.equal(monogram(lead({ companyName: null, fullName: 'Anil Deshmukh' })), 'AD');
  assert.equal(monogram(lead({ companyName: null, fullName: null })), '??');

  assert.equal(monogramTone(lead({ intentType: 'CONFIRMED_ORDER', temperature: 'COLD' })), 'accent');
  assert.equal(monogramTone(lead({ intentType: 'HOT_ENQUIRY', temperature: 'WARM' })), 'hot');
  assert.equal(monogramTone(lead({ temperature: 'WARM', intentType: 'ENQUIRY' })), 'warm');
  assert.equal(monogramTone(lead({ temperature: 'COLD', intentType: 'ENQUIRY' })), 'cold');
});

test('Today is the landing screen and the full table has its own route', async () => {
  const [shell, dashboard, leadsPage] = await Promise.all([
    source('src/components/desk/Shell.tsx'),
    source('src/app/(desk)/dashboard/page.tsx'),
    source('src/app/(desk)/leads/page.tsx'),
  ]);

  assert.match(shell, /href:\s*['"]\/dashboard['"]/);
  assert.match(shell, /href:\s*['"]\/leads['"]/);
  assert.match(shell, /href:\s*['"]\/capture['"]/);
  assert.match(shell, /href:\s*['"]\/report\/day['"]/);
  assert.match(dashboard, /TodayClient|DayBrief|TodayBrief/);
  assert.match(leadsPage, /LeadsClient|DashboardClient/);
});

test('the brief states that its numbers are counted, and links claims to their rows', async () => {
  const today = await source('src/components/desk/TodayBrief.tsx');

  assert.match(today, /buildDayBrief/);
  assert.match(today, /counted/i, 'the screen must say the numbers are counted, not estimated');
  assert.doesNotMatch(today, /text-label[^'"`]*uppercase|uppercase[^'"`]*text-label/);
});

test('the Ledger direction is wired to real font tokens rather than a hardcoded family', async () => {
  const [css, tailwind, layout] = await Promise.all([
    source('src/app/globals.css'),
    source('tailwind.config.ts'),
    source('src/app/layout.tsx'),
  ]);

  assert.match(css, /--font-figure/);
  assert.match(css, /--font-ui/);
  assert.match(css, /\.figure\s*\{/);
  assert.match(tailwind, /figure:\s*'var\(--font-figure\)'/);
  assert.match(layout, /Newsreader/);
  assert.match(layout, /Instrument\+Sans/);
  assert.doesNotMatch(css, /@media \(prefers-color-scheme: dark\)/);
});

test('figure sizes are standalone utilities, so tailwind-merge cannot drop them', async () => {
  // Regression for L-012: `text-figure-xl` passed through cn() was silently removed as
  // a conflicting text colour, and 36px serif numerals rendered at inherited 15px with
  // no error anywhere. Any class in the `text-*` group is at risk the moment it shares
  // an element with a text colour.
  const css = await source('src/app/globals.css');
  for (const size of ['figure-sm', 'figure-md', 'figure-lg', 'figure-hero']) {
    const rule = css.split(String.fromCharCode(10)).find((line) => line.trim().startsWith(`.${size} `) || line.trim().startsWith(`.${size}{`));
    assert.ok(rule, `.${size} must be declared as a utility in globals.css`);
    assert.ok(rule.includes('font-size'), `.${size} must set its own font-size`);
  }

  const files = [
    'src/components/desk/SummaryStrip.tsx',
    'src/components/desk/TodayBrief.tsx',
    'src/components/desk/LeadTableRow.tsx',
    'src/components/desk/LeadsClient.tsx',
    'src/app/(desk)/report/day/page.tsx',
    'src/app/(desk)/review/components/ReviewClient.tsx',
    'src/app/(desk)/team/TeamPageClient.tsx',
    'tailwind.config.ts',
  ];
  for (const file of files) {
    assert.doesNotMatch(await source(file), /text-figure-/, `${file} must not use a text-figure-* size`);
  }
});
