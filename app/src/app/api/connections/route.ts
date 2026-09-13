/**
 * GET  /api/connections — what this org has connected, and what it could.
 * POST /api/connections — request, pause or resume a connector.
 *
 * Manager only, org-scoped from the session. A collector has no business seeing which
 * of the client's systems are wired up.
 *
 * What this route deliberately does NOT accept: a credential. There is no field on this
 * endpoint that takes a token, a password or a service-account key, and there is nowhere
 * in the schema to put one (AGENTS.md: connector secrets live in the process
 * environment, never the database). Requesting a connector raises a row saying the
 * client wants it; provisioning the secret is an operator action outside the app.
 *
 * Failure modes:
 *   - not signed in / not a manager → 401 / 403 from the guard
 *   - unknown connector kind        → 400 naming the kinds that exist
 *   - unknown action                → 400
 *   - pausing something never requested → 404, because there is nothing to pause
 */

import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { connections, CONNECTION_KINDS, type ConnectionKind } from '@/lib/db/platform';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { requireManager } from '@/lib/api/guard';
import { connector } from '@/lib/connections/registry';
import { envSecretPresent, resolveConnections } from '@/lib/connections/status';

const ACTIONS = ['REQUEST', 'PAUSE', 'RESUME'] as const;
type Action = (typeof ACTIONS)[number];

function parseKind(value: unknown): ConnectionKind {
  if (typeof value === 'string' && (CONNECTION_KINDS as readonly string[]).includes(value)) {
    return value as ConnectionKind;
  }
  throw new ApiFailure('INVALID_INPUT', `Unknown connector. Expected one of: ${CONNECTION_KINDS.join(', ')}.`);
}

function parseAction(value: unknown): Action {
  if (typeof value === 'string' && (ACTIONS as readonly string[]).includes(value)) {
    return value as Action;
  }
  throw new ApiFailure('INVALID_INPUT', `Unknown action. Expected one of: ${ACTIONS.join(', ')}.`);
}

export const GET = handle(async () => {
  const session = await requireManager();
  const rows = await db.select().from(connections).where(eq(connections.orgId, session.orgId));
  const resolved = resolveConnections(rows, envSecretPresent);

  // Only what the client needs to see. The registry entry is sent whole because it is
  // public copy, not configuration; `secretEnv` goes with it as a name, which reveals
  // nothing a reader of our documentation would not already know.
  return ok({
    connections: resolved.map((c) => ({
      kind: c.connector.kind,
      name: c.connector.name,
      status: c.status,
      nextStep: c.nextStep,
      displayName: c.displayName,
      lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
      lastError: c.lastError,
    })),
  });
});

export const POST = handle(async (request) => {
  const session = await requireManager();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  const kind = parseKind(body?.kind);
  const action = parseAction(body?.action);
  const displayName =
    typeof body?.displayName === 'string' ? body.displayName.trim().slice(0, 80) || null : null;

  const [existing] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.orgId, session.orgId), eq(connections.kind, kind)))
    .limit(1);

  if (action === 'REQUEST') {
    if (existing) {
      // Re-requesting an existing connector clears a previous pause rather than
      // erroring: from the client's side "I want this on" is the same intent either way.
      await db
        .update(connections)
        .set({ status: 'REQUESTED', displayName: displayName ?? existing.displayName, updatedAt: new Date() })
        .where(eq(connections.id, existing.id));
    } else {
      await db.insert(connections).values({
        orgId: session.orgId,
        kind,
        status: 'REQUESTED',
        displayName,
        // The env var name is recorded so an operator provisioning this later knows
        // exactly which variable to set without reading the registry.
        secretRef: connector(kind).secretEnv,
        requestedById: session.user.id,
      });
    }
    console.info('[connections] requested', { orgId: session.orgId, kind, by: session.user.id });
  } else {
    if (!existing) {
      throw new ApiFailure('NOT_FOUND', 'That connector has not been requested yet.');
    }
    await db
      .update(connections)
      .set({ status: action === 'PAUSE' ? 'PAUSED' : 'REQUESTED', updatedAt: new Date() })
      .where(eq(connections.id, existing.id));
    console.info('[connections] status changed', { orgId: session.orgId, kind, action });
  }

  const rows = await db.select().from(connections).where(eq(connections.orgId, session.orgId));
  const resolved = resolveConnections(rows, envSecretPresent).find((c) => c.connector.kind === kind);
  return ok({ kind, status: resolved?.status ?? 'NOT_CONNECTED', nextStep: resolved?.nextStep ?? '' });
});
