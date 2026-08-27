/**
 * Reads behind the analytics screen.
 *
 * One query for orders joined to their party, then everything else is arithmetic in
 * `revenue.ts`. Deliberately not a set of SQL aggregates: the median, the concentration
 * share and the shrinking-customer comparison all need the individual rows, and half the
 * figures computed in SQL with the other half in TypeScript is how two numbers on one
 * screen come to disagree.
 *
 * The window is twelve months. Long enough for a year-on-year comparison to exist, short
 * enough that a client with five years of Tally history is not pulling all of it into a
 * Worker to render one page.
 */

import { and, eq, gte } from 'drizzle-orm';

import { db } from '@/lib/db';
import { orders, parties } from '@/lib/db/commercial';
import {
  findLeaks,
  findShrinking,
  summariseRevenue,
  type Leak,
  type RevenueOrder,
  type RevenueReport,
} from './revenue';
import { listCustomers, summariseCustomers } from '@/lib/parties/queries';

export const WINDOW_DAYS = 365;

export interface AnalyticsPage {
  report: RevenueReport;
  leaks: Leak[];
  windowDays: number;
  /** True when there is nothing to analyse, so the screen can say that instead of zeroes. */
  empty: boolean;
}

export async function getAnalytics(orgId: string, now: number): Promise<AnalyticsPage> {
  const from = new Date(now - WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const [rows, customers] = await Promise.all([
    db
      .select({
        partyId: orders.partyId,
        partyName: parties.name,
        channel: parties.channel,
        segment: parties.segment,
        orderedOn: orders.orderedOn,
        totalPaise: orders.totalPaise,
        docType: orders.docType,
      })
      .from(orders)
      .innerJoin(parties, eq(orders.partyId, parties.id))
      .where(and(eq(orders.orgId, orgId), gte(orders.orderedOn, from))),
    // Reused rather than recomputed: the lapsed figure on this screen must be the same
    // number as the one on /customers, and the only way to guarantee that is one
    // implementation.
    listCustomers(orgId, now),
  ]);

  const revenueOrders: RevenueOrder[] = rows.map((r) => ({
    partyId: r.partyId,
    partyName: r.partyName,
    channel: r.channel,
    segment: r.segment ?? null,
    orderedOn: r.orderedOn,
    totalPaise: r.totalPaise ?? 0,
    docType: r.docType,
  }));

  const report = summariseRevenue(revenueOrders);
  const book = summariseCustomers(customers);

  return {
    report,
    leaks: findLeaks({
      report,
      lapsedPaise: book.atRiskPaise,
      lapsedCount: book.lapsed,
      lapsedNames: customers.filter((c) => c.reorder.status === 'LAPSED').map((c) => c.name),
      shrinking: findShrinking(revenueOrders, now).slice(0, 5),
    }),
    windowDays: WINDOW_DAYS,
    empty: revenueOrders.length === 0,
  };
}
