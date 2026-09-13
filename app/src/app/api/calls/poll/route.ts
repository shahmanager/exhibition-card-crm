import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { callSources } from '@/lib/db/calls';
import { requireInternalToken } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { httpDrivePort, pollFolder } from '@/lib/calls/drive';
import { ingestInteraction, loadContactIndex } from '@/lib/interactions/ingest';
import { putObject } from '@/lib/storage/r2';

export const POST = handle(async (req) => {
  requireInternalToken(req);
  const body = (await req.json().catch(() => null)) as { orgId?: unknown } | null;
  if (!body || typeof body.orgId !== 'string' || !body.orgId) {
    throw new ApiFailure('INVALID_INPUT', 'orgId is required.');
  }
  const orgId = body.orgId;
  let port;
  try {
    port = httpDrivePort();
  } catch (e) {
    throw new ApiFailure('INTERNAL', e instanceof Error ? e.message : 'Drive is not configured.');
  }
  const sources = await db
    .select()
    .from(callSources)
    .where(and(eq(callSources.orgId, orgId), eq(callSources.source, 'ANDROID_AUTO')));
  const index = await loadContactIndex(orgId);
  const folders: Array<{ userId: string; files: number; created: number; skipped: number; unparseable: number }> = [];
  for (const source of sources) {
    if (!source.folderId) continue;
    const outcome = await pollFolder(orgId, source.folderId, source.lastCursor, {
      list: (folderId, cursor) => port.listFiles(folderId, cursor),
      download: (fileId) => port.download(fileId),
      store: (key, bytes, mimeType) => putObject(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, mimeType),
      ingest: async (item) => {
        const result = await ingestInteraction(orgId, {
          channel: 'CALL',
          direction: 'UNKNOWN',
          occurredAt: item.occurredAt,
          durationSeconds: item.durationSeconds,
          peerValue: item.peer,
          mediaKey: item.mediaKey,
          mediaMime: item.mediaMime,
          transcript: null,
          sourceSystem: 'drive',
          externalRef: item.externalRef,
        }, index);
        return { created: result.created };
      },
      saveCursor: async (nextCursor) => {
        await db
          .update(callSources)
          .set({ lastCursor: nextCursor, lastSeenAt: new Date(), updatedAt: new Date() })
          .where(eq(callSources.id, source.id));
      },
    });
    folders.push({ userId: source.userId, files: outcome.files, created: outcome.created, skipped: outcome.skipped, unparseable: outcome.unparseable });
  }
  return ok({ folders });
});
