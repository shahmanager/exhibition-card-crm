/**
 * Asynchronous Lead Processing Route.
 *
 * SPEC_AI_PIPELINE & DECISIONS.md D5 rules:
 * - Triggered by POST /api/process/[leadId] with header x-internal-token matching INTERNAL_TOKEN env var.
 * - Runs processLead(leadId) asynchronously behind internal authentication.
 * - Never runs inside a capture request a user is waiting on.
 */

import { processLead } from '@/lib/ai/pipeline';
import { requireInternalToken } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';

export const POST = handle(async (req, ctx) => {
  requireInternalToken(req);
  const { leadId } = await ctx.params as { leadId: string };

  if (!leadId) {
    throw new ApiFailure('INVALID_INPUT', 'leadId parameter is required.');
  }

  const result = await processLead(leadId);
  return ok({
    success: result.success,
    leadId: result.leadId,
    status: result.status,
    error: result.error || null,
  });
});
