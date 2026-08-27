/**
 * Product resolution: what a salesperson said → a catalogue item.
 *
 * The demand figures this client cares about are built on these matches, so a false
 * positive here becomes a wrong number on a chart later. The bare-number cases are the
 * point of the whole test file: this catalogue is identified by four-digit numbers that
 * also look like quantities, pin codes and prices.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CATALOG, compatibleWith, findSku } from '../src/lib/products/catalog';
import { readProducts, suggestCompatible } from '../src/lib/products/match';

const skus = (r: ReturnType<typeof readProducts>) => r.matches.map((m) => m.item.sku).sort();

test('a distinctive alias resolves without needing any context', () => {
  assert.deepEqual(skus(readProducts(['iq800'])), ['GEN-IQ800']);
  assert.deepEqual(skus(readProducts(['Bentsai B10'])), ['PRN-BENTSAI-B10']);
  // The client writes it "Loogal"; the brand is "Logal". Both must land.
  assert.deepEqual(skus(readProducts(['loogal w108'])), ['PRN-LOGAL-W108']);
});

test('a bare cartridge number resolves only when the line is about products', () => {
  assert.deepEqual(skus(readProducts(['2590 solvent cartridge'])), ['HP-2590']);
  assert.deepEqual(skus(readProducts(['needs 2580 ink'])), ['HP-2580']);
  assert.deepEqual(skus(readProducts(['hp 2510'])), ['HP-2510']);
});

test('a bare number with no product context is NOT a product', () => {
  // The failure this file exists to prevent: a quantity read as a cartridge, and a
  // demand chart built on it that nobody can explain.
  assert.deepEqual(skus(readProducts(['quote for 2500 units'])), []);
  assert.deepEqual(skus(readProducts(['office at 2590 sector road'])), []);
  assert.deepEqual(skus(readProducts(['budget 1918 rupees'])), []);
  assert.deepEqual(skus(readProducts(['call 9967480780'])), []);
});

test('unrecognised text is preserved verbatim, never dropped', () => {
  // The catalogue is seeded from a public website and is incomplete by construction, so
  // "no match" must mean "not recognised" and never "not wanted".
  const reading = readProducts(['Nitrogen purge kit', '2590 cartridge']);
  assert.deepEqual(reading.unmatched, ['Nitrogen purge kit']);
  assert.deepEqual(skus(reading), ['HP-2590']);
});

test('the longest alias wins, so one mention is one demand signal', () => {
  const reading = readProducts(['hp 2590 solvent']);
  assert.equal(reading.matches.length, 1);
  assert.equal(reading.matches[0].item.sku, 'HP-2590');
  // 'hp 2590 solvent' is a longer, more specific alias than 'hp 2590' or '2590', so it
  // is the better explanation of the text and the one reported.
  assert.equal(reading.matches[0].matchedText, 'hp 2590 solvent');
});

test('the same item across two lines is counted once', () => {
  const reading = readProducts(['2590 cartridge', 'also hp2590 for the second machine']);
  assert.equal(reading.matches.length, 1);
  assert.equal(reading.matches[0].item.sku, 'HP-2590');
});

test('a chemistry with no named item reports the family, marked low confidence', () => {
  const reading = readProducts(['wants UV curable ink']);
  assert.equal(reading.matches.length, 1);
  assert.equal(reading.matches[0].confidence, 'LOW');
  assert.equal(reading.matches[0].item.chemistry, 'UV');
});

test('compatibility is a hand-authored fact, not a learned association', () => {
  const b10 = compatibleWith('PRN-BENTSAI-B10').map((i) => i.sku);
  assert.ok(b10.includes('HP-2580'));
  assert.ok(b10.includes('HP-2590'));
  // A cartridge has no `fits` of its own in this direction; the map is printer-led.
  assert.deepEqual(compatibleWith('SPR-DISPLAY'), []);
});

test('suggestions never repeat what the customer already asked for', () => {
  const reading = readProducts(['bentsai b10 printer', '2580 cartridge']);
  const suggested = suggestCompatible(reading).map((i) => i.sku);
  assert.ok(!suggested.includes('HP-2580'), 'must not suggest the item just requested');
  assert.ok(suggested.includes('HP-2590') || suggested.includes('HP-2510'));
});

test('every catalogue entry is well-formed and cross-references something real', () => {
  const ids = new Set(CATALOG.map((i) => i.sku));
  assert.equal(ids.size, CATALOG.length, 'SKUs must be unique');

  for (const item of CATALOG) {
    assert.ok(item.name.trim(), `${item.sku} needs a name`);
    assert.ok(item.aliases.length > 0, `${item.sku} needs at least one alias`);
    assert.equal(findSku(item.sku)?.sku, item.sku);
    for (const fit of item.fits ?? []) {
      assert.ok(ids.has(fit), `${item.sku} claims to fit unknown SKU ${fit}`);
    }
    if (item.kind === 'CARTRIDGE') {
      assert.ok(item.consumable, `${item.sku} is a cartridge and must be consumable`);
      assert.ok(item.chemistry, `${item.sku} needs a chemistry — it decides the substrate`);
    }
  }
});

test('no price is hardcoded anywhere in the catalogue', async () => {
  // Price belongs to Tally, carries an `as of`, and is never baked into source (I6).
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../src/lib/products/catalog.ts', import.meta.url), 'utf8');
  const code = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  assert.doesNotMatch(code, /price|mrp|rate:/i);
});
