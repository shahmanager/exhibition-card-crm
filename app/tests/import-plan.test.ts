/**
 * Planning an import.
 *
 * The plan is what a client reads before agreeing to write four thousand rows into their
 * own CRM, so the cases here are the ones where a plausible-looking import would be
 * quietly wrong: a duplicate inside the file, a customer name the book has never seen, a
 * column named the way Tally names it rather than the way we would.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCsv } from '../src/lib/import/csv';
import {
  EMPTY_BOOK,
  ImportPlanError,
  mapColumns,
  planCustomers,
  planOrders,
  type ExistingBook,
} from '../src/lib/import/plan';

const plan = (csv: string, book: ExistingBook = EMPTY_BOOK) => planCustomers(parseCsv(csv), book);
const orders = (csv: string, book: ExistingBook = EMPTY_BOOK) => planOrders(parseCsv(csv), book);

function book(over: Partial<ExistingBook>): ExistingBook {
  return { ...EMPTY_BOOK, ...over };
}

// ── Column mapping ───────────────────────────────────────────────────────────────

test('the headers a real export actually uses are recognised without renaming', () => {
  // "Party Name" is Tally, "customer_name" is a hand-made sheet, "GSTIN / UIN" is what
  // a GST report writes. A client should not have to edit their file to be understood.
  const { mapping, missing } = mapColumns(
    ['Party Name', 'Mobile No', 'GSTIN / UIN', 'City'],
    'CUSTOMERS',
  );
  assert.equal(missing.length, 0);
  assert.equal(mapping.name, 'Party Name');
  assert.equal(mapping.phone, 'Mobile No');
  assert.equal(mapping.gstin, 'GSTIN / UIN');
});

test('a missing required column names the spellings that would have worked', () => {
  assert.throws(() => plan('City,Phone\nThane,9892533418\n'), (err: Error) => {
    assert.ok(err instanceof ImportPlanError);
    assert.match(err.message, /business name/i);
    assert.match(err.message, /party name/);
    return true;
  });
});

// ── Customers ────────────────────────────────────────────────────────────────────

test('a plain customer list reads into normalised records', () => {
  const result = plan(
    'Name,Phone,City,Channel,Industry\n' +
      'Sharma Pharma Packaging,98925 33418,Ambernath,Direct,Pharma\n' +
      'Deccan Woodcraft,+91 98220 10945,Pune,Dealer,Furniture\n',
  );
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].phone, '+919892533418');
  assert.equal(result.rows[0].segment, 'PHARMA');
  assert.equal(result.rows[1].channel, 'DEALER');
  assert.equal(result.counts.create, 2);
  assert.equal(result.counts.rejected, 0);
});

test('a customer named twice in one file is rejected the second time, with the first line named', () => {
  // Importing them twice would split one customer's order history across two records,
  // and both halves would then look like a lapsing customer.
  const result = plan('Name\nSharma Pharma\nDeccan Woodcraft\nsharma pharma\n');
  assert.equal(result.rows.length, 2);
  assert.equal(result.problems.length, 1);
  assert.match(result.problems[0].reason, /also appears on line 2/);
});

test('a customer already in the book is counted as known, not as a new row', () => {
  const result = plan(
    'Name\nSharma Pharma Packaging\nNew Business Ltd\n',
    book({ partyByName: new Map([['sharma pharma packaging', 'party-1']]) }),
  );
  assert.equal(result.counts.create, 1);
  assert.equal(result.counts.alreadyKnown, 1);
});

test('a bad phone number loses the number, never the customer', () => {
  // The business is real even when the number is filler. Rejecting the row would
  // discard a genuine customer to protect a field.
  const result = plan('Name,Phone\nReal Business,1234567890\n');
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].phone, null);
  assert.match(result.warnings[0], /placeholder/);
});

test('a malformed GSTIN is dropped with a warning rather than stored', () => {
  const result = plan('Name,GSTIN\nA Business,27ABCDE1234F1Z5\nB Business,NOTAGSTIN\n');
  assert.equal(result.rows[0].gstin, '27ABCDE1234F1Z5');
  assert.equal(result.rows[1].gstin, null);
  assert.match(result.warnings.join(' '), /not a valid GSTIN/);
});

test('an unknown channel or segment falls back rather than inventing a category', () => {
  const result = plan('Name,Channel,Segment\nA,Wholesaler,Aerospace\n');
  assert.equal(result.rows[0].channel, 'DIRECT');
  assert.equal(result.rows[0].segment, null);
});

// ── Orders ───────────────────────────────────────────────────────────────────────

const ORDER_CSV =
  'Voucher No,Date,Party Name,Gross Total,Stock Item,Qty\n' +
  'INV-1001,17/04/2026,Sharma Pharma Packaging,"1,18,000.00",HP 2510 cartridge,4\n' +
  'INV-1002,03/05/2026,Deccan Woodcraft,"₹58,000",General IQ800 cartridge,2\n';

test("a Tally-shaped invoice register reads into orders with exact paise", () => {
  const result = orders(ORDER_CSV);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].totalPaise, 11800000);
  assert.equal(result.rows[0].docNo, 'INV-1001');
  assert.equal(result.rows[0].qty, 4);
  assert.equal(result.dateOrder, 'DMY');
  assert.equal(result.dateOrderAssumed, false);
});

test('the file decides the date order once, and says when it had to assume', () => {
  // Every date 12-or-below on both halves: the Indian convention is the right guess,
  // but the client is told it was a guess.
  const result = orders(
    'No,Date,Party,Amount\nA,03/04/2026,X,100\nB,01/02/2026,Y,200\n',
  );
  assert.equal(result.dateOrder, 'DMY');
  assert.equal(result.dateOrderAssumed, true);
  assert.match(result.warnings.join(' '), /could be read either way/);
});

test('a file whose dates contradict each other imports nothing at all', () => {
  // There is no reading of this file that is correct, so no reading is offered. Half a
  // book of invoices in the wrong month is worse than no book.
  assert.throws(
    () => orders('No,Date,Party,Amount\nA,17/04/2026,X,100\nB,04/17/2026,Y,200\n'),
    /not consistent/,
  );
});

test('an unreadable row is reported by line and the rest of the file still imports', () => {
  const result = orders(
    'No,Date,Party,Amount\n' +
      'A,17/04/2026,X,100\n' +
      'B,31/02/2026,Y,200\n' +
      'C,18/04/2026,Z,not-an-amount\n' +
      'D,19/04/2026,,400\n',
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.problems.length, 3);
  assert.match(result.problems[0].reason, /not a real date/);
  assert.match(result.problems[1].reason, /not an amount/);
  assert.match(result.problems[2].reason, /No customer name/);
});

test('a document number seen twice in one file is rejected the second time', () => {
  const result = orders(
    'No,Date,Party,Amount\nINV-1,17/04/2026,X,100\nINV-1,18/04/2026,X,200\n',
  );
  assert.equal(result.rows.length, 1);
  assert.match(result.problems[0].reason, /INV-1 also appears on line 2/);
});

test('a document already imported is counted as known, so re-uploading is safe', () => {
  const result = orders(ORDER_CSV, book({ orderDocNos: new Set(['inv-1001']) }));
  assert.equal(result.counts.alreadyKnown, 1);
  assert.equal(result.counts.create, 1);
});

test('customers the book has never heard of are announced before anything is written', () => {
  // They will be created, which is right — an invoice names a real business. But the
  // client must know that is about to happen, because a typo becomes a new customer.
  const result = orders(ORDER_CSV, book({ partyByName: new Map([['sharma pharma packaging', 'p1']]) }));
  assert.equal(result.rows[0].partyKey, 'p1');
  assert.equal(result.rows[1].partyKey, null);
  assert.match(result.warnings.join(' '), /1 customer name/);
});

test('a credit note in parentheses stays negative through the plan', () => {
  const result = orders('No,Date,Party,Amount\nCN-1,17/04/2026,X,"(1,180.00)"\n');
  assert.equal(result.rows[0].totalPaise, -118000);
});

test('counts add up to the rows read, so nothing vanishes between file and plan', () => {
  const result = orders(
    'No,Date,Party,Amount\nA,17/04/2026,X,100\nB,31/02/2026,Y,200\nC,18/04/2026,Z,300\n',
  );
  assert.equal(
    result.counts.create + result.counts.alreadyKnown + result.counts.rejected,
    result.counts.read,
  );
});
