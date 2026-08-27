/**
 * CSV reading and cell parsing.
 *
 * This is the front door for a client's real customer and invoice history, and every
 * mistake it can make is silent: a misread date becomes a wrong reorder interval, a
 * misread amount becomes a wrong lifetime value, a phone number normalised differently
 * from the one on an incoming call means the call is filed against nobody. So the cases
 * below are the ones that actually occur in Indian exports rather than a tour of the
 * happy path.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CsvError, parseCsv, splitCsv } from '../src/lib/import/csv';
import {
  detectDateOrder,
  parseImportDate,
  parseIndianPhone,
  parsePaise,
  parseQuantity,
} from '../src/lib/import/fields';

// ── CSV ──────────────────────────────────────────────────────────────────────────

test('a quoted field keeps its commas, newlines and doubled quotes', () => {
  const rows = splitCsv('a,"x, y","line1\nline2","say ""hi"""');
  assert.deepEqual(rows, [['a', 'x, y', 'line1\nline2', 'say "hi"']]);
});

test('the Excel byte-order mark does not poison the first column name', () => {
  // Without stripping, the header is "﻿Name" and the import reports that a Name
  // column is missing from a file that visibly has one.
  const table = parseCsv('﻿Name,City\nSharma,Thane\n');
  assert.deepEqual(table.headers, ['Name', 'City']);
  assert.equal(table.rows[0].cells.Name, 'Sharma');
});

test('CRLF, LF and a trailing newline produce exactly the real rows', () => {
  const table = parseCsv('Name,City\r\nA,Thane\r\nB,Pune\r\n');
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[1].cells.City, 'Pune');
});

test('blank lines in the middle and at the end are skipped, not imported as rows', () => {
  const table = parseCsv('Name\nA\n\n\nB\n\n');
  assert.deepEqual(table.rows.map((r) => r.cells.Name), ['A', 'B']);
});

test('line numbers point at the real line in the file the user is looking at', () => {
  const table = parseCsv('Name\nA\nB\n');
  assert.equal(table.rows[0].line, 2);
  assert.equal(table.rows[1].line, 3);
});

test('a ragged row is reported, never padded into looking correct', () => {
  const table = parseCsv('Name,City,Phone\nA,Thane\nB,Pune,98925 33418\n');
  assert.match(table.rows[0].problem ?? '', /Expected 3 values, found 2/);
  assert.equal(table.rows[1].problem, null);
});

test('an unclosed quote fails the file rather than swallowing the rest of it', () => {
  assert.throws(() => parseCsv('Name\n"unterminated\n'), CsvError);
});

test('a duplicated column is refused instead of one silently winning', () => {
  assert.throws(() => parseCsv('Name,Name\nA,B\n'), /appears twice/);
});

test('an empty file and a header-only file each say which they are', () => {
  assert.throws(() => parseCsv(''), /empty/i);
  assert.throws(() => parseCsv('Name,City\n'), /no data/i);
});

test('the row cap refuses rather than truncating', () => {
  // Silent truncation of an import is the worst possible outcome: the client believes
  // their whole book is loaded and the analytics are quietly computed over a fragment.
  const csv = 'Name\n' + Array.from({ length: 12 }, (_, i) => `Row ${i}`).join('\n');
  assert.throws(() => parseCsv(csv, { maxRows: 10 }), /more than 10 rows/);
});

// ── Money ────────────────────────────────────────────────────────────────────────

test('rupees in Indian grouping, with or without a symbol, become exact paise', () => {
  assert.deepEqual(parsePaise('1,18,000'), { ok: true, value: 11800000 });
  assert.deepEqual(parsePaise('₹1,18,000.00'), { ok: true, value: 11800000 });
  assert.deepEqual(parsePaise('Rs. 1180'), { ok: true, value: 118000 });
  assert.deepEqual(parsePaise('118,000'), { ok: true, value: 11800000 });
  assert.deepEqual(parsePaise('0'), { ok: true, value: 0 });
});

test('a fraction is exact, not floating point', () => {
  // Math.round(118000.07 * 100) goes through 11800006.999999998. Doing it on the digit
  // string cannot.
  assert.deepEqual(parsePaise('118000.07'), { ok: true, value: 11800007 });
  assert.deepEqual(parsePaise('1180.5'), { ok: true, value: 118050 });
});

test('a credit note in accounting parentheses is negative', () => {
  assert.deepEqual(parsePaise('(1,180.00)'), { ok: true, value: -118000 });
  assert.deepEqual(parsePaise('-1180'), { ok: true, value: -118000 });
});

test('anything that is not purely an amount is refused with the cell quoted back', () => {
  for (const bad of ['1180 approx', '11.80.00', 'abc', '', '1180.555', '₹']) {
    const result = parsePaise(bad);
    assert.equal(result.ok, false, bad);
  }
  const result = parsePaise('1180 approx');
  assert.equal(result.ok, false);
  assert.match((result as { reason: string }).reason, /1180 approx/);
});

// ── Dates ────────────────────────────────────────────────────────────────────────

test('the file, not the row, decides how a numeric date is read', () => {
  // One date cannot settle it; a column of them usually can. The first value above 12
  // is the evidence.
  assert.deepEqual(detectDateOrder(['03/04/2026', '17/04/2026']), { order: 'DMY', conflict: false });
  assert.deepEqual(detectDateOrder(['04/17/2026', '03/04/2026']), { order: 'MDY', conflict: false });
  assert.deepEqual(detectDateOrder(['03/04/2026', '01/02/2026']), { order: 'UNKNOWN', conflict: false });
});

test('a file containing evidence of both orders is a conflict, not a coin toss', () => {
  const result = detectDateOrder(['17/04/2026', '04/17/2026']);
  assert.equal(result.conflict, true);
  assert.equal(result.order, 'UNKNOWN');
});

test('an ambiguous numeric date is refused rather than assumed', () => {
  const result = parseImportDate('03/04/2026', 'UNKNOWN');
  assert.equal(result.ok, false);
  assert.match((result as { reason: string }).reason, /day-month or month-day/);
});

test("Tally's month-name format is unambiguous and reads correctly", () => {
  const result = parseImportDate('1-Apr-2026');
  assert.equal(result.ok, true);
  assert.equal((result as { value: Date }).value.toISOString(), '2026-03-31T18:30:00.000Z');
});

test('a date is stored at midnight IST, so it does not read as the day before in India', () => {
  // The same class of bug as L-013: 00:00Z on 1 April is 31 March for every reader here.
  const result = parseImportDate('2026-04-01');
  assert.equal(result.ok, true);
  const value = (result as { value: Date }).value;
  assert.equal(value.toISOString(), '2026-03-31T18:30:00.000Z');
  // Read back in IST it is the first, which is the whole point.
  const ist = new Date(value.getTime() + 5.5 * 60 * 60 * 1000);
  assert.equal(ist.getUTCDate(), 1);
  assert.equal(ist.getUTCMonth(), 3);
});

test('an impossible date is refused, never rolled forward the way new Date() would', () => {
  // new Date(2026, 1, 31) silently becomes 3 March, and an invoice three days out is a
  // wrong reorder interval that nothing surfaces.
  const result = parseImportDate('31/02/2026', 'DMY');
  assert.equal(result.ok, false);
  assert.match((result as { reason: string }).reason, /not a real date/);
});

test('two-digit years expand the way an invoice means them', () => {
  const y26 = parseImportDate('1-Apr-26');
  assert.equal((y26 as { value: Date }).value.getUTCFullYear(), 2026);
  const y98 = parseImportDate('1-Apr-98');
  assert.equal((y98 as { value: Date }).value.getUTCFullYear(), 1998);
});

test('the same day in DMY and MDY are genuinely different days', () => {
  const dmy = parseImportDate('03/04/2026', 'DMY');
  const mdy = parseImportDate('03/04/2026', 'MDY');
  assert.notEqual(
    (dmy as { value: Date }).value.getTime(),
    (mdy as { value: Date }).value.getTime(),
  );
});

// ── Phone ────────────────────────────────────────────────────────────────────────

test('every way an Indian mobile is written normalises to one E.164 key', () => {
  // This is what makes an incoming call find its customer. If the imported form and the
  // call's form differ by a space, the call is filed against nobody.
  for (const written of ['9892533418', '98925 33418', '+91 98925 33418', '919892533418', '09892533418', '(989) 253-3418']) {
    assert.deepEqual(parseIndianPhone(written), { ok: true, value: '+919892533418' }, written);
  }
});

test('a Mumbai landline with its STD code is accepted', () => {
  assert.deepEqual(parseIndianPhone('022-2841-1234'), { ok: true, value: '+912228411234' });
});

test('a placeholder number is refused rather than filed against a real customer', () => {
  assert.equal(parseIndianPhone('1234567890').ok, false);
  assert.equal(parseIndianPhone('12345').ok, false);
  assert.equal(parseIndianPhone('not a number').ok, false);
});

test('the refusal says how many digits were found, so the user can see the typo', () => {
  const result = parseIndianPhone('98925 3341');
  assert.equal(result.ok, false);
  assert.match((result as { reason: string }).reason, /9 digits/);
});

// ── Quantity ─────────────────────────────────────────────────────────────────────

test('a boolean is never a quantity', () => {
  // `true` becomes 1 through JSON and loose comparison. This has been paid for twice in
  // the sibling project, which is why it is an explicit check and not an assumption.
  assert.equal(parseQuantity(true).ok, false);
  assert.equal(parseQuantity(false).ok, false);
});

test('a fractional quantity is allowed but zero and negative are not', () => {
  assert.deepEqual(parseQuantity('2.5'), { ok: true, value: 2.5 });
  assert.equal(parseQuantity('0').ok, false);
  assert.equal(parseQuantity('-3').ok, false);
});

test('repeated and sequential digits are placeholders, not numbers', () => {
  // These pass every structural rule — right length, plausible leading digit — and are
  // still filler somebody typed to get past a required field. Imported as real they
  // become a contact that an incoming call can match, filing it against the wrong
  // business entirely.
  for (const fake of ['1234567890', '9999999999', '0987654321', '2222222222']) {
    assert.equal(parseIndianPhone(fake).ok, false, fake);
  }
  // And a real number that merely contains a run is still fine.
  assert.equal(parseIndianPhone('9822345678').ok, true);
});
