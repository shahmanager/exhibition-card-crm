import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leadActivities, leadAssets, leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { getLead } from '@/lib/leads/queries';
import { deleteObject } from '@/lib/storage';

async function find(orgId: string, id: string) {
  const [row] = await db.select().from(leads).where(and(eq(leads.id, id), eq(leads.orgId, orgId)));
  if (!row) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  return row;
}

export const GET = handle(async (_req, ctx) => {
  const { orgId } = await requireManager();
  const lead = await getLead(orgId, (await ctx.params).id);
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  return ok(lead);
});

export const PATCH = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  await find(session.orgId, id);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new ApiFailure('INVALID_INPUT', 'A JSON object is required.');
  const allowed = new Set(['extraction', 'insight', 'stage', 'verified', 'noteTranscript']);
  const unknown = Object.keys(body).filter((key) => !allowed.has(key));
  if (unknown.length) throw new ApiFailure('INVALID_INPUT', `Fields cannot be edited: ${unknown.join(', ')}.`);
  if ('stage' in body && !['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'].includes(body.stage)) throw new ApiFailure('INVALID_INPUT', 'stage is invalid.');
  if ('verified' in body && typeof body.verified !== 'boolean') throw new ApiFailure('INVALID_INPUT', 'verified must be a boolean.');
  const set: any = { updatedAt: new Date() };
  if ('extraction' in body) {
    if (body.extraction !== null && typeof body.extraction !== 'object') throw new ApiFailure('INVALID_INPUT', 'extraction must be an object or null.');
    set.extraction = body.extraction;
    set.fullName = body.extraction?.fullName ?? null; set.companyName = body.extraction?.companyName ?? null;
    set.city = body.extraction?.city ?? null; set.primaryPhone = body.extraction?.phones?.[0] ?? null; set.primaryEmail = body.extraction?.emails?.[0] ?? null;
  }
  if ('insight' in body) {
    if (body.insight !== null && typeof body.insight !== 'object') throw new ApiFailure('INVALID_INPUT', 'insight must be an object or null.');
    set.insight = body.insight; set.temperature = body.insight?.temperature ?? null; set.leadScore = body.insight?.leadScore ?? null;
  }
  for (const key of ['stage', 'verified', 'noteTranscript']) if (key in body) set[key] = body[key];
  const changed = Object.keys(set).filter((key) => key !== 'updatedAt');
  await db.batch([
    db.update(leads).set(set).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId))),
    db.insert(leadActivities).values({ id: crypto.randomUUID(), leadId: id, authorId: session.user.id, authorName: session.user.name, kind: 'SYSTEM', body: `Updated ${changed.join(', ') || 'lead'}.` }),
  ] as any);
  return ok(await getLead(session.orgId, id));
});

export const DELETE = handle(async (_req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  await find(session.orgId, id);

  const assets = await db
    .select({ storageKey: leadAssets.storageKey })
    .from(leadAssets)
    .where(eq(leadAssets.leadId, id));

  await db.batch([
    db.delete(leadActivities).where(eq(leadActivities.leadId, id)),
    db.delete(leadAssets).where(eq(leadAssets.leadId, id)),
    db.delete(leads).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId))),
  ] as any);

  const mediaResults = await Promise.allSettled(
    [...new Set(assets.map((asset) => asset.storageKey))].map((storageKey) => deleteObject(storageKey)),
  );
  const failedMediaDeletes = mediaResults.filter((result) => result.status === 'rejected').length;
  if (failedMediaDeletes) {
    console.error(`[API leads DELETE] Lead ${id} deleted but ${failedMediaDeletes} media object(s) require cleanup.`);
  }

  return ok({ deleted: true, mediaCleanupPending: failedMediaDeletes > 0 });
});
