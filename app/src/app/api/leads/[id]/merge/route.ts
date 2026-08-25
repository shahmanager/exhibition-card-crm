import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leadActivities, leadAssets, leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';

export const POST = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.intoLeadId !== 'string' || body.intoLeadId === id) throw new ApiFailure('INVALID_INPUT', 'intoLeadId is required and must differ from the source.');
  const rows = await db.select().from(leads).where(and(eq(leads.orgId, session.orgId), sql`${leads.id} in (${id}, ${body.intoLeadId})`));
  const source = rows.find((r) => r.id === id); const target = rows.find((r) => r.id === body.intoLeadId);
  if (!source || !target) throw new ApiFailure('NOT_FOUND', 'Both leads must belong to your organisation.');
  await db.transaction(async (tx) => {
    await tx.update(leadAssets).set({ leadId: target.id }).where(eq(leadAssets.leadId, source.id));
    await tx.update(leadActivities).set({ leadId: target.id }).where(eq(leadActivities.leadId, source.id));
    await tx.update(leads).set({
      extraction: target.extraction ?? source.extraction, insight: target.insight ?? source.insight,
      fullName: target.fullName ?? source.fullName, companyName: target.companyName ?? source.companyName,
      city: target.city ?? source.city, primaryPhone: target.primaryPhone ?? source.primaryPhone,
      primaryEmail: target.primaryEmail ?? source.primaryEmail, temperature: target.temperature ?? source.temperature,
      leadScore: target.leadScore ?? source.leadScore, duplicateOfLeadId: target.id, stage: 'LOST', updatedAt: new Date(),
    }).where(eq(leads.id, source.id));
    await tx.update(leads).set({ duplicateOfLeadId: null, updatedAt: new Date() }).where(eq(leads.id, target.id));
    await tx.insert(leadActivities).values({ leadId: target.id, authorId: session.user.id, authorName: session.user.name, kind: 'SYSTEM', body: `Merged lead ${source.id} into this lead.` });
  });
  return ok({ intoLeadId: target.id });
});
