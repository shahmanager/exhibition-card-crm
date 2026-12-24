import { and, asc, gt, eq } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { erpnextLeadOutbox } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

function sameSecret(got: string, expected: string) {
  const a = Buffer.from(got), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const token = process.env.ERPNEXT_FEED_TOKEN;
  const orgId = process.env.ERPNEXT_ORG_ID;
  const eventId = process.env.ERPNEXT_EVENT_ID;
  const auth = req.headers.get('authorization') ?? '';
  const supplied = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || token.length < 32 || !orgId || !eventId) return Response.json({ error: 'Feed disabled.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!sameSecret(supplied, token)) return Response.json({ error: 'Unauthorized.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const rawAfter = new URL(req.url).searchParams.get('after') ?? '0';
  if (!/^(0|[1-9]\d*)$/.test(rawAfter) || !Number.isSafeInteger(Number(rawAfter))) return Response.json({ error: 'Invalid cursor.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  const rows = await db.select({ seq: erpnextLeadOutbox.seq, clientLeadId: erpnextLeadOutbox.clientLeadId, revision: erpnextLeadOutbox.revision, eventName: erpnextLeadOutbox.eventName, capturedById: erpnextLeadOutbox.capturedById, capturedAt: erpnextLeadOutbox.capturedAt, fullName: erpnextLeadOutbox.fullName, companyName: erpnextLeadOutbox.companyName, primaryPhone: erpnextLeadOutbox.primaryPhone, primaryEmail: erpnextLeadOutbox.primaryEmail, temperature: erpnextLeadOutbox.temperature, interest: erpnextLeadOutbox.interest, note: erpnextLeadOutbox.note }).from(erpnextLeadOutbox).where(and(eq(erpnextLeadOutbox.orgId, orgId), eq(erpnextLeadOutbox.eventId, eventId), gt(erpnextLeadOutbox.seq, Number(rawAfter)))).orderBy(asc(erpnextLeadOutbox.seq)).limit(50);
  return Response.json({ orgId, eventId, rows }, { headers: { 'Cache-Control': 'no-store, private' } });
}
