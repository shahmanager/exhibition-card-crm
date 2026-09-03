import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { callSources } from '@/lib/db/calls';
import { users } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { coverageStatement, type CaptureSource } from '@/lib/calls/coverage';

const SOURCES = new Set<CaptureSource>(['ANDROID_AUTO', 'IPHONE_MANUAL', 'NONE']);

export const GET = handle(async () => {
  const { orgId } = await requireManager();
  const rows = await db
    .select({ userId: users.id, userName: users.name, source: callSources.source, lastSeenAt: callSources.lastSeenAt })
    .from(users)
    .leftJoin(callSources, and(eq(callSources.userId, users.id), eq(callSources.orgId, orgId)))
    .where(and(eq(users.orgId, orgId), eq(users.role, 'collector')));
  const shaped = rows.map((r) => ({
    userId: r.userId,
    userName: r.userName,
    source: (r.source ?? 'NONE') as CaptureSource,
    lastSeenAt: r.lastSeenAt,
  }));
  return ok({ ...coverageStatement(shaped), sources: shaped.map((s) => ({ ...s, lastSeenAt: s.lastSeenAt?.toISOString() ?? null })) });
});

export const POST = handle(async (req) => {
  const { orgId } = await requireManager();
  const body = (await req.json().catch(() => null)) as { userId?: unknown; source?: unknown; folderId?: unknown } | null;
  if (!body || typeof body.userId !== 'string' || typeof body.source !== 'string' || !SOURCES.has(body.source as CaptureSource)) {
    throw new ApiFailure('INVALID_INPUT', 'userId and a valid source are required.');
  }
  if (body.folderId !== undefined && typeof body.folderId !== 'string') {
    throw new ApiFailure('INVALID_INPUT', 'folderId must be a string.');
  }
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, body.userId), eq(users.orgId, orgId), eq(users.role, 'collector')))
    .limit(1);
  if (!user) throw new ApiFailure('NOT_FOUND', 'Collector not found.');
  const [existing] = await db
    .select({ id: callSources.id })
    .from(callSources)
    .where(and(eq(callSources.orgId, orgId), eq(callSources.userId, body.userId)))
    .limit(1);
  if (existing) {
    await db
      .update(callSources)
      .set({ source: body.source as CaptureSource, folderId: typeof body.folderId === 'string' ? body.folderId : null, updatedAt: new Date() })
      .where(eq(callSources.id, existing.id));
  } else {
    await db.insert(callSources).values({
      orgId,
      userId: body.userId,
      source: body.source as CaptureSource,
      folderId: typeof body.folderId === 'string' ? body.folderId : null,
    });
  }
  return ok({ saved: true });
});
