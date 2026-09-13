/**
 * Thin outbound adapter: submit a processed CardDesk lead to BOP360.
 *
 * Reuses CardDesk persistence (the lead row stays the source of truth) and
 * the existing retry machinery (pipeline retry and the bop360-retry route
 * both funnel through here). Adds only the outbound POST plus one sync row
 * per lead. Never throws: a bridge failure is a FAILED sync row with a
 * retryable reason, never a processing failure.
 *
 * Replay safety comes from the mapping, not from local bookkeeping: every
 * delivery carries the same clientLeadId as captureUuid, so BOP360 returns
 * the original capture and the Twenty linker (claim + idempotency key +
 * LINKED short-circuit) still creates the Company/Person exactly once.
 */
import { eq, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { bop360Sync, leadAssets, leads } from '@/lib/db/schema';
import type { Bop360SyncStatus } from '@/types';
import { bop360BridgeConfig, type Bop360BridgeConfig } from './config';
import { buildCapturePayload, type MappableLead } from './mapping';

export type { Bop360SyncStatus };

export interface ForwardResult {
  ok: boolean;
  skipped?: boolean;
  status: Bop360SyncStatus;
  captureId?: string;
  replayed?: boolean;
  error?: string;
}

export interface ForwardDeps {
  loadLead: (leadId: string) => Promise<(MappableLead & { orgId: string }) | null>;
  postCapture: (config: Bop360BridgeConfig, payload: Record<string, unknown>) => Promise<Response>;
  recordSync: (row: {
    leadId: string;
    status: Bop360SyncStatus;
    captureId?: string;
    error?: string;
  }) => Promise<void>;
}

type LeadRow = typeof leads.$inferSelect;

async function loadLeadFromDb(leadId: string) {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
  if (!lead) return null;
  const assets = await db.select().from(leadAssets).where(eq(leadAssets.leadId, leadId));
  return toMappable(lead, assets.map((asset) => ({
    kind: asset.kind,
    storageKey: asset.storageKey,
    mimeType: asset.mimeType,
    bytes: asset.bytes,
  })));
}

function toMappable(
  lead: LeadRow,
  assets: Array<{ kind: 'CARD_IMAGE' | 'VOICE_NOTE'; storageKey: string; mimeType: string; bytes: number }>,
) {
  return {
    orgId: lead.orgId,
    clientLeadId: lead.clientLeadId,
    capturedAt: lead.capturedAt,
    capturedByName: lead.capturedByName,
    noteTranscript: lead.noteTranscript,
    noteTranscriptEn: lead.noteTranscriptEn,
    extraction: lead.extraction,
    insight: lead.insight,
    assets,
  };
}

/** Transport sender, exported so tests can assert the exact wire shape. */
export async function postCaptureToBop360(config: Bop360BridgeConfig, payload: Record<string, unknown>) {  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    return await fetch(`${config.apiBaseUrl}/vantage/v1/captures`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-collector-session': config.collectorSessionId,
      },
      body: JSON.stringify(payload),
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function recordSyncToDb(row: { leadId: string; status: Bop360SyncStatus; captureId?: string; error?: string }) {
  // Atomic: concurrent pipeline/manual retry cannot both observe absence then insert.
  await db.insert(bop360Sync).values({
    leadId: row.leadId,
    status: row.status,
    bop360CaptureId: row.captureId ?? null,
    attempts: 1,
    lastError: row.error ?? null,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: bop360Sync.leadId,
    set: {
      status: row.status,
      bop360CaptureId: row.captureId ? sql`excluded.bop360_capture_id` : bop360Sync.bop360CaptureId,
      attempts: sql`${bop360Sync.attempts} + 1`,
      lastError: row.status === 'FAILED' ? (row.error ?? bop360Sync.lastError) : null,
      updatedAt: new Date(),
    },
  });
}

const defaultDeps: ForwardDeps = {
  loadLead: loadLeadFromDb,
  postCapture: postCaptureToBop360,
  recordSync: recordSyncToDb,
};

const shortError = (value: unknown, limit = 300) => String(value ?? 'Unknown error').slice(0, limit);

export async function forwardLeadToBop360(leadId: string, deps: ForwardDeps = defaultDeps): Promise<ForwardResult> {
  const bridge = bop360BridgeConfig();
  if (!bridge.enabled) return { ok: false, skipped: true, status: 'PENDING', error: bridge.reason };
  const lead = await deps.loadLead(leadId);
  if (!lead) return { ok: false, status: 'FAILED', error: 'Lead not found.' };

  const payload = buildCapturePayload(lead, {
    exhibitionId: bridge.config.exhibitionId,
    sessionId: bridge.config.collectorSessionId,
  });

  let response: Response;
  try {
    response = await deps.postCapture(bridge.config, payload as unknown as Record<string, unknown>);
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError'
      ? 'BOP360 did not answer in time.'
      : `Could not reach BOP360: ${shortError(error instanceof Error ? error.message : error, 200)}`;
    await deps.recordSync({ leadId, status: 'FAILED', error: message });
    return { ok: false, status: 'FAILED', error: message };
  }

  const body = (await response.json().catch(() => null)) as {
    captureId?: unknown; replayed?: unknown; row?: { crm_sync_status?: unknown; failure_reason?: unknown };
  } | null;
  if (!response.ok || typeof body?.captureId !== 'string') {
    const message = `BOP360 refused the capture (${response.status}).`;
    await deps.recordSync({ leadId, status: 'FAILED', error: message });
    return { ok: false, status: 'FAILED', error: message };
  }

  // A replay carries the live row, so a later forward learns the Twenty link
  // state without any extra read: LINKED stays LINKED, a FAILED capture with
  // a reason stays FAILED, anything else is SENT (accepted, link pending).
  const syncStatus = body.row?.crm_sync_status;
  const status: Bop360SyncStatus =
    syncStatus === 'LINKED' ? 'LINKED'
    : syncStatus === 'FAILED' ? 'FAILED' : 'SENT';
  const error = status === 'FAILED'
    ? shortError(typeof body.row?.failure_reason === 'string' ? body.row.failure_reason : 'BOP360 reports the capture link failed.')
    : undefined;
  await deps.recordSync({ leadId, status, captureId: body.captureId, error });
  return {
    ok: status !== 'FAILED',
    status,
    captureId: body.captureId,
    replayed: body.replayed === true,
    ...(error ? { error } : {}),
  };
}
