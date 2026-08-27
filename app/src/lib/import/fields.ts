/**
 * Reading the values inside an imported cell: money, dates, phone numbers, quantities.
 *
 * Every function here returns a typed result rather than throwing, because an import is
 * judged row by row: one unreadable date in a file of four thousand invoices should
 * report "row 812: 31/02/2026 is not a real date" and import the rest, not fail the
 * upload.
 *
 * The governing rule is that nothing is guessed into existence. A cell that cannot be
 * read with confidence produces a refusal naming the cell and what was expected. This is
 * money and order history — a silently coerced value here becomes a wrong reorder date
 * or a wrong lifetime value, and neither announces itself.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string };

const ok = <T,>(value: T): Parsed<T> => ({ ok: true, value });
const no = (reason: string): Parsed<never> => ({ ok: false, reason });

// ── Money ────────────────────────────────────────────────────────────────────────

/**
 * Rupees as written by a human or by Tally, into paise as an integer.
 *
 * Integer arithmetic on the digit string rather than `Math.round(value * 100)`: the
 * float route turns 118000.07 into 11800006.999999998 and then, depending on where it is
 * rounded, into a reconciliation meeting with the client's accountant. The whole schema
 * stores paise for the same reason.
 *
 * Accepts: `1,18,000`, `₹1,18,000.00`, `Rs. 1180`, `1180.5`, `-1180`, `(1180)` for a
 * credit note, and a bare `0`. Rejects anything with two decimal points, more than two
 * decimal places, or a stray letter — a cell reading `1180 approx` is not a number.
 */
export function parsePaise(input: string): Parsed<number> {
  let text = input.trim();
  if (text === '') return no('is empty');

  // Accounting parentheses mean negative. Tally writes credit notes this way.
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }

  text = text.replace(/^(₹|Rs\.?|INR)\s*/i, '').trim();
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1).trim();
  }

  // Commas are grouping separators in every Indian export; their placement varies
  // (1,18,000 and 118,000 both occur) so position is not validated, only that nothing
  // else is hiding among the digits.
  const cleaned = text.replace(/,/g, '').replace(/\s/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return no(`"${input.trim()}" is not an amount`);
  }

  const [rupees, fraction = ''] = cleaned.split('.');
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return no(`"${input.trim()}" is too large to be an amount`);

  return ok(negative ? -paise : paise);
}

// ── Dates ────────────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * How to read a numeric date like `03/04/2026`.
 *
 * `DMY` is the Indian convention and the only one this importer will apply. `MDY` is
 * never chosen — it is detected purely so a file written by American software can be
 * refused with an explanation instead of silently importing April invoices as March.
 */
export type DateOrder = 'DMY' | 'MDY' | 'UNKNOWN';

/**
 * Decide, from every numeric date in the file at once, which order it uses.
 *
 * A single date cannot answer this: `03/04/2026` is genuinely both. A column of them
 * usually can — the first value above 12 settles it. Deciding once for the file and
 * applying it to every row is the point; deciding per row would read consecutive
 * invoices in different calendars.
 *
 * Returns `UNKNOWN` when every value is 12 or below, which is rare in a real file but
 * possible in a small one. The caller must then say so rather than assume.
 */
export function detectDateOrder(samples: readonly string[]): { order: DateOrder; conflict: boolean } {
  let dmy = false;
  let mdy = false;

  for (const sample of samples) {
    const m = sample.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (!m) continue;
    const first = Number(m[1]);
    const second = Number(m[2]);
    if (first > 12 && second <= 12) dmy = true;
    if (second > 12 && first <= 12) mdy = true;
  }

  // Both kinds of evidence in one file means the file is not internally consistent.
  // There is no order that reads it correctly, so no order is offered.
  if (dmy && mdy) return { order: 'UNKNOWN', conflict: true };
  if (mdy) return { order: 'MDY', conflict: false };
  if (dmy) return { order: 'DMY', conflict: false };
  return { order: 'UNKNOWN', conflict: false };
}

/**
 * A date cell into a UTC timestamp at midnight IST.
 *
 * Midnight IST, not midnight UTC: an invoice dated 1 April is an Indian business day,
 * and storing it as 00:00Z would put it on 31 March for every reader in India. That is
 * the same class of bug as L-013.
 *
 * Accepts `2026-04-01` (ISO), `1-Apr-2026` and `1-Apr-26` (what Tally writes, and
 * unambiguous, which is why it is preferred), and `1/4/2026` when `order` says how to
 * read it. Rejects impossible dates — `31/02/2026` is refused, never rolled forward
 * into 3 March the way `new Date()` would.
 */
export function parseImportDate(input: string, order: DateOrder = 'DMY'): Parsed<Date> {
  const text = input.trim();
  if (text === '') return no('is empty');

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return build(Number(iso[1]), Number(iso[2]), Number(iso[3]), text);

  const named = text.match(/^(\d{1,2})[\s/-]([A-Za-z]{3,})[\s/-](\d{2,4})$/);
  if (named) {
    const month = MONTHS[named[2].slice(0, 3).toLowerCase()];
    if (!month) return no(`"${text}" does not name a month`);
    return build(expandYear(Number(named[3])), month, Number(named[1]), text);
  }

  const numeric = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (numeric) {
    if (order === 'UNKNOWN') {
      return no(`"${text}" could be day-month or month-day, and the file does not settle it`);
    }
    const day = order === 'DMY' ? Number(numeric[1]) : Number(numeric[2]);
    const month = order === 'DMY' ? Number(numeric[2]) : Number(numeric[1]);
    return build(expandYear(Number(numeric[3])), month, day, text);
  }

  return no(`"${text}" is not a date`);
}

/** Two-digit years: 26 → 2026, 98 → 1998. Nobody is importing 2098 invoices. */
function expandYear(year: number): number {
  if (year >= 100) return year;
  return year <= 70 ? 2000 + year : 1900 + year;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function build(year: number, month: number, day: number, original: string): Parsed<Date> {
  if (month < 1 || month > 12) return no(`"${original}" has no month ${month}`);
  if (day < 1 || day > 31) return no(`"${original}" has no day ${day}`);
  if (year < 1970 || year > 2100) return no(`"${original}" is outside any plausible year`);

  const utcMidnight = Date.UTC(year, month - 1, day);
  const date = new Date(utcMidnight);
  // Round-trip check: Date.UTC rolls 31 February forward to 3 March without complaint,
  // and an invoice silently moved three days is a wrong reorder interval.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return no(`"${original}" is not a real date`);
  }

  return ok(new Date(utcMidnight - IST_OFFSET_MS));
}

// ── Phone ────────────────────────────────────────────────────────────────────────

/**
 * An Indian phone number into E.164, which is the key an inbound call or WhatsApp
 * thread will later use to find this customer.
 *
 * Normalising on the way in matters more than it looks: a call arrives as
 * `+919892533418` and the imported contact reads `98925 33418`. Without one canonical
 * form the match silently fails and the call is filed against nobody.
 *
 * Accepts 10-digit mobiles, `0`-prefixed trunk dialling, `91`/`+91` country codes, and
 * landlines with an STD code. Rejects anything under 10 digits, and anything whose
 * mobile part does not start 6–9 — `1234567890` is a placeholder somebody typed, not a
 * number, and importing it would put a fake contact on a real customer.
 */
export function parseIndianPhone(input: string): Parsed<string> {
  const text = input.trim();
  if (text === '') return no('is empty');

  let digits = text.replace(/[\s().-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return no(`"${text}" is not a phone number`);

  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);

  if (digits.length !== 10) {
    return no(`"${text}" is ${digits.length} digits; an Indian number is 10`);
  }
  // Mobiles start 6–9. Landlines carrying their STD code are also ten digits and start
  // 1–5 (011…, 022…, 020…), so both are accepted and only a leading zero is not.
  if (!/^[1-9]/.test(digits)) return no(`"${text}" does not look like a real number`);
  if (isPlaceholderDigits(digits)) {
    return no(`"${text}" looks like a placeholder rather than a real number`);
  }

  return ok(`+91${digits}`);
}

/**
 * Obvious filler typed into a "phone" column: `1234567890`, `9999999999`, `0000000000`.
 *
 * Worth its own check because the leading-digit rule cannot catch it — `1234567890`
 * begins with a digit a Delhi landline legitimately begins with. A placeholder imported
 * as real is worse than a rejected row: it attaches a contact to a customer record, and
 * later an incoming call or a WhatsApp message can match it and be filed against
 * entirely the wrong business.
 */
function isPlaceholderDigits(digits: string): boolean {
  if (/^(\d)\1{9}$/.test(digits)) return true;
  // Steps are compared modulo 10 because the commonest filler of all, 1234567890, wraps
  // from 9 back to 0 at the last digit. A plain subtraction reads that final step as -9
  // and declares the sequence broken, which is how the first version of this check let
  // the single most likely placeholder straight through.
  let ascending = true;
  let descending = true;
  for (let i = 1; i < digits.length; i += 1) {
    const delta = Number(digits[i]) - Number(digits[i - 1]);
    if (((delta % 10) + 10) % 10 !== 1) ascending = false;
    if (((-delta % 10) + 10) % 10 !== 1) descending = false;
  }
  return ascending || descending;
}

// ── Quantity ─────────────────────────────────────────────────────────────────────

/**
 * A quantity, which may be fractional (litres of ink) but is never a boolean.
 *
 * The explicit boolean rejection is not paranoia: `true` coerces to 1 through JSON and
 * loose comparison, and that mistake has been paid for twice in the sibling project.
 */
export function parseQuantity(input: unknown): Parsed<number> {
  if (typeof input === 'boolean') return no('is a yes/no value, not a quantity');
  const text = typeof input === 'string' ? input.trim() : String(input ?? '').trim();
  if (text === '') return no('is empty');

  const cleaned = text.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return no(`"${text}" is not a quantity`);

  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return no(`"${text}" must be more than zero`);
  return ok(value);
}
