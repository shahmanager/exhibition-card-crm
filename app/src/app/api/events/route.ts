import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { events } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { parseExhibitionRange } from '@/lib/exhibitions/lifecycle';

export const POST = handle(async (req) => {
  const session = await requireManager();
  const body = await req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !body.name.trim() || typeof body.startsOn !== 'string' || typeof body.endsOn !== 'string') throw new ApiFailure('INVALID_INPUT', 'name, startsOn and endsOn are required.');
  let range: { startsOn: string; endsOn: string };
  try {
    range = parseExhibitionRange(body.startsOn, body.endsOn);
  } catch (e) {
    throw new ApiFailure('INVALID_INPUT', e instanceof Error ? e.message : 'Invalid exhibition dates.');
  }
  let active = body.isActive === undefined ? true : body.isActive;
  if (typeof active !== 'boolean') throw new ApiFailure('INVALID_INPUT', 'isActive must be a boolean.');
  const existingActive = await db.select({ id: events.id }).from(events).where(and(eq(events.orgId, session.orgId), eq(events.isActive, true))).limit(1);
  if (!existingActive[0]) active = true;
  const id = crypto.randomUUID();
  const statements: any[] = [];
  if (active) statements.push(db.update(events).set({ isActive: false }).where(eq(events.orgId, session.orgId)));
  statements.push(db.insert(events).values({ id, orgId: session.orgId, name: body.name.trim(), venue: typeof body.venue === 'string' ? body.venue : null, startsOn: range.startsOn, endsOn: range.endsOn, isActive: active }));
  await db.batch(statements as any);
  const [event] = await db.select().from(events).where(eq(events.id, id));
  return ok(event, 201);
});
