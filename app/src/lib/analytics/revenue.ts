/**
 * Money: where it came from, where it is going, and where it is leaking.
 *
 * Every figure here is a sum or a ratio over stored order rows. Nothing is forecast,
 * nothing is modelled, and a manager can reconstruct any number on the analytics screen
 * from their own invoices (invariant I1). That constraint is what makes the screen worth
 * looking at: an owner who catches one invented number never trusts the rest.
 *
 * What this module deliberately does NOT compute:
 *
 *   Margin. There is no cost price anywhere in the schema, so gross margin cannot be
 *   derived — only guessed. A margin figure that is secretly "revenue minus an assumed
 *   30%" is worse than no margin figure, because it looks like it came from the books.
 *   The screen says so in those words and names what would be needed.
 *
 * Periods are calendar months in IST. A financial year view is a later, separate
 * decision — India's runs April to March and getting that wrong by three months would be
 * a far more embarrassing bug than not having the view at all.
 */

import { indiaDateKey } from '@/lib/time/india-day';

export interface RevenueOrder {
  partyId: string;
  partyName: string;
  channel: 'DIRECT' | 'DEALER' | 'DISTRIBUTOR' | 'UNKNOWN';
  segment: string | null;
  orderedOn: Date;
  totalPaise: number;
  /** CREDIT_NOTE totals are negative and net off, which is the correct treatment. */
  docType: string;
}

export interface MonthPoint {
  /** `2026-04`, in IST. */
  month: string;
  label: string;
  revenuePaise: number;
  orderCount: number;
  customerCount: number;
}

export interface Slice {
  key: string;
  label: string;
  revenuePaise: number;
  orderCount: number;
  customerCount: number;
  /** Share of the period's revenue, 0–1. */
  share: number;
}

export interface RevenueReport {
  /** Oldest month first, so a chart reads left to right. */
  months: MonthPoint[];
  totalPaise: number;
  orderCount: number;
  customerCount: number;
  byChannel: Slice[];
  bySegment: Slice[];
  topCustomers: Slice[];
  /**
   * Share of revenue held by the largest five customers. A concentration figure is the
   * single most useful number an SME owner never has: at 0.6 the business is not a
   * business, it is five relationships.
   */
  topFiveShare: number;
  /** Months compared like-for-like: this month against the same month last year. */
  yearOnYear: { month: string; thisYearPaise: number; lastYearPaise: number } | null;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-04` from a timestamp, in IST — never in the Worker's UTC (L-013). */
export function monthKey(date: Date): string {
  return indiaDateKey(date).slice(0, 7);
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-');
  return `${MONTH_NAMES[Number(month) - 1]} ${year.slice(2)}`;
}

/**
 * Summarise a period.
 *
 * `orders` must already be filtered to the window the caller wants; this function does
 * not decide the window, because "last twelve months" and "this financial year" are
 * different questions and silently choosing one would answer the wrong one.
 */
export function summariseRevenue(orders: readonly RevenueOrder[]): RevenueReport {
  const byMonth = new Map<string, { paise: number; orders: number; customers: Set<string> }>();
  const byChannel = new Map<string, Bucket>();
  const bySegment = new Map<string, Bucket>();
  const byCustomer = new Map<string, Bucket>();
  const customers = new Set<string>();

  let totalPaise = 0;

  for (const order of orders) {
    totalPaise += order.totalPaise;
    customers.add(order.partyId);

    const key = monthKey(order.orderedOn);
    const month = byMonth.get(key) ?? { paise: 0, orders: 0, customers: new Set<string>() };
    month.paise += order.totalPaise;
    month.orders += 1;
    month.customers.add(order.partyId);
    byMonth.set(key, month);

    add(byChannel, order.channel, CHANNEL_LABEL[order.channel] ?? order.channel, order);
    add(bySegment, order.segment ?? 'UNKNOWN', SEGMENT_LABEL[order.segment ?? ''] ?? 'Not recorded', order);
    add(byCustomer, order.partyId, order.partyName, order);
  }

  const months = fillMonthGaps(
    [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({
        month: key,
        label: monthLabel(key),
        revenuePaise: value.paise,
        orderCount: value.orders,
        customerCount: value.customers.size,
      })),
  );

  const topCustomers = slices(byCustomer, totalPaise).slice(0, 10);
  const topFive = topCustomers.slice(0, 5).reduce((sum, s) => sum + s.revenuePaise, 0);

  return {
    months,
    totalPaise,
    orderCount: orders.length,
    customerCount: customers.size,
    byChannel: slices(byChannel, totalPaise),
    bySegment: slices(bySegment, totalPaise),
    topCustomers,
    // Guarded rather than allowed to become NaN: an empty book must render as a zero,
    // not as "NaN%" on a screen an owner is judging the product by.
    topFiveShare: totalPaise > 0 ? topFive / totalPaise : 0,
    yearOnYear: compareYear(months),
  };
}

/**
 * Insert the months that have no orders at all.
 *
 * A bar chart that simply omits an empty month draws June next to August and reads as an
 * unbroken run of trading. The gap IS the finding — a month with no orders is the thing
 * an owner most needs to see — so it is rendered as a zero-height bar rather than left
 * out. Only interior gaps are filled: extending the series past the data would invent a
 * quiet period rather than show one.
 */
function fillMonthGaps(months: readonly MonthPoint[]): MonthPoint[] {
  if (months.length < 2) return [...months];

  const filled: MonthPoint[] = [];
  const [startYear, startMonth] = months[0].month.split('-').map(Number);
  const [endYear, endMonth] = months[months.length - 1].month.split('-').map(Number);
  const byKey = new Map(months.map((m) => [m.month, m]));

  for (let y = startYear, m = startMonth; y < endYear || (y === endYear && m <= endMonth); ) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    filled.push(
      byKey.get(key) ?? {
        month: key,
        label: monthLabel(key),
        revenuePaise: 0,
        orderCount: 0,
        customerCount: 0,
      },
    );
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }

  return filled;
}

interface Bucket {
  label: string;
  paise: number;
  orders: number;
  customers: Set<string>;
}

function add(map: Map<string, Bucket>, key: string, label: string, order: RevenueOrder) {
  const bucket = map.get(key) ?? { label, paise: 0, orders: 0, customers: new Set<string>() };
  bucket.paise += order.totalPaise;
  bucket.orders += 1;
  bucket.customers.add(order.partyId);
  map.set(key, bucket);
}

function slices(map: Map<string, Bucket>, totalPaise: number): Slice[] {
  return [...map.entries()]
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      revenuePaise: bucket.paise,
      orderCount: bucket.orders,
      customerCount: bucket.customers.size,
      share: totalPaise > 0 ? bucket.paise / totalPaise : 0,
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise);
}

/**
 * The latest complete-looking month against the same month a year earlier.
 *
 * Like-for-like because seasonality in this trade is real: a packaging supplier's March
 * is not comparable to their February, and "down 20% on last month" would send an owner
 * chasing a problem that is just the calendar.
 *
 * Returns null when there is no matching month a year back — saying nothing is correct;
 * comparing against zero and reporting "up 100%" is not.
 */
function compareYear(months: readonly MonthPoint[]): RevenueReport['yearOnYear'] {
  if (months.length === 0) return null;
  const latest = months[months.length - 1];
  const [year, month] = latest.month.split('-');
  const lastYearKey = `${Number(year) - 1}-${month}`;
  const lastYear = months.find((m) => m.month === lastYearKey);
  if (!lastYear) return null;
  return { month: latest.month, thisYearPaise: latest.revenuePaise, lastYearPaise: lastYear.revenuePaise };
}

const CHANNEL_LABEL: Record<string, string> = {
  DIRECT: 'Direct customers',
  DEALER: 'Dealers',
  DISTRIBUTOR: 'Distributors',
  UNKNOWN: 'Not recorded',
};

const SEGMENT_LABEL: Record<string, string> = {
  PHARMA: 'Pharma',
  FMCG: 'FMCG',
  FURNITURE: 'Furniture',
  CORRUGATED: 'Corrugated',
  LOGISTICS: 'Logistics',
  SMARTCARD: 'Smart cards',
  OTHER: 'Other',
};

export interface Leak {
  kind: 'LAPSED' | 'SHRINKING' | 'CONCENTRATION' | 'DEALER_DEPENDENCE';
  headline: string;
  /** What the number means and where it came from. Always states the arithmetic. */
  detail: string;
  /** Rupees at stake, in paise, or null where the leak is structural rather than a sum. */
  paise: number | null;
  severity: 'HIGH' | 'MEDIUM';
}

export interface LeakInput {
  report: RevenueReport;
  /** Lifetime value of customers who have gone quiet, from the reorder analytics. */
  lapsedPaise: number;
  lapsedCount: number;
  /**
   * Names of the customers counted as lapsed. Needed because a lapsed customer trivially
   * bought less recently than before, and reporting them again as "shrinking" would
   * print a sentence that is flatly untrue of them — "still ordering, so they have not
   * left" — directly beneath the finding that says they have.
   */
  lapsedNames?: readonly string[];
  /** Customers whose last 90 days are materially below their previous 90. */
  shrinking: { name: string; beforePaise: number; afterPaise: number }[];
}

/**
 * Where the money is leaking.
 *
 * Each leak states its own arithmetic, because a finding an owner cannot check is a
 * finding they will not act on. "6 customers worth ₹4.2L have gone quiet" is actionable;
 * "churn risk: elevated" is a horoscope.
 *
 * Thresholds are deliberate and stated: 40% for concentration because at that level one
 * lost customer is a bad quarter, and 25% for a shrinking customer because anything less
 * is inside the noise of ordinary order timing.
 */
export function findLeaks(input: LeakInput): Leak[] {
  const leaks: Leak[] = [];
  const { report } = input;

  if (input.lapsedCount > 0) {
    leaks.push({
      kind: 'LAPSED',
      severity: 'HIGH',
      headline: `${input.lapsedCount} customer${input.lapsedCount === 1 ? '' : 's'} have gone quiet`,
      detail:
        `They are past 2.5 times their own usual gap between orders. Together they have ` +
        `bought this much from you historically, which is what is at stake if they have moved.`,
      paise: input.lapsedPaise,
    });
  }

  const lapsed = new Set((input.lapsedNames ?? []).map((n) => n.toLowerCase()));
  for (const customer of input.shrinking) {
    if (lapsed.has(customer.name.toLowerCase())) continue;
    const drop = customer.beforePaise - customer.afterPaise;
    leaks.push({
      kind: 'SHRINKING',
      severity: 'MEDIUM',
      headline: `${customer.name} is buying less`,
      detail:
        `Their last 90 days are down on the 90 before it. Still ordering, so they have ` +
        `not left — this is the shape of a customer splitting their orders with someone else.`,
      paise: drop,
    });
  }

  if (report.topFiveShare >= 0.4 && report.customerCount >= 5) {
    leaks.push({
      kind: 'CONCENTRATION',
      severity: report.topFiveShare >= 0.6 ? 'HIGH' : 'MEDIUM',
      headline: `${Math.round(report.topFiveShare * 100)}% of revenue comes from five customers`,
      detail:
        `Of ${report.customerCount} customers, five produce most of the money. Losing one ` +
        `is not a bad month, it is a bad year.`,
      paise: null,
    });
  }

  const dealers = report.byChannel.find((c) => c.key === 'DEALER');
  if (dealers && dealers.share >= 0.5) {
    leaks.push({
      kind: 'DEALER_DEPENDENCE',
      severity: 'MEDIUM',
      headline: `${Math.round(dealers.share * 100)}% of revenue comes through dealers`,
      detail:
        `Dealer orders measure their stocking policy, not end demand. You cannot see who ` +
        `is actually running the machines, and you cannot reach them when a dealer switches supplier.`,
      paise: dealers.revenuePaise,
    });
  }

  return leaks.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'HIGH' ? -1 : 1));
}

/**
 * Customers whose recent buying is materially below their own previous period.
 *
 * Compared against themselves, never against an average of other customers: a corrugated
 * box maker and a pharma packer have nothing in common except a printer, and ranking
 * them against each other produces confident nonsense.
 */
export function findShrinking(
  orders: readonly RevenueOrder[],
  now: number,
  windowDays = 90,
  threshold = 0.25,
): LeakInput['shrinking'] {
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const recentFrom = now - windowMs;
  const priorFrom = now - 2 * windowMs;

  const byParty = new Map<string, { name: string; before: number; after: number }>();
  for (const order of orders) {
    const at = order.orderedOn.getTime();
    if (at < priorFrom) continue;
    const entry = byParty.get(order.partyId) ?? { name: order.partyName, before: 0, after: 0 };
    if (at >= recentFrom) entry.after += order.totalPaise;
    else entry.before += order.totalPaise;
    byParty.set(order.partyId, entry);
  }

  return [...byParty.values()]
    // A customer who bought nothing in the prior window has no baseline to shrink from;
    // they are new, and calling a new customer "shrinking" would be exactly backwards.
    .filter((e) => e.before > 0 && e.after < e.before * (1 - threshold))
    .map((e) => ({ name: e.name, beforePaise: e.before, afterPaise: e.after }))
    .sort((a, b) => b.beforePaise - b.afterPaise - (a.beforePaise - a.afterPaise));
}
