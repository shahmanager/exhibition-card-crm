/**
 * How CardDesk writes a number, and the craft rules that are cheap to regress.
 *
 * The formatting tests pin behaviour the client's owner will notice in five seconds and
 * would not be able to name: lakh/crore grouping, units set apart from values, and a
 * zero that does not compete with the numbers that matter.
 *
 * The source guards pin the fixes for the "looks basic" verdict — one loud number, real
 * easing curves, a fixed row rhythm, right-aligned numeric headers — because every one
 * of them is a single line that could be undone by accident.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { count, countWithZero, figureText, groupIndian, rupees, score } from '../src/lib/number';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

/**
 * Source guards must scan CODE, not comments.
 *
 * A test that greps raw file text will happily match a sentence in a doc comment that
 * explains why the thing it forbids was removed — which is a test passing, or failing,
 * for entirely the wrong reason. This project has already paid for that class of
 * mistake (CLAUDE.md: "Scan code, not comments, when asserting on source").
 */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ');
}


test('grouping is Indian, not Western', () => {
  assert.equal(groupIndian(1_245_678), '12,45,678');
  assert.equal(groupIndian(100_000), '1,00,000');
  assert.equal(groupIndian(9_999), '9,999');
  assert.equal(groupIndian(840), '840');
});

test('rupees are written the way the owner says them', () => {
  assert.equal(figureText(rupees(840)), '₹840');
  assert.equal(figureText(rupees(84_000)), '₹84,000');
  assert.equal(figureText(rupees(1_245_678)), '₹12.46L');
  assert.equal(figureText(rupees(24_500_000)), '₹2.45Cr');
  // Below one lakh stays exact: a quotation is quoted to the rupee.
  assert.equal(figureText(rupees(99_999)), '₹99,999');
  assert.equal(figureText(rupees(100_000)), '₹1.00L');
});

test('the unit and the fraction are separable, so they can be set apart from the value', () => {
  const figure = rupees(1_245_678);
  assert.equal(figure.prefix, '₹');
  assert.equal(figure.value, '12');
  assert.equal(figure.fraction, '46');
  assert.equal(figure.suffix, 'L');
  // `92 score` at one size in one colour reads as a phrase; split, it reads as a quantity.
  assert.equal(score(92).suffix, 'score');
  assert.equal(score(92).value, '92');
});

test('a literal zero renders as an en dash where a run of zeroes would be noise', () => {
  assert.equal(count(0).blank, true);
  assert.equal(count(0).value, '–');
  assert.equal(count(null).blank, true);
  // ...but a count that is meaningful at zero says zero. "0 orders" is a real answer.
  assert.equal(countWithZero(0).blank, false);
  assert.equal(countWithZero(0).value, '0');
});

test('a negative figure keeps its sign through the lakh conversion', () => {
  assert.equal(figureText(rupees(-1_245_678)), '₹-12.46L');
  assert.equal(figureText(rupees(-500)), '₹-500');
});

test('absent is never rendered as zero anywhere', () => {
  for (const figure of [count(undefined), countWithZero(null), rupees(null), score(undefined)]) {
    assert.equal(figure.blank, true);
    assert.equal(figureText(figure), '–');
  }
});

test('exactly one number on the summary is allowed to be loud', async () => {
  const [css, strip] = await Promise.all([
    source('src/app/globals.css'),
    source('src/components/desk/SummaryStrip.tsx'),
  ]);

  // Taste is a controlled ratio, not an absence: six equal 36px numerals averaged out
  // to no hierarchy at all, which was the whole "looks basic" verdict.
  assert.match(css, /\.figure-hero/);
  const heroUses = code(strip).split('size="hero"').length - 1;
  assert.equal(heroUses, 1, 'the summary strip must promote exactly one figure to hero');
});

test('the design system defines its own easing, rather than inheriting Material default', async () => {
  const [css, tailwind] = await Promise.all([
    source('src/app/globals.css'),
    source('tailwind.config.ts'),
  ]);

  assert.match(css, /--ease-out:\s*cubic-bezier/);
  assert.match(tailwind, /transitionTimingFunction/);
  assert.match(tailwind, /out:\s*'var\(--ease-out\)'/);
});

test('the table holds a fixed row rhythm and right-aligns numeric headers', async () => {
  const row = await source('src/components/desk/LeadTableRow.tsx');

  // Ragged, top-aligned multi-line rows destroy the baseline the eye runs along.
  assert.match(code(row), /h-10 border-b border-border align-middle/);
  assert.doesNotMatch(code(row), /align-top/);
  // A right-aligned value under a left-aligned header is the classic generated-table tell.
  assert.match(code(row), /numeric \? 'text-right' : 'text-left'/);
});

test('the UI face is the authored one, and the figure face is tuned for display', async () => {
  const [css, layout] = await Promise.all([
    source('src/app/globals.css'),
    source('src/app/layout.tsx'),
  ]);

  assert.match(code(css), /Instrument Sans/);
  assert.doesNotMatch(code(css), /IBM Plex Sans/);
  assert.match(code(layout), /Instrument\+Sans/);
  // Serifs carry their own optical spacing; sans-serif display tracking cramped them.
  assert.match(code(css), /letter-spacing:\s*-0\.005em/);
  // Browsers map opsz to the rendered size, which thins hairlines exactly where the
  // figure must dominate.
  assert.match(code(css), /font-variation-settings:\s*'opsz'\s*20/);
});

test('the page breaks its own container grid exactly once', async () => {
  const strip = await source('src/components/desk/SummaryStrip.tsx');
  // A stack of identical full-width rectangles reads as generated no matter how good
  // the palette is.
  assert.match(code(strip), /-mx-4[^'"`]*border-b border-border-strong/);
});

test('Ask never lets a model produce a count, and admits when it saw only part of the set', async () => {
  const [route, types, client] = await Promise.all([
    source('src/app/api/ask/route.ts'),
    source('src/types/index.ts'),
    source('src/app/(desk)/ask/components/AskClient.tsx'),
  ]);

  // The bug this pins: queryRows capped at 100 and the model's prose was returned
  // verbatim, so "how many leads from Pune?" over 140 matches produced a number the
  // model derived from the 100 rows it happened to see.
  assert.match(code(route), /countMatches/);
  assert.match(code(route), /count\(\*\)/);
  assert.match(code(route), /filterConditions/, 'the count and the rows must share one WHERE clause');
  assert.match(code(route), /NEVER state a count/);
  assert.match(types, /matchedCount/);

  // The UI shows the SQL count, not a number parsed out of the prose.
  assert.match(code(client), /result\.matchedCount/);
  assert.match(code(client), /result\.shownCount < result\.matchedCount/);
});
