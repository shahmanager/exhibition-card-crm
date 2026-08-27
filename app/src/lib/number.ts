/**
 * How CardDesk writes a number.
 *
 * Owns Indian grouping, lakh/crore units, and the typographic split between a value and
 * its unit. Pure arithmetic and string formatting — no model, no rounding that hides a
 * material difference.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why this exists
 *
 * Western thousand-grouping is the foreign-software tell. An owner who thinks and
 * speaks in lakhs reads `₹1,245,678.00` as someone else's software; `₹12.46L` is the
 * number he would say out loud. Every generic CRM gets this wrong, and it costs one
 * helper function to get right.
 *
 * The value/unit split matters as much as the grouping. Rendering `92 score` at one
 * size in one colour makes the pair read as a phrase; rendering the unit at 0.7em in
 * muted ink makes it read as a quantity. Same for currency symbols and decimals — the
 * fraction is set smaller and quieter so `4.6` reads as a bold 4 with a quiet .6.
 *
 * A literal zero renders as an en dash. A column of `0`s is visual noise competing with
 * the values that matter, and "nothing here" is what the reader actually needs to know.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** The parts of a formatted figure, so the UI can size and colour them separately. */
export interface Figure {
  /** The digits, already grouped. Empty string when the value is absent. */
  value: string;
  /** Fractional part WITHOUT the separator, e.g. "46". Empty when whole. */
  fraction: string;
  /** Leading glyph, e.g. "₹". Empty when none. */
  prefix: string;
  /** Trailing unit, e.g. "L", "Cr", "score". Empty when none. */
  suffix: string;
  /** True when the figure is absent or zero and should render as an en dash. */
  blank: boolean;
}

const EN_DASH = '–';

const indianGroup = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** 1245678 → "12,45,678". Indian grouping: last three, then pairs. */
export function groupIndian(value: number): string {
  return indianGroup.format(Math.round(value));
}

function split(text: string): { value: string; fraction: string } {
  const [value, fraction = ''] = text.split('.');
  return { value, fraction };
}

/**
 * A plain count: grouped, no unit. Zero and null are blank.
 *
 * `blank` rather than "0" because this is used in table columns, where a run of zeroes
 * competes with the numbers a manager is actually scanning for.
 */
export function count(value: number | null | undefined): Figure {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { value: EN_DASH, fraction: '', prefix: '', suffix: '', blank: true };
  }
  if (value === 0) return { value: EN_DASH, fraction: '', prefix: '', suffix: '', blank: true };
  return { value: groupIndian(value), fraction: '', prefix: '', suffix: '', blank: false };
}

/** A count that is meaningful at zero — "0 orders" is a real answer on a quiet day. */
export function countWithZero(value: number | null | undefined): Figure {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { value: EN_DASH, fraction: '', prefix: '', suffix: '', blank: true };
  }
  return { value: groupIndian(value), fraction: '', prefix: '', suffix: '', blank: false };
}

const LAKH = 100_000;
const CRORE = 10_000_000;

/**
 * Rupees, the way the owner says them.
 *
 *   840        → ₹840
 *   84_000     → ₹84,000
 *   1_245_678  → ₹12.46L
 *   24_500_000 → ₹2.45Cr
 *
 * The threshold is one lakh, not one hundred thousand: below that, exact grouped digits
 * are both shorter and more useful (a quotation is quoted to the rupee). Above it, two
 * decimal places of a lakh is the precision people actually speak with.
 */
export function rupees(value: number | null | undefined): Figure {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { value: EN_DASH, fraction: '', prefix: '', suffix: '', blank: true };
  }

  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (abs >= CRORE) {
    const { value: whole, fraction } = split((abs / CRORE).toFixed(2));
    return { value: sign + whole, fraction, prefix: '₹', suffix: 'Cr', blank: false };
  }
  if (abs >= LAKH) {
    const { value: whole, fraction } = split((abs / LAKH).toFixed(2));
    return { value: sign + whole, fraction, prefix: '₹', suffix: 'L', blank: false };
  }
  return { value: sign + groupIndian(abs), fraction: '', prefix: '₹', suffix: '', blank: false };
}

/** A 0–100 lead score. Absent is blank; zero is a real score and is shown. */
export function score(value: number | null | undefined): Figure {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { value: EN_DASH, fraction: '', prefix: '', suffix: '', blank: true };
  }
  return { value: String(Math.round(value)), fraction: '', prefix: '', suffix: 'score', blank: false };
}

/** Flat text for accessible names, aria-labels and tests. Never used for display. */
export function figureText(figure: Figure): string {
  if (figure.blank) return EN_DASH;
  const fraction = figure.fraction ? `.${figure.fraction}` : '';
  const suffix = figure.suffix ? (figure.suffix.length <= 2 ? figure.suffix : ` ${figure.suffix}`) : '';
  return `${figure.prefix}${figure.value}${fraction}${suffix}`;
}
