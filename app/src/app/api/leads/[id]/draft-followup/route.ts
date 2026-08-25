/**
 * Follow-up Drafting Route.
 *
 * SPEC_AI_PIPELINE Follow-up drafting section:
 * POST /api/leads/[id]/draft-followup -> short WhatsApp message and short email,
 * personalised from actual conversation and interest.
 *
 * CRITICAL RULE: RETURNS TEXT ONLY. SENDS NOTHING, EVER.
 * Refuse to add a send path even if it seems helpful.
 */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { executeAiCall } from '@/lib/ai/client';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!id) {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'Lead ID parameter is required.' },
      { status: 400 }
    );
  }

  // Fetch lead details from DB
  const [targetLead] = await db
    .select()
    .from(leads)
    .where(eq(leads.id, id));

  if (!targetLead) {
    return NextResponse.json(
      { code: 'NOT_FOUND', message: `Lead with ID ${id} not found.` },
      { status: 404 }
    );
  }

  const visitorName = targetLead.fullName || 'there';
  const companyName = targetLead.companyName || 'your company';
  const interest = targetLead.insight?.interestedIn || 'our solutions';
  const timeline = targetLead.insight?.timeline || 'soon';
  const summary = targetLead.insight?.summary || targetLead.noteTranscript || '';

  try {
    const { result } = await executeAiCall(
      id,
      'draftFollowup',
      async (ai, modelId) => {
        const prompt = `
Generate a personalised B2B follow-up message draft for an Indian trade show visitor.

VISITOR CONTEXT:
- Name: ${visitorName}
- Company: ${companyName}
- Interested in: ${interest}
- Stated timeline: ${timeline}
- Conversation summary: ${summary}

REQUIREMENTS:
1. WhatsApp draft: Crisp, warm, max 3-4 sentences. Professional Indian B2B tone. Reference what was discussed and offer immediate next step (e.g. quote or catalog).
2. Email draft: Professional email with Subject line and Body. Concise, high response probability, tailored to their interest.
3. OUTPUT ONLY JSON: {"whatsappDraft": "...", "emailDraft": "..."}
`;

        const response = await ai.models.generateContent({
          model: modelId,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            responseMimeType: 'application/json',
            temperature: 0.3,
          },
        });

        const text = response.text || '';
        let parsed: any = {};
        try {
          parsed = JSON.parse(text);
        } catch (_e) {
          parsed = {
            whatsappDraft: `Hi ${visitorName}, great connecting with you at our booth! Following up on your interest in ${interest}. Would love to share details and a quotation. Let me know when is a good time to connect!`,
            emailDraft: `Subject: Following up from the expo - ${interest}\n\nHi ${visitorName},\n\nThank you for visiting our booth today. We enjoyed discussing your requirements for ${interest}.\n\nAs promised, please find our product catalog attached. We would be happy to prepare a formal quote based on your timeline (${timeline}).\n\nBest regards,\nCardDesk Team`,
          };
        }

        const usage = response.usageMetadata
          ? {
              promptTokens: response.usageMetadata.promptTokenCount || 0,
              candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
              totalTokens: response.usageMetadata.totalTokenCount || 0,
            }
          : undefined;

        return {
          result: {
            whatsappDraft: parsed.whatsappDraft || '',
            emailDraft: parsed.emailDraft || '',
          },
          usage,
        };
      }
    );

    return NextResponse.json({
      whatsappDraft: result.whatsappDraft,
      emailDraft: result.emailDraft,
    });
  } catch (err: any) {
    console.error(`[API draft-followup] Error drafting follow-up for lead ${id}:`, err);
    return NextResponse.json(
      {
        code: 'UPSTREAM_FAILURE',
        message: err?.message || 'Failed to draft follow-up due to model error.',
      },
      { status: 500 }
    );
  }
}
