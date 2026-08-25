import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leadActivities, leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';

export const POST = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  const [lead] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId)));
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  const body = await req.json().catch(() => null);
  if (!body || typeof body.body !== 'string' || !body.body.trim()) throw new ApiFailure('INVALID_INPUT', 'body is required.');
  const [activity] = await db.insert(leadActivities).values({ leadId: id, authorId: session.user.id, authorName: session.user.name, kind: 'NOTE', body: body.body.trim() }).returning();
  return ok(activity, 201);
});
