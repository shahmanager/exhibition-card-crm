import { and, eq, gte } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leads, users } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { handle, ok } from '@/lib/api/respond';

export const GET = handle(async () => {
  const { orgId } = await requireManager();
  const collectors = await db.select({ id: users.id, name: users.name, lastSyncAt: users.lastSyncAt }).from(users).where(and(eq(users.orgId, orgId), eq(users.role, 'collector'), eq(users.active, true)));
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const counts = await db.select({ capturedById: leads.capturedById }).from(leads).where(and(eq(leads.orgId, orgId), gte(leads.capturedAt, start)));
  const now = Date.now();
  return ok(collectors.map((collector) => ({ userId: collector.id, name: collector.name, leadsToday: counts.filter((row) => row.capturedById === collector.id).length, lastSyncAt: collector.lastSyncAt?.toISOString() ?? null, stale: !collector.lastSyncAt || now - collector.lastSyncAt.getTime() > 30 * 60 * 1000 })));
});
