import { and, desc, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { captureReceipts } from '@/lib/db/captures';
import { crmSyncState } from '@/lib/db/crm';
import { evidenceItems } from '@/lib/db/evidence';
import { commercialProposals } from '@/lib/db/proposals';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { buildCrmLeadView } from '@/lib/crm/read';
import { proposalSchema } from '@/lib/commercial/proposals';

export const GET = handle(async (_req, ctx) => {
  const { orgId } = await requireManager();
  const id = (await ctx.params).id;
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, id), eq(leads.orgId, orgId)));
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');
  const [evidence, proposals, syncRows, receiptRows] = await Promise.all([
    db.select().from(evidenceItems).where(and(eq(evidenceItems.leadId, id), eq(evidenceItems.orgId, orgId))),
    db.select().from(commercialProposals).where(and(eq(commercialProposals.leadId, id), eq(commercialProposals.orgId, orgId))).orderBy(desc(commercialProposals.version)).limit(1),
    db.select().from(crmSyncState).where(and(eq(crmSyncState.leadId, id), eq(crmSyncState.orgId, orgId))).limit(1),
    db.select().from(captureReceipts).where(eq(captureReceipts.leadId, id)).limit(1),
  ]);
  const latest = proposals[0];
  return ok(
    buildCrmLeadView({
      lead: { id: lead.id, orgId: lead.orgId, eventId: lead.eventId, clientLeadId: lead.clientLeadId, capturedAt: lead.capturedAt, insight: lead.insight as any },
      evidence: evidence.map((e) => ({ kind: e.kind, storageKey: e.storageKey, mimeType: e.mimeType, bytes: e.bytes })),
      proposal: latest ? { version: latest.version, payload: proposalSchema.parse(JSON.parse(latest.payloadJson)) } : null,
      sync: syncRows[0] ? { status: syncRows[0].status, attempts: syncRows[0].attempts, lastError: syncRows[0].lastError } : { status: 'SYNC_PENDING', attempts: 0, lastError: null },
      serverDay: receiptRows[0]?.serverDay ?? null,
    }),
  );
});
