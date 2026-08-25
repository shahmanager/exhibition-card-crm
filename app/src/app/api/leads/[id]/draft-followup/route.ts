import { and, eq } from 'drizzle-orm';

import { executeAiCall } from '@/lib/ai/client';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { clientModules } from '@/lib/vantage/client';
import { buildFollowupPrompt, parseFollowupDraft } from '@/lib/vantage/followup';

export const maxDuration = 60;

export const POST = handle(async (_request, { params }: { params: Promise<{ id: string }> }) => {
  const session = await requireManager();
  const modules = clientModules();
  if (!modules.followupDrafts.enabled) {
    throw new ApiFailure('FORBIDDEN', 'Follow-up drafting is not enabled for this client yet.');
  }

  const { id } = await params;
  if (!id) throw new ApiFailure('INVALID_INPUT', 'Lead ID is required.');

  const [lead] = await db.select().from(leads).where(and(eq(leads.id, id), eq(leads.orgId, session.orgId))).limit(1);
  if (!lead) throw new ApiFailure('NOT_FOUND', 'Lead not found.');

  const prompt = buildFollowupPrompt({
    visitorName: lead.fullName || 'there',
    companyName: lead.companyName || 'your company',
    interest: lead.insight?.interestedIn || 'the solutions discussed at the exhibition',
    timeline: lead.insight?.timeline || 'not specified',
    summary: lead.insight?.summary || lead.noteTranscriptEn || lead.noteTranscript || '',
    catalog: modules.followupDrafts.catalog,
    businessOutcomes: modules.followupDrafts.businessOutcomes,
    clientName: modules.followupDrafts.clientName,
  });

  try {
    const { result } = await executeAiCall(id, 'draftFollowup', async (ai, modelId) => {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 1200 },
      });
      const result = parseFollowupDraft(response.text || '');
      return {
        result,
        usage: response.usageMetadata ? {
          promptTokens: response.usageMetadata.promptTokenCount || 0,
          candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
          totalTokens: response.usageMetadata.totalTokenCount || 0,
        } : undefined,
      };
    });
    return ok(result);
  } catch {
    throw new ApiFailure('UPSTREAM_FAILURE', 'The follow-up draft could not be generated. Try again.');
  }
});
