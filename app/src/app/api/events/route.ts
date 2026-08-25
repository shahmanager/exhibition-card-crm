import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { events } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';

export const POST = handle(async (req) => {
  const session = await requireManager();
  const body = await req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !body.name.trim() || typeof body.startsOn !== 'string' || typeof body.endsOn !== 'string') throw new ApiFailure('INVALID_INPUT', 'name, startsOn and endsOn are required.');
  let active = body.isActive === undefined ? true : body.isActive;
  if (typeof active !== 'boolean') throw new ApiFailure('INVALID_INPUT', 'isActive must be a boolean.');
  const existingActive = await db.select({ id: events.id }).from(events).where(and(eq(events.orgId, session.orgId), eq(events.isActive, true))).limit(1);
  if (!existingActive[0]) active = true;
  const [event] = await db.transaction(async (tx) => {
    if (active) await tx.update(events).set({ isActive: false }).where(eq(events.orgId, session.orgId));
    return tx.insert(events).values({ orgId: session.orgId, name: body.name.trim(), venue: typeof body.venue === 'string' ? body.venue : null, startsOn: body.startsOn, endsOn: body.endsOn, isActive: active }).returning();
  });
  return ok(event, 201);
});
