/**
 * POST /api/interactions — record a conversation.
 *
 * Manager session only, today. When the Drive poller exists it will need a second path
 * authenticated by the internal token — the caller is a process, not a person — and that
 * path does not exist yet. Said plainly because an earlier version of this comment
 * described it as already built, which is the kind of documentation that makes the next
 * reader assume a security surface has been reviewed when it has never been written.
 *
 * Idempotent on `(sourceSystem, externalRef)` — see `lib/interactions/ingest.ts`. A
 * poller redelivering the same recording after a restart gets `created: false` and the
 * existing row untouched, including any match a person corrected in the meantime.
 *
 * Failure modes:
 *   - not signed in, or not a manager                       → 401/403
 *   - missing channel, date or externalRef                 → 400 naming the field
 *   - a date that is not a date                            → 400
 */

import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { requireManager } from '@/lib/api/guard';
import { ingestInteraction, loadContactIndex } from '@/lib/interactions/ingest';
import { listUnresolved } from '@/lib/interactions/queries';

const CHANNELS = new Set(['CALL', 'WHATSAPP', 'EMAIL', 'MEETING', 'EXHIBITION', 'NOTE']);
const DIRECTIONS = new Set(['INBOUND', 'OUTBOUND', 'UNKNOWN']);

export const GET = handle(async () => {
  const session = await requireManager();
  return ok({ conversations: await listUnresolved(session.orgId) });
});

export const POST = handle(async (request) => {
  const session = await requireManager();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  const channel = body?.channel;
  if (typeof channel !== 'string' || !CHANNELS.has(channel)) {
    throw new ApiFailure('INVALID_INPUT', `channel must be one of: ${[...CHANNELS].join(', ')}.`);
  }

  const occurredAtRaw = body?.occurredAt;
  const occurredAt = typeof occurredAtRaw === 'string' ? new Date(occurredAtRaw) : new Date(NaN);
  if (Number.isNaN(occurredAt.getTime())) {
    throw new ApiFailure('INVALID_INPUT', 'occurredAt must be an ISO date and time.');
  }

  const externalRef = typeof body?.externalRef === 'string' ? body.externalRef.trim() : '';
  if (!externalRef) {
    // Without it nothing can deduplicate, and a poller would create a fresh copy of
    // every conversation on every restart.
    throw new ApiFailure('INVALID_INPUT', 'externalRef is required so the same item is never recorded twice.');
  }

  const direction = typeof body?.direction === 'string' && DIRECTIONS.has(body.direction)
    ? (body.direction as 'INBOUND' | 'OUTBOUND' | 'UNKNOWN')
    : 'UNKNOWN';

  const duration = body?.durationSeconds;
  if (duration !== undefined && duration !== null &&
      (typeof duration !== 'number' || typeof duration === 'boolean' ||
       !Number.isFinite(duration) || duration < 0)) {
    // `bool` coerces to a number through JSON; rejecting it explicitly is a standing
    // rule in this workspace because it has been paid for twice.
    throw new ApiFailure('INVALID_INPUT', 'durationSeconds must be a number of seconds.');
  }

  const index = await loadContactIndex(session.orgId);
  const result = await ingestInteraction(session.orgId, {
    channel: channel as 'CALL',
    direction,
    occurredAt,
    durationSeconds: typeof duration === 'number' ? Math.round(duration) : null,
    peerValue: typeof body?.peerValue === 'string' ? body.peerValue : null,
    mediaKey: typeof body?.mediaKey === 'string' ? body.mediaKey : null,
    mediaMime: typeof body?.mediaMime === 'string' ? body.mediaMime : null,
    transcript: typeof body?.transcript === 'string' ? body.transcript : null,
    sourceSystem: typeof body?.sourceSystem === 'string' ? body.sourceSystem : 'manual',
    externalRef,
  }, index);

  return ok(result, result.created ? 201 : 200);
});
