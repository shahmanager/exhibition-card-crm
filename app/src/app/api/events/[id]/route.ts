import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { events } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { parseExhibitionRange } from '@/lib/exhibitions/lifecycle';

export const PATCH = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  const [existing] = await db.select().from(events).where(and(eq(events.id, id), eq(events.orgId, session.orgId)));
  if (!existing) throw new ApiFailure('NOT_FOUND', 'Event not found.');
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new ApiFailure('INVALID_INPUT', 'A JSON object is required.');
  const set: any = {};
  for (const key of ['name', 'venue', 'startsOn', 'endsOn']) if (key in body) { if (body[key] !== null && typeof body[key] !== 'string') throw new ApiFailure('INVALID_INPUT', `${key} is invalid.`); set[key] = typeof body[key] === 'string' ? body[key].trim() : null; }
  if ('isActive' in body) { if (typeof body.isActive !== 'boolean') throw new ApiFailure('INVALID_INPUT', 'isActive must be a boolean.'); if (body.isActive === false && existing.isActive) throw new ApiFailure('CONFLICT', 'An organisation must always have one active event.'); set.isActive = body.isActive; }
  if (!Object.keys(set).length) throw new ApiFailure('INVALID_INPUT', 'At least one event field is required.');
  if ('startsOn' in set || 'endsOn' in set) {
    try {
      const range = parseExhibitionRange(set.startsOn ?? existing.startsOn, set.endsOn ?? existing.endsOn);
      set.startsOn = range.startsOn;
      set.endsOn = range.endsOn;
    } catch (e) {
      throw new ApiFailure('INVALID_INPUT', e instanceof Error ? e.message : 'Invalid exhibition dates.');
    }
  }
  const statements: any[] = [];
  if (set.isActive === true) statements.push(db.update(events).set({ isActive: false }).where(eq(events.orgId, session.orgId)));
  statements.push(db.update(events).set(set).where(and(eq(events.id, id), eq(events.orgId, session.orgId))));
  await db.batch(statements as any);
  const [event] = await db.select().from(events).where(eq(events.id, id));
  return ok(event);
});
