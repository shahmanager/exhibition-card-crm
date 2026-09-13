/**
 * Reads for the setup screen: the org's profile, its connections, and the counts that
 * decide readiness.
 *
 * Tenancy: every query is constrained by the session's `orgId`. Nothing here derives an
 * org from user input.
 *
 * Failure mode: the counts are read with `count(*)` rather than by fetching rows and
 * measuring the array, because a settings screen must not pull a customer book into
 * memory to decide whether to show a tick.
 */

import { eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { leads, orgs, users } from '@/lib/db/schema';
import { orders, parties, products } from '@/lib/db/commercial';
import { connections, orgProfiles } from '@/lib/db/platform';
import { resolveConnections, envSecretPresent, type ResolvedConnection } from '@/lib/connections/status';
import { assessReadiness, type Readiness } from './readiness';

export interface WorkspaceSetup {
  orgName: string;
  profile: typeof orgProfiles.$inferSelect | null;
  connections: ResolvedConnection[];
  readiness: Readiness;
  counts: {
    users: number;
    parties: number;
    products: number;
    orders: number;
    leads: number;
  };
}

const countOf = (n: unknown) => Number((n as { c?: number } | undefined)?.c ?? 0);

export async function getWorkspaceSetup(orgId: string): Promise<WorkspaceSetup> {
  const [org, profile, rows, userRows, partyRows, productRows, orderRows, leadRows] =
    await Promise.all([
      db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, orgId)).limit(1),
      db.select().from(orgProfiles).where(eq(orgProfiles.orgId, orgId)).limit(1),
      db.select().from(connections).where(eq(connections.orgId, orgId)),
      db.select({ c: sql<number>`count(*)` }).from(users).where(eq(users.orgId, orgId)),
      db.select({ c: sql<number>`count(*)` }).from(parties).where(eq(parties.orgId, orgId)),
      db.select({ c: sql<number>`count(*)` }).from(products).where(eq(products.orgId, orgId)),
      db.select({ c: sql<number>`count(*)` }).from(orders).where(eq(orders.orgId, orgId)),
      db.select({ c: sql<number>`count(*)` }).from(leads).where(eq(leads.orgId, orgId)),
    ]);

  const resolved = resolveConnections(rows, envSecretPresent);

  const counts = {
    users: countOf(userRows[0]),
    parties: countOf(partyRows[0]),
    products: countOf(productRows[0]),
    orders: countOf(orderRows[0]),
    leads: countOf(leadRows[0]),
  };

  return {
    orgName: org[0]?.name ?? 'Workspace',
    profile: profile[0] ?? null,
    connections: resolved,
    readiness: assessReadiness({
      userCount: counts.users,
      partyCount: counts.parties,
      productCount: counts.products,
      orderCount: counts.orders,
      leadCount: counts.leads,
      liveConnectorCount: resolved.filter((c) => c.live).length,
    }),
    counts,
  };
}
