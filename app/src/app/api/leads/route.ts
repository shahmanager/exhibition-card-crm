import { and, eq } from 'drizzle-orm';
import { after } from 'next/server';

import { db } from '@/lib/db';
import { events, leadAssets, leads, users } from '@/lib/db/schema';
import { captureReceipts } from '@/lib/db/captures';
import { crmOutbox, crmSyncState } from '@/lib/db/crm';
import { evidenceItems } from '@/lib/db/evidence';
import { assertSingleCaptureScope, dedupeEvidenceRefs, evidenceKindForAsset, parseEvidenceRef } from '@/lib/evidence/items';
import { buildAssetKey, captureReceipt, classifyReplay, isCaptureUuid } from '@/lib/captures/ingest';
import { requireUser, requireManager } from '@/lib/api/guard';
import { CollectorDenial, assertExhibitionScope } from '@/lib/auth/collector-scope';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { listLeadSummaries } from '@/lib/leads/queries';
import { processLead } from '@/lib/ai/pipeline';
import { platformRateLimitAllows } from '@/lib/security/rate-limit';

export const maxDuration = 60;

export const GET = handle(async (req) => {
  const { orgId } = await requireManager();
  try { return ok(await listLeadSummaries(orgId, new URL(req.url).searchParams)); }
  catch (e) { throw new ApiFailure('INVALID_INPUT', e instanceof Error ? e.message : 'Invalid filters.'); }
});

export const POST = handle(async (req) => {
  const session = await requireUser();
  if (!(await platformRateLimitAllows('CAPTURE_RATE_LIMITER', session.orgId))) {
    throw new ApiFailure('RATE_LIMITED', 'Capture is unusually busy. Saved items will retry shortly.');
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.clientLeadId !== 'string' || typeof body.capturedAt !== 'string' || !Array.isArray(body.assets) || body.assets.length === 0 || body.assets.length > 2) {
    throw new ApiFailure('INVALID_INPUT', 'clientLeadId, capturedAt and assets are required.');
  }
  if (!isCaptureUuid(body.clientLeadId) || Number.isNaN(Date.parse(body.capturedAt))) {
    throw new ApiFailure('INVALID_INPUT', 'clientLeadId or capturedAt is invalid.');
  }
  if (body.assets.some((a: any) => !a || !['CARD_IMAGE', 'VOICE_NOTE'].includes(a.kind) || typeof a.storageKey !== 'string' || typeof a.mimeType !== 'string' || typeof a.bytes !== 'number' || typeof a.bytes === 'boolean' || !Number.isInteger(a.bytes) || a.bytes <= 0)) {
    throw new ApiFailure('INVALID_INPUT', 'Invalid asset.');
  }
  for (const asset of body.assets) {
    const expectedStorageKey = buildAssetKey(session.orgId, body.clientLeadId, asset.kind);
    if (asset.storageKey !== expectedStorageKey) {
      throw new ApiFailure('INVALID_INPUT', 'Asset storageKey does not match this organisation and capture.');
    }
  }
  const now = new Date();
  const existing = await db.select({ id: leads.id, orgId: leads.orgId }).from(leads).where(eq(leads.clientLeadId, body.clientLeadId)).limit(1);
  const replay = classifyReplay(existing[0]?.orgId ?? null, session.orgId);
  if (replay === 'conflict') throw new ApiFailure('CONFLICT', 'clientLeadId is already in use.');
  if (replay === 'replay') {
    await db.update(users).set({ lastSyncAt: now }).where(and(eq(users.id, session.user.id), eq(users.orgId, session.orgId)));
    return ok({ id: existing[0].id }, 200);
  }
  const active = await db.select({ id: events.id, orgId: events.orgId }).from(events).where(and(eq(events.orgId, session.orgId), eq(events.isActive, true))).limit(1);
  if (!active[0]) throw new ApiFailure('CONFLICT', 'No active event is configured.');
  try {
    assertExhibitionScope(session.orgId, active[0]);
  } catch (e) {
    if (e instanceof CollectorDenial) throw new ApiFailure('FORBIDDEN', e.message);
    throw e;
  }
  const leadId = crypto.randomUUID();
  const deviceCapturedAt = new Date(body.capturedAt);
  const receipt = captureReceipt(now, deviceCapturedAt);
  const insertLead = db.insert(leads).values({
    id: leadId, orgId: session.orgId, eventId: active[0].id, clientLeadId: body.clientLeadId,
    capturedById: session.user.id, capturedByName: session.user.name, capturedAt: deviceCapturedAt,
    noteTranscript: typeof body.noteTranscript === 'string' ? body.noteTranscript : null,
    noteLanguage: typeof body.noteLanguage === 'string' ? body.noteLanguage : null,
    processingStatus: 'PENDING',
  });
  const statements: any[] = [insertLead];
  for (const asset of body.assets) {
    statements.push(db.insert(leadAssets).values({ id: crypto.randomUUID(), leadId, kind: asset.kind, storageKey: asset.storageKey, mimeType: asset.mimeType, bytes: asset.bytes }));
  }
  const evidenceRefs = dedupeEvidenceRefs(
    body.assets.map((asset: any) => parseEvidenceRef({
      kind: evidenceKindForAsset(asset.kind),
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      bytes: asset.bytes,
    })),
  );
  try {
    assertSingleCaptureScope(evidenceRefs, body.clientLeadId);
  } catch (e) {
    throw new ApiFailure('INVALID_INPUT', e instanceof Error ? e.message : 'Invalid evidence scope.');
  }
  for (const ref of evidenceRefs) {
    statements.push(db.insert(evidenceItems).values({
      id: crypto.randomUUID(), orgId: session.orgId, leadId, clientLeadId: body.clientLeadId,
      kind: ref.kind, storageKey: ref.storageKey, mimeType: ref.mimeType, bytes: ref.bytes,
    }));
  }
  statements.push(db.insert(captureReceipts).values({
    clientLeadId: body.clientLeadId, orgId: session.orgId, leadId,
    receivedAt: receipt.receivedAt, deviceCapturedAt: receipt.deviceCapturedAt,
    clockSkewMs: receipt.clockSkewMs, serverDay: receipt.serverDay,
  }));
  statements.push(db.insert(crmOutbox).values({
    id: crypto.randomUUID(), orgId: session.orgId, leadId, clientLeadId: body.clientLeadId,
    operation: 'UPSERT_COMPANY_PERSON', status: 'PENDING',
  }));
  statements.push(db.insert(crmSyncState).values({
    clientLeadId: body.clientLeadId, orgId: session.orgId, leadId, status: 'SYNC_PENDING',
  }));
  statements.push(db.update(users).set({ lastSyncAt: now }).where(and(eq(users.id, session.user.id), eq(users.orgId, session.orgId))));
  // A D1 batch is atomic and uses one database round trip, keeping capture under the
  // Free Worker CPU/subrequest budget.
  await db.batch(statements as any);
  const result = { id: leadId, created: true };
  if (result.created) {
    // Next keeps this work inside the function lifecycle after the response is sent.
    // A bare, unawaited self-fetch can be frozen as soon as a serverless response ends.
    after(async () => {
      const processed = await processLead(result.id);
      if (!processed.success) console.error(`[API /api/leads] Processing failed for lead ${result.id}: ${processed.error}`);
    });
  }
  return ok({ id: result.id }, result.created ? 201 : 200);
});
