/**
 * POST /api/interactions/[id]/attach — file a conversation against a customer by hand.
 *
 * The endpoint behind the unresolved queue. It does two things, and the second is the
 * one that matters: it attaches the conversation, and it adds the number to that
 * customer so the same question is never asked again. Without the second, the queue
 * refills with the same caller for ever and the feature quietly becomes data entry.
 *
 * Manager only. Deciding which business a recorded conversation belongs to is a
 * commercial judgement with consequences on the customer's record.
 */

import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { requireManager } from '@/lib/api/guard';
import { attachInteraction } from '@/lib/interactions/ingest';

export const POST = handle(async (request, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireManager();
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  const partyId = typeof body?.partyId === 'string' ? body.partyId : '';
  if (!partyId) throw new ApiFailure('INVALID_INPUT', 'Choose which customer this conversation belongs to.');

  const result = await attachInteraction(session.orgId, id, partyId);
  if (!result.ok) {
    // NOT_FOUND rather than a 400: the id was well-formed, the row simply is not there
    // (or belongs to another org, which must be indistinguishable from not existing).
    throw new ApiFailure('NOT_FOUND', result.reason);
  }

  return ok({
    attached: true,
    remembered: result.remembered,
    message: result.remembered
      ? 'Filed, and this number is now on their record — the next call will match on its own.'
      : 'Filed.',
  });
});
