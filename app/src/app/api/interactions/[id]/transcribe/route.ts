/**
 * POST /api/interactions/[id]/transcribe — transcribe a recorded conversation.
 *
 * Separate from ingest on purpose: the record of the call is a fact and must survive a
 * model outage, while the transcript is an interpretation that can be retried. Making
 * this its own endpoint is what makes "retry" a button rather than a re-upload.
 *
 * Manager only, and rate limited: each call spends model quota on audio, which is the
 * most expensive thing this product does.
 *
 * Failure modes:
 *   - the interaction has no audio        → 200 with transcribed:false; not an error
 *   - storage cannot produce the object   → 502, and the row records why
 *   - the model fails or times out        → 502, retryable, reason stored on the row
 */

import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { requireManager } from '@/lib/api/guard';
import { transcribeInteraction } from '@/lib/interactions/transcribe';
import { platformRateLimitAllows } from '@/lib/security/rate-limit';

export const POST = handle(async (_request, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireManager();
  const { id } = await ctx.params;

  if (!(await platformRateLimitAllows('AI_RATE_LIMITER', session.orgId))) {
    throw new ApiFailure('RATE_LIMITED', 'Too many transcriptions at once. Wait a moment and try again.');
  }

  try {
    const reading = await transcribeInteraction(id);
    if (!reading) return ok({ transcribed: false, reason: 'There is no recording on this conversation.' });
    return ok({ transcribed: true, summary: reading.summary, language: reading.language });
  } catch (err) {
    // The specific reason is already stored on the row and shown on the screen; the
    // response carries it too so the button can say what happened without a reload.
    throw new ApiFailure('UPSTREAM_FAILURE', err instanceof Error ? err.message : 'Transcription failed.');
  }
});
