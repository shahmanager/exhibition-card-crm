/**
 * Customer queries — the read side of the commercial spine.
 *
 * Every figure returned here is computed in SQL or by `lib/analytics/reorder`, both of
 * which are plain arithmetic. No model is involved, so a manager can reconstruct any
 * number on this screen from the orders table by hand (invariant I1).
 *
 * Tenancy: every query is constrained by `orgId` from the session. There is no code path
 * that reads a party without one.
 */

import { and, desc, eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { machines, orderLines, orders, parties, partyChannels, products } from '@/lib/db/commercial';
import { estimateReorder, attentionRank, type ReorderEstimate } from '@/lib/analytics/reorder';
import { listForParty } from '@/lib/interactions/queries';
import { buildCallPlan } from '@/lib/analytics/playbook';

export interface CustomerRow {
  id: string;
  name: string;
  channel: 'DIRECT' | 'DEALER' | 'DISTRIBUTOR' | 'UNKNOWN';
  segment: string | null;
  city: string | null;
  /** Distinct machines on site. Drives which cartridges they can even buy. */
  machineCount: number;
  orderCount: number;
  /** Lifetime value in paise, summed from order totals. */
  lifetimePaise: number;
  lastOrderedAt: string | null;
  reorder: ReorderEstimate;
  /** The cartridge they buy most often, by order count. */
  topProduct: string | null;
}

/**
 * All customers with their reorder position, ordered by how much attention they need.
 *
 * Two queries rather than one join-with-aggregate: the order history has to reach
 * `estimateReorder` as a list of dates, not a pre-aggregated count, because the median
 * interval cannot be computed in SQLite without a window function this schema does not
 * need elsewhere. At a few hundred customers and a few thousand orders this is a
 * millisecond either way, and the readable version is the one that stays correct.
 */
export async function listCustomers(orgId: string, now: number): Promise<CustomerRow[]> {
  const [partyRows, orderRows, machineRows, productRows] = await Promise.all([
    db.select().from(parties).where(eq(parties.orgId, orgId)).orderBy(parties.name),
    db
      .select({
        partyId: orders.partyId,
        orderedOn: orders.orderedOn,
        totalPaise: orders.totalPaise,
      })
      .from(orders)
      .where(and(eq(orders.orgId, orgId), eq(orders.status, 'DELIVERED')))
      .orderBy(desc(orders.orderedOn)),
    db
      .select({ partyId: machines.partyId, count: sql<number>`count(*)` })
      .from(machines)
      .where(and(eq(machines.orgId, orgId), eq(machines.status, 'ACTIVE')))
      .groupBy(machines.partyId),
    db
      .select({
        partyId: orders.partyId,
        name: products.name,
        lines: sql<number>`count(*)`,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orderLines.orderId, orders.id))
      .innerJoin(products, eq(orderLines.productId, products.id))
      .where(and(eq(orderLines.orgId, orgId), eq(products.consumable, true)))
      .groupBy(orders.partyId, products.name),
  ]);

  const byParty = new Map<string, { orderedAt: number; totalPaise: number | null }[]>();
  for (const row of orderRows) {
    const list = byParty.get(row.partyId) ?? [];
    list.push({ orderedAt: row.orderedOn.getTime(), totalPaise: row.totalPaise });
    byParty.set(row.partyId, list);
  }

  const machineCounts = new Map(machineRows.map((r) => [r.partyId, Number(r.count)]));

  // Most-ordered consumable per party.
  const topByParty = new Map<string, { name: string; lines: number }>();
  for (const row of productRows) {
    const current = topByParty.get(row.partyId);
    if (!current || Number(row.lines) > current.lines) {
      topByParty.set(row.partyId, { name: row.name, lines: Number(row.lines) });
    }
  }

  const rows: CustomerRow[] = partyRows.map((party) => {
    const history = byParty.get(party.id) ?? [];
    const reorder = estimateReorder(history, now);
    const lastOrderedAt = history.length
      ? new Date(Math.max(...history.map((h) => h.orderedAt))).toISOString()
      : null;

    return {
      id: party.id,
      name: party.name,
      channel: party.channel,
      segment: party.segment ?? null,
      city: party.city ?? null,
      machineCount: machineCounts.get(party.id) ?? 0,
      orderCount: history.length,
      lifetimePaise: history.reduce((sum, h) => sum + (h.totalPaise ?? 0), 0),
      lastOrderedAt,
      reorder,
      topProduct: topByParty.get(party.id)?.name ?? null,
    };
  });

  return rows.sort((a, b) => attentionRank(b.reorder) - attentionRank(a.reorder));
}

export interface CustomerBookSummary {
  total: number;
  lapsed: number;
  due: number;
  onRhythm: number;
  insufficient: number;
  /** Revenue at risk: lifetime value of every lapsed customer, in paise. */
  atRiskPaise: number;
  dealers: number;
  direct: number;
}

/**
 * The book at a glance.
 *
 * `atRiskPaise` is deliberately lifetime value rather than a forecast: a forecast would
 * need assumptions nobody has agreed, while "these customers have historically been worth
 * this much and have now gone quiet" is a fact.
 */
export function summariseCustomers(rows: readonly CustomerRow[]): CustomerBookSummary {
  const summary: CustomerBookSummary = {
    total: rows.length,
    lapsed: 0,
    due: 0,
    onRhythm: 0,
    insufficient: 0,
    atRiskPaise: 0,
    dealers: 0,
    direct: 0,
  };

  for (const row of rows) {
    if (row.channel === 'DIRECT') summary.direct += 1;
    else if (row.channel === 'DEALER' || row.channel === 'DISTRIBUTOR') summary.dealers += 1;

    switch (row.reorder.status) {
      case 'LAPSED':
        summary.lapsed += 1;
        summary.atRiskPaise += row.lifetimePaise;
        break;
      case 'DUE':
        summary.due += 1;
        break;
      case 'ON_RHYTHM':
        summary.onRhythm += 1;
        break;
      case 'INSUFFICIENT_DATA':
        summary.insufficient += 1;
        break;
    }
  }

  return summary;
}

/** One customer, with everything needed for their record page. */
export async function getCustomer(orgId: string, id: string, now: number) {
  const [party] = await db
    .select()
    .from(parties)
    .where(and(eq(parties.orgId, orgId), eq(parties.id, id)))
    .limit(1);
  if (!party) return null;

  const [channels, installed, history, conversations] = await Promise.all([
    db.select().from(partyChannels).where(eq(partyChannels.partyId, id)),
    db
      .select({
        id: machines.id,
        serialNo: machines.serialNo,
        status: machines.status,
        installedOn: machines.installedOn,
        productName: products.name,
        printHeightMm: products.printHeightMm,
        sku: products.sku,
      })
      .from(machines)
      .leftJoin(products, eq(machines.productId, products.id))
      .where(and(eq(machines.orgId, orgId), eq(machines.partyId, id))),
    db
      .select({
        id: orders.id,
        docNo: orders.docNo,
        orderedOn: orders.orderedOn,
        totalPaise: orders.totalPaise,
        status: orders.status,
      })
      .from(orders)
      .where(and(eq(orders.orgId, orgId), eq(orders.partyId, id)))
      .orderBy(desc(orders.orderedOn))
      .limit(50),
    listForParty(orgId, id, 20),
  ]);

  const reorder = estimateReorder(
    history.map((h) => ({ orderedAt: h.orderedOn.getTime(), totalPaise: h.totalPaise })),
    now,
  );

  // Which catalogue items this customer has actually bought, so the call plan never
  // offers back something they already order. Resolved through the products table
  // rather than by matching the line text again — the resolution was already decided,
  // with its confidence rule, at import time.
  const purchased = await db
    .select({ sku: products.sku, name: products.name, lines: sql<number>`count(*)`, consumable: products.consumable })
    .from(orderLines)
    .innerJoin(orders, eq(orderLines.orderId, orders.id))
    .innerJoin(products, eq(orderLines.productId, products.id))
    .where(and(eq(orderLines.orgId, orgId), eq(orders.partyId, id)))
    .groupBy(products.sku, products.name, products.consumable);

  const topProduct = purchased
    .filter((p) => p.consumable)
    .sort((a, b) => Number(b.lines) - Number(a.lines))[0] ?? null;

  const lifetimePaise = history.reduce((sum, h) => sum + (h.totalPaise ?? 0), 0);
  const lastConversation = conversations[0]
    ? {
        summary: conversations[0].summary ?? conversations[0].transcript,
        daysAgo: Math.max(0, Math.round((now - conversations[0].occurredAt.getTime()) / 86_400_000)),
      }
    : null;

  const callPlan = buildCallPlan({
    customerName: party.name,
    channel: party.channel,
    reorder,
    machineSkus: installed.map((m) => m.sku).filter((s): s is string => Boolean(s)),
    purchasedSkus: purchased.map((p) => p.sku),
    topProductName: topProduct?.name ?? null,
    lastConversation,
    lifetimePaise,
  });

  return {
    party,
    channels,
    conversations,
    callPlan,
    machines: installed,
    orders: history.map((h) => ({ ...h, orderedOn: h.orderedOn.toISOString() })),
    reorder,
    lifetimePaise,
  };
}
