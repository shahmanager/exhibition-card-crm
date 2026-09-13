/**
 * Turning a spreadsheet into a plan: what would be created, what already exists, and
 * which rows cannot be read.
 *
 * Planning is separated from applying for one reason that matters commercially. A client
 * uploads four thousand invoices exported from an accounting system nobody here has
 * seen, and the first thing they need is not a success message — it is *"3,847 orders
 * for 212 customers, dates read as day-month, 6 rows rejected and here is why"*. An
 * import that writes first and reports afterwards cannot be reviewed, and an import
 * nobody reviews is how a book of orders quietly arrives in the wrong calendar.
 *
 * This module is pure. It reads a parsed CSV plus a snapshot of what the org already
 * has, and returns a plan. Nothing here touches the database, so every branch below is
 * testable without one.
 */

import type { CsvRow, CsvTable } from './csv';
import {
  detectDateOrder,
  parseImportDate,
  parseIndianPhone,
  parsePaise,
  type DateOrder,
} from './fields';

export type ImportKind = 'CUSTOMERS' | 'ORDERS';

/** A column this importer understands, and the header spellings that mean it. */
interface Column {
  key: string;
  required: boolean;
  /** Lowercased header spellings. Tally, Zoho and hand-made sheets all differ. */
  aliases: readonly string[];
  hint: string;
}

const CUSTOMER_COLUMNS: readonly Column[] = [
  { key: 'name', required: true, hint: 'The business name', aliases: ['name', 'customer', 'customer name', 'party', 'party name', 'ledger name', 'account name', 'company', 'company name'] },
  { key: 'phone', required: false, hint: 'Any one contact number', aliases: ['phone', 'mobile', 'contact', 'phone no', 'mobile no', 'contact no', 'phone number', 'mobile number'] },
  { key: 'city', required: false, hint: 'City', aliases: ['city', 'town', 'place', 'location'] },
  { key: 'state', required: false, hint: 'State', aliases: ['state'] },
  { key: 'gstin', required: false, hint: 'GSTIN', aliases: ['gstin', 'gst', 'gst no', 'gst number', 'gstin/uin', 'gstin / uin'] },
  { key: 'channel', required: false, hint: 'Direct, dealer or distributor', aliases: ['channel', 'type', 'customer type', 'category'] },
  { key: 'segment', required: false, hint: 'Industry they print for', aliases: ['segment', 'industry', 'sector'] },
  { key: 'externalRef', required: false, hint: 'Their id in your accounting system', aliases: ['id', 'ref', 'code', 'customer id', 'party id', 'ledger id', 'account code'] },
];

const ORDER_COLUMNS: readonly Column[] = [
  { key: 'customer', required: true, hint: 'Which customer this document is for', aliases: ['customer', 'customer name', 'party', 'party name', 'ledger name', 'account name', 'buyer'] },
  { key: 'date', required: true, hint: 'Document date', aliases: ['date', 'invoice date', 'voucher date', 'order date', 'bill date', 'dated'] },
  { key: 'amount', required: true, hint: 'Document total', aliases: ['amount', 'total', 'value', 'invoice amount', 'gross total', 'grand total', 'net amount', 'invoice value', 'bill amount'] },
  { key: 'docNo', required: false, hint: 'Invoice or voucher number', aliases: ['invoice no', 'invoice number', 'voucher no', 'voucher number', 'bill no', 'doc no', 'document no', 'no', 'number', 'reference', 'ref no'] },
  { key: 'item', required: false, hint: 'What was sold', aliases: ['item', 'product', 'particulars', 'description', 'stock item', 'item name'] },
  { key: 'qty', required: false, hint: 'How many', aliases: ['qty', 'quantity', 'nos', 'units'] },
];

export function columnsFor(kind: ImportKind): readonly Column[] {
  return kind === 'CUSTOMERS' ? CUSTOMER_COLUMNS : ORDER_COLUMNS;
}

/**
 * Match the file's headers to the columns we understand.
 *
 * Matching is case-insensitive and ignores punctuation, because "GSTIN / UIN" and
 * "gstin_uin" are the same column and a client should not have to rename anything to
 * get their own data in.
 */
export function mapColumns(headers: readonly string[], kind: ImportKind) {
  const normalise = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const byNormalised = new Map(headers.map((h) => [normalise(h), h]));

  const mapping: Record<string, string> = {};
  const missing: Column[] = [];

  for (const column of columnsFor(kind)) {
    // The aliases go through the SAME normaliser as the headers. Comparing a raw alias
    // against a normalised header is why "GSTIN / UIN" — which is exactly what a GST
    // report writes — matched nothing on the first attempt: the header had become
    // "gstin uin" and the alias was still "gstin / uin".
    const header = column.aliases.map((a) => byNormalised.get(normalise(a))).find(Boolean);
    if (header) mapping[column.key] = header;
    else if (column.required) missing.push(column);
  }

  return { mapping, missing };
}

export interface RowProblem {
  line: number;
  reason: string;
}

export interface PlannedCustomer {
  line: number;
  name: string;
  phone: string | null;
  city: string | null;
  state: string | null;
  gstin: string | null;
  channel: 'DIRECT' | 'DEALER' | 'DISTRIBUTOR' | 'UNKNOWN';
  segment: Segment | null;
  externalRef: string | null;
  /** True when a party with this external ref or name already exists in the org. */
  existing: boolean;
}

export interface PlannedOrder {
  line: number;
  customer: string;
  docNo: string | null;
  orderedOn: Date;
  totalPaise: number;
  item: string | null;
  qty: number | null;
  /** Resolved against the org's parties, or null when the customer is not known yet. */
  partyKey: string | null;
  existing: boolean;
}

export interface ImportPlan<T> {
  kind: ImportKind;
  rows: T[];
  problems: RowProblem[];
  /** Which order numeric dates were read in, and whether that had to be assumed. */
  dateOrder: DateOrder;
  dateOrderAssumed: boolean;
  counts: { read: number; create: number; alreadyKnown: number; rejected: number };
  /** Things that are not errors but that a person should see before committing. */
  warnings: string[];
}

/** What the org already has, passed in so this module never queries. */
export interface ExistingBook {
  /** Lowercased party names → a stable key (the party id). */
  partyByName: ReadonlyMap<string, string>;
  /** External refs → party id. */
  partyByRef: ReadonlyMap<string, string>;
  /** Document numbers already imported, lowercased. */
  orderDocNos: ReadonlySet<string>;
}

export const EMPTY_BOOK: ExistingBook = {
  partyByName: new Map(),
  partyByRef: new Map(),
  orderDocNos: new Set(),
};

const CHANNELS: Record<string, PlannedCustomer['channel']> = {
  direct: 'DIRECT', customer: 'DIRECT', 'end customer': 'DIRECT', 'end user': 'DIRECT',
  dealer: 'DEALER', reseller: 'DEALER', partner: 'DEALER',
  distributor: 'DISTRIBUTOR', stockist: 'DISTRIBUTOR',
};

/** Mirrors the segment enum in `db/commercial.ts`; the two must not drift. */
export type Segment = 'PHARMA' | 'FMCG' | 'FURNITURE' | 'CORRUGATED' | 'LOGISTICS' | 'SMARTCARD' | 'OTHER';

const SEGMENTS: Record<string, Segment> = {
  pharma: 'PHARMA', pharmaceutical: 'PHARMA', 'pharmaceuticals': 'PHARMA',
  fmcg: 'FMCG', food: 'FMCG', beverage: 'FMCG',
  furniture: 'FURNITURE', wood: 'FURNITURE',
  corrugated: 'CORRUGATED', carton: 'CORRUGATED', packaging: 'CORRUGATED', box: 'CORRUGATED',
  logistics: 'LOGISTICS', warehouse: 'LOGISTICS', transport: 'LOGISTICS',
  smartcard: 'SMARTCARD', 'smart card': 'SMARTCARD', card: 'SMARTCARD',
};

/** GSTIN shape only. Whether the registration exists is a question only the portal answers. */
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function planCustomers(table: CsvTable, book: ExistingBook = EMPTY_BOOK): ImportPlan<PlannedCustomer> {
  const { mapping, missing } = mapColumns(table.headers, 'CUSTOMERS');
  if (missing.length > 0) {
    throw new ImportPlanError(
      `This file has no column for ${missing.map((m) => m.hint.toLowerCase()).join(' or ')}. ` +
        `Expected a header like: ${missing[0].aliases.slice(0, 5).join(', ')}.`,
    );
  }

  const rows: PlannedCustomer[] = [];
  const problems: RowProblem[] = [];
  const warnings: string[] = [];
  // Duplicates inside one file are as common as duplicates against the database, and
  // silently importing the same customer twice splits their order history in half.
  const seenInFile = new Map<string, number>();

  for (const row of table.rows) {
    if (row.problem) {
      problems.push({ line: row.line, reason: row.problem });
      continue;
    }
    const cell = reader(row, mapping);

    const name = cell('name');
    if (!name) {
      problems.push({ line: row.line, reason: 'No customer name.' });
      continue;
    }

    const nameKey = name.toLowerCase();
    const firstSeen = seenInFile.get(nameKey);
    if (firstSeen !== undefined) {
      problems.push({ line: row.line, reason: `"${name}" also appears on line ${firstSeen}.` });
      continue;
    }
    seenInFile.set(nameKey, row.line);

    let phone: string | null = null;
    const rawPhone = cell('phone');
    if (rawPhone) {
      const parsed = parseIndianPhone(rawPhone);
      // A bad phone number does not lose the customer. The business is still real; only
      // the number is not, and importing the row without it beats rejecting both.
      if (parsed.ok) phone = parsed.value;
      else warnings.push(`Line ${row.line}: phone ${parsed.reason}. The customer was imported without it.`);
    }

    const gstin = cell('gstin')?.toUpperCase() ?? null;
    if (gstin && !GSTIN_SHAPE.test(gstin)) {
      warnings.push(`Line ${row.line}: "${gstin}" is not a valid GSTIN shape. Imported without it.`);
    }

    const externalRef = cell('externalRef');
    rows.push({
      line: row.line,
      name,
      phone,
      city: cell('city'),
      state: cell('state'),
      gstin: gstin && GSTIN_SHAPE.test(gstin) ? gstin : null,
      channel: CHANNELS[(cell('channel') ?? '').toLowerCase()] ?? 'DIRECT',
      segment: SEGMENTS[(cell('segment') ?? '').toLowerCase()] ?? null,
      externalRef,
      existing: Boolean(
        (externalRef && book.partyByRef.has(externalRef)) || book.partyByName.has(nameKey),
      ),
    });
  }

  return {
    kind: 'CUSTOMERS',
    rows,
    problems,
    dateOrder: 'DMY',
    dateOrderAssumed: false,
    warnings,
    counts: countsOf(table, rows, problems),
  };
}

export function planOrders(table: CsvTable, book: ExistingBook = EMPTY_BOOK): ImportPlan<PlannedOrder> {
  const { mapping, missing } = mapColumns(table.headers, 'ORDERS');
  if (missing.length > 0) {
    throw new ImportPlanError(
      `This file has no column for ${missing.map((m) => m.hint.toLowerCase()).join(', ')}. ` +
        `Expected headers like: ${missing.map((m) => m.aliases[0]).join(', ')}.`,
    );
  }

  // Decided once for the whole file. Per-row detection would read consecutive invoices
  // in different calendars, which is worse than reading them all wrongly: at least a
  // uniformly wrong file can be re-imported.
  const dateSamples = table.rows.map((r) => r.cells[mapping.date] ?? '');
  const detected = detectDateOrder(dateSamples);
  const warnings: string[] = [];

  if (detected.conflict) {
    throw new ImportPlanError(
      'The dates in this file are not consistent: some can only be day-month and others ' +
        'can only be month-day. Nothing was imported. Export the file again with ' +
        'four-digit years in one format, or use dates like 01-Apr-2026.',
    );
  }

  let dateOrder: DateOrder = detected.order;
  let dateOrderAssumed = false;
  if (dateOrder === 'UNKNOWN') {
    // Every date in the file is 12-or-below on both halves. Indian convention is the
    // right assumption here, but it IS an assumption and the client is told so.
    dateOrder = 'DMY';
    dateOrderAssumed = true;
    warnings.push(
      'Every date in this file could be read either way. They were read as day-month, ' +
        'the Indian convention. Check a few dates after importing.',
    );
  } else if (dateOrder === 'MDY') {
    warnings.push('Dates in this file are month-day, not the Indian day-month. They were read that way.');
  }

  const rows: PlannedOrder[] = [];
  const problems: RowProblem[] = [];
  const seenDocs = new Map<string, number>();

  for (const row of table.rows) {
    if (row.problem) {
      problems.push({ line: row.line, reason: row.problem });
      continue;
    }
    const cell = reader(row, mapping);

    const customer = cell('customer');
    if (!customer) {
      problems.push({ line: row.line, reason: 'No customer name.' });
      continue;
    }

    const rawDate = cell('date');
    if (!rawDate) {
      problems.push({ line: row.line, reason: 'No date.' });
      continue;
    }
    const date = parseImportDate(rawDate, dateOrder);
    if (!date.ok) {
      problems.push({ line: row.line, reason: `Date ${date.reason}.` });
      continue;
    }

    const rawAmount = cell('amount');
    if (!rawAmount) {
      problems.push({ line: row.line, reason: 'No amount.' });
      continue;
    }
    const amount = parsePaise(rawAmount);
    if (!amount.ok) {
      problems.push({ line: row.line, reason: `Amount ${amount.reason}.` });
      continue;
    }

    const docNo = cell('docNo');
    if (docNo) {
      const key = docNo.toLowerCase();
      const firstSeen = seenDocs.get(key);
      if (firstSeen !== undefined) {
        problems.push({ line: row.line, reason: `Document ${docNo} also appears on line ${firstSeen}.` });
        continue;
      }
      seenDocs.set(key, row.line);
    }

    const qtyRaw = cell('qty');
    const qty = qtyRaw ? Number(qtyRaw.replace(/,/g, '')) : null;

    rows.push({
      line: row.line,
      customer,
      docNo,
      orderedOn: date.value,
      totalPaise: amount.value,
      item: cell('item'),
      qty: qty !== null && Number.isFinite(qty) && qty > 0 ? qty : null,
      partyKey: book.partyByName.get(customer.toLowerCase()) ?? null,
      existing: Boolean(docNo && book.orderDocNos.has(docNo.toLowerCase())),
    });
  }

  const unknownCustomers = new Set(
    rows.filter((r) => r.partyKey === null).map((r) => r.customer),
  );
  if (unknownCustomers.size > 0) {
    warnings.push(
      `${unknownCustomers.size} customer name${unknownCustomers.size === 1 ? '' : 's'} in this ` +
        'file are not in your customer list yet. They will be created, with the name exactly as written here.',
    );
  }

  return {
    kind: 'ORDERS',
    rows,
    problems,
    dateOrder,
    dateOrderAssumed,
    warnings,
    counts: countsOf(table, rows, problems),
  };
}

export class ImportPlanError extends Error {}

function reader(row: CsvRow, mapping: Record<string, string>) {
  return (key: string): string | null => {
    const header = mapping[key];
    if (!header) return null;
    const value = (row.cells[header] ?? '').trim();
    return value === '' ? null : value;
  };
}

function countsOf(table: CsvTable, rows: readonly { existing: boolean }[], problems: readonly RowProblem[]) {
  const alreadyKnown = rows.filter((r) => r.existing).length;
  return {
    read: table.rows.length,
    create: rows.length - alreadyKnown,
    alreadyKnown,
    rejected: problems.length,
  };
}
