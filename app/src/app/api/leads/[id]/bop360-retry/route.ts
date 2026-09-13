import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leadActivities, leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { forwardLeadToBop360 } from '@/lib/bop360/forward';

/**
 * POST /api/leads/[id]/bop360-retry — resubmit a processed lead to BOP360.
 *
 * Manager only: the bridge carries CRM-bound commercial data. Safe to call
 * any number of times: the payload always carries the same clientLeadId, so
 * BOP360 replays the original capture instead of duplicating it. Fails with
 * UPSTREAM_FAILURE (502) when BOP360 refuses or is unreachable; the sync row
 * keeps the retryable reason either way.
 */
export const POST = handle(async (req, ctx) => {
  const session = await requireManager();
  const id = (await ctx.params).id;
  const [lead] = await db
    .select({ id: leads.id, processingStatus: leads.processingStatus })
    .from(leads)
    .where(and(eq(leads.id, id), eq(leads.orgId, session.orgId)));
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  if (lead.processingStatus !== 'DONE') {
    throw new ApiFailure('INVALID_INPUT', 'Process the lead before sending it to BOP360.');
  }
  const result = await forwardLeadToBop360(id);
  await db.insert(leadActivities).values({
    id: crypto.randomUUID(),
    leadId: id,
    authorId: session.user.id,
    authorName: session.user.name,
    kind: 'SYSTEM',
    body: result.ok
      ? `BOP360 sync ${result.status === 'LINKED' ? 'linked' : 'accepted'}${result.replayed ? ' (replay, no duplicate created)' : ''}.`
      : `BOP360 sync retry failed: ${result.error ?? 'unknown error'}`,
  });
  if (result.skipped) throw new ApiFailure('INTERNAL', 'BOP360 bridge is not configured.');
  if (!result.ok) throw new ApiFailure('UPSTREAM_FAILURE', result.error ?? 'BOP360 sync failed.');
  return ok({ status: result.status, captureId: result.captureId ?? null, replayed: result.replayed ?? false });
});
