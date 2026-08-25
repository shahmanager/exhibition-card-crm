import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leadActivities, leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { after } from 'next/server';
import { processLead } from '@/lib/ai/pipeline';

export const POST = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  const [lead] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId)));
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  await db.batch([
    db.update(leads).set({ processingStatus: 'PENDING', processingAttempts: 0, processingError: null, updatedAt: new Date() }).where(eq(leads.id, id)),
    db.insert(leadActivities).values({ id: crypto.randomUUID(), leadId: id, authorId: session.user.id, authorName: session.user.name, kind: 'SYSTEM', body: 'Processing retry requested.' }),
  ] as any);
  after(async () => {
    const processed = await processLead(id);
    if (!processed.success) console.error(`[API retry] Processing failed for lead ${id}: ${processed.error}`);
  });
  return ok({ queued: true });
});
