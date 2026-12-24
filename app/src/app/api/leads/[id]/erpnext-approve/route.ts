import { and, eq, sql } from 'drizzle-orm';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { db } from '@/lib/db';
import { erpnextLeadOutbox, leads } from '@/lib/db/schema';

const caps = { interest: 500, note: 2000 } as const;
function approvedText(value: unknown, field: keyof typeof caps): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > caps[field]) throw new ApiFailure('INVALID_INPUT', `${field} must be at most ${caps[field]} characters.`);
  return value.trim() || null;
}

export const POST = handle(async (req, ctx) => {
  const session = await requireManager();
  const orgId = process.env.ERPNEXT_ORG_ID, eventId = process.env.ERPNEXT_EVENT_ID, token = process.env.ERPNEXT_FEED_TOKEN;
  if (!token || token.length < 32 || orgId !== session.orgId || !eventId) throw new ApiFailure('CONFLICT', 'ERPNext feed is not configured for this organisation.');
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body || !Number.isSafeInteger(body.revision) || body.revision <= 0) throw new ApiFailure('INVALID_INPUT', 'A current lead revision is required.');
  const interest = approvedText(body.interest, 'interest'), note = approvedText(body.note, 'note');
  const result = await db.run(sql`INSERT INTO erpnext_lead_outbox (lead_id, client_lead_id, revision, org_id, event_id, event_name, captured_by_id, captured_at, full_name, company_name, primary_phone, primary_email, temperature, interest, note, created_at)
    SELECT l.id, l.client_lead_id, l.updated_at, l.org_id, l.event_id, e.name, l.captured_by_id, l.captured_at,
      l.full_name, l.company_name, l.primary_phone, l.primary_email, l.temperature, ${interest}, ${note}, ${Date.now()}
    FROM leads l JOIN events e ON e.id = l.event_id AND e.org_id = l.org_id
    WHERE l.id = ${id} AND l.org_id = ${session.orgId} AND l.org_id = ${orgId} AND l.event_id = ${eventId} AND l.updated_at = ${body.revision} AND l.processing_status = 'DONE'
      AND (l.full_name IS NULL OR length(l.full_name) <= 200) AND (l.company_name IS NULL OR length(l.company_name) <= 300)
      AND (l.primary_phone IS NULL OR length(l.primary_phone) <= 80) AND (l.primary_email IS NULL OR length(l.primary_email) <= 320)
      AND length(e.name) BETWEEN 1 AND 140 AND length(l.client_lead_id) BETWEEN 1 AND 140
    ON CONFLICT(lead_id, revision) DO NOTHING`).catch(() => {
      // Drizzle errors include bound contact fields. Keep them out of the shared API log.
      throw new ApiFailure('INTERNAL', 'Could not queue this card. Check the CRM connection and try again.');
    });

  if (!result.meta.changes) throw new ApiFailure('CONFLICT', 'Lead is not DONE, is outside feed scope, changed since review, or was already approved.');
  return ok({ approved: true, revision: body.revision }, 201);
});

export const GET = handle(async (_req, ctx) => {
  const session = await requireManager();
  const { id } = await ctx.params;
  const [lead] = await db.select({ orgId: leads.orgId, eventId: leads.eventId, processingStatus: leads.processingStatus, updatedAt: leads.updatedAt }).from(leads).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId))).limit(1);
  const configured = Boolean(process.env.ERPNEXT_FEED_TOKEN && process.env.ERPNEXT_FEED_TOKEN.length >= 32 && process.env.ERPNEXT_ORG_ID === lead?.orgId && process.env.ERPNEXT_EVENT_ID === lead?.eventId && lead?.processingStatus === 'DONE');
  const approved = configured && lead ? await db.select({ seq: erpnextLeadOutbox.seq }).from(erpnextLeadOutbox).where(and(eq(erpnextLeadOutbox.leadId, id), eq(erpnextLeadOutbox.revision, lead.updatedAt.getTime()))).limit(1) : [];
  const enabled = Boolean(configured && !approved.length);
  return ok({ enabled, approved: approved.length > 0, revision: lead?.updatedAt.getTime() ?? null });
});
