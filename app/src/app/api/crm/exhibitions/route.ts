import { asc, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { events } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { handle, ok } from '@/lib/api/respond';

export const GET = handle(async () => {
  const { orgId } = await requireManager();
  const rows = await db
    .select({
      id: events.id,
      orgId: events.orgId,
      name: events.name,
      venue: events.venue,
      startsOn: events.startsOn,
      endsOn: events.endsOn,
      isActive: events.isActive,
    })
    .from(events)
    .where(eq(events.orgId, orgId))
    .orderBy(asc(events.startsOn));
  return ok({ items: rows });
});
