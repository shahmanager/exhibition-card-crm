/**
 * Workspace identity for the Desk Mode chrome: which organisation and which exhibition
 * the manager is currently looking at.
 *
 * Exists because the shell previously showed only the product name. A client running
 * two exhibitions in a month had no on-screen way to tell whose leads were listed, and
 * "which event is this?" is exactly the question a CRM header should already answer.
 *
 * Tenancy: every read is constrained by `orgId` from the session (AGENTS.md rule 8).
 * The caller passes the session's own orgId; this module never derives it from input.
 *
 * Failure mode: returns the org id as a fallback name and a null event rather than
 * throwing. The chrome must render even when the events table is empty or D1 is
 * briefly unavailable — a broken header must not take down the lead list inside it.
 */

import { and, desc, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { events, orgs } from '@/lib/db/schema';

export interface WorkspaceSummary {
  orgName: string;
  eventName: string | null;
}

export async function getWorkspaceSummary(orgId: string): Promise<WorkspaceSummary> {
  try {
    const [org, activeEvent] = await Promise.all([
      db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, orgId)).limit(1),
      db
        .select({ name: events.name })
        .from(events)
        .where(and(eq(events.orgId, orgId), eq(events.isActive, true)))
        .orderBy(desc(events.startsOn))
        .limit(1),
    ]);

    return {
      orgName: org[0]?.name ?? 'Workspace',
      eventName: activeEvent[0]?.name ?? null,
    };
  } catch {
    return { orgName: 'Workspace', eventName: null };
  }
}
