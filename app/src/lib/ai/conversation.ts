/**
 * Voice Note Transcription & Conversation Structuring Module.
 *
 * SPEC_AI_PIPELINE Section 3 rules:
 * - Transcribes raw audio using Gemini direct audio input (or falls back gracefully if unsupported).
 * - Expects Hinglish, Hindi, Marathi, Gujarati, English code-mixing.
 * - Produces ConversationInsight shape strictly via JSON schema mode.
 * - Buying-intent scoring: temperature ('HOT' | 'WARM' | 'COLD') & leadScore (0-100) MUST come from
 *   buying signals in the note (stated quantity, timeline, request for quote, budget).
 *   NEVER score high based on job title alone (a CEO wandering past is COLD).
 * - scoreReason MUST quote the actual words spoken.
 * - Empty note -> temperature: COLD, leadScore: 0, summary: "No conversation notes captured."
 */

import { GoogleGenAI, Type } from '@google/genai';
import { ConversationInsight, SalesIntent, Temperature } from '@/types';
import { executeAiCall } from './client';

export interface VoiceTranscriptionResult {
  noteTranscript: string;
  noteLanguage: string;
  noteTranscriptEn: string;
}

export const CONVERSATION_INSIGHT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intentType: {
      type: Type.STRING,
      enum: ['CONFIRMED_ORDER', 'SOFT_ORDER', 'HOT_ENQUIRY', 'ENQUIRY', 'GENERAL_INTEREST', 'NO_CLEAR_INTENT'],
      description: 'Commercial commitment class. Keep confirmed/soft orders separate from quote requests and simpler enquiries',
    },
    intentEvidence: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Exact phrases from voice, typed, or written-photo notes that prove the selected intentType',
    },
    interestedIn: { type: Type.STRING, nullable: true, description: 'Products, services or units visitor inquired about' },
    requirements: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Exact product, model, dimension, specification, application, compatibility, or service requirements explicitly stated',
    },
    quantities: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Every explicit quantity, pack size, dimension, order volume, or frequency mentioned; empty if none was stated',
    },
    commercialSignals: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Explicit quote, price, order, repeat purchase, budget, delivery, or procurement signals',
    },
    constraints: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Technical constraints, pain points, objections, incumbent supplier problems, deadlines, or approval dependencies',
    },
    commitments: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Who agreed or promised to do what, preserving ownership and timing; empty if nothing was agreed',
    },
    followUpQuestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Specific unanswered questions the salesperson should ask next; phrase as questions and never as known facts',
    },
    painPoint: { type: Type.STRING, nullable: true, description: 'Problems, challenges, or current supplier issues mentioned' },
    budgetSignal: { type: Type.STRING, nullable: true, description: 'Budget, pricing, or price-range mentioned' },
    timeline: { type: Type.STRING, nullable: true, description: 'Required delivery timeframe or deadline (e.g., by Diwali, next month)' },
    nextAction: { type: Type.STRING, nullable: true, description: 'Requested follow-up (e.g., send quotation, call back tomorrow)' },
    temperature: {
      type: Type.STRING,
      enum: ['HOT', 'WARM', 'COLD'],
      description: 'HOT = explicit buying request/quantity/quote ask. WARM = general interest/questions. COLD = no intent or vague interaction',
    },
    leadScore: {
      type: Type.INTEGER,
      description: '0 to 100 integer score strictly derived from buying intent signals in the note. 80-100 for immediate quote/order needs',
    },
    scoreReason: {
      type: Type.STRING,
      description: 'Single line explaining score, MUST quote the exact verbatim words from the conversation that drove the score',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Short relevant tags (e.g. "quote-requested", "bulk-order", "diwali-deadline")',
    },
    summary: {
      type: Type.STRING,
      description: 'A precise CRM meeting brief in 2-4 short sentences preserving exact products/specifications, quantities, commercial intent, constraints, timing, and agreed follow-up. Never invent missing facts',
    },
  },
  required: ['intentType', 'intentEvidence', 'requirements', 'quantities', 'commercialSignals', 'constraints', 'commitments', 'followUpQuestions', 'temperature', 'leadScore', 'scoreReason', 'tags', 'summary'],
};

const INSIGHT_SYSTEM_INSTRUCTION = `
You are a CRM Conversation Analysis Expert for Indian B2B Exhibitions.
Analyze the provided conversation transcript/notes along with visitor context (company, job title).

CRITICAL BUYING INTENT RULES:
1. TEMPERATURE & LEAD SCORE MUST COME STRICTLY FROM BUYING INTENT SIGNALS IN THE NOTE:
   - Specific quantity asked (e.g., 200 units, 500 pieces) -> HIGH INTENT / HOT (80-100 score).
   - Stated deadline/timeline (e.g., by Diwali, by month end) -> HIGH INTENT.
   - Explicit request for quote/pricing/demo -> HIGH INTENT.
   - General inquiry with no timeline or quantity -> WARM (40-70 score).
   - Casual greeting, no specific interest, or brief hello -> COLD (0-30 score).
2. DO NOT SCORE BASED ON JOB TITLE: A CEO or Managing Director who simply handed over a card without expressed interest is COLD. Intent is in what they SAID, not their title.
3. SCORE REASON MUST QUOTE VERBATIM WORDS: Quote the visitor's actual words in scoreReason (e.g., Visitor asked for "quote for 200 units by Diwali").
4. MEETING BRIEF: Produce a precise CRM meeting brief, not a generic transcript summary. Preserve exact product names, dimensions/specifications, quantities, commercial intent, constraints, timing, and who committed to each next step. Use 2-4 short sentences. Never invent an unstated fact.
5. STRUCTURED DETAILS: Put each explicitly spoken requirement, quantity/specification, commercial signal, constraint, and commitment in its matching array. Keep arrays empty when the note does not contain that information.
6. FOLLOW-UP QUESTIONS: Identify the specific missing facts needed to progress the sale (for example quantity, application, deadline, delivery location, or budget). Phrase these as questions, never as facts the visitor already supplied.
7. INTENT CLASSIFICATION — choose exactly one and do not overstate commitment:
   - CONFIRMED_ORDER: The visitor explicitly placed/confirmed an order, supplied a purchase order, or clearly committed to buy. A request for price is not a confirmed order.
   - SOFT_ORDER: The visitor clearly wants to purchase a specific product, usually with quantity, application, or timeline, but the order is not yet confirmed and no purchase order was supplied.
   - HOT_ENQUIRY: The visitor explicitly requested a quote, price, sample, demo, availability, or urgent follow-up, without committing to purchase.
   - ENQUIRY: A specific product, specification, application, or problem was discussed, but no strong commercial action was requested.
   - GENERAL_INTEREST: Only broad interest, catalogue/brochure collection, or a vague future possibility was expressed.
   - NO_CLEAR_INTENT: No usable sales need or interest was captured.
8. INTENT EVIDENCE: Copy the shortest exact phrases that prove the classification into "intentEvidence". Written notes labelled WRITTEN NOTE ON PHOTO are valid evidence and must be treated with the same importance as a voice note. Never invent evidence.
`;

const SALES_INTENTS = new Set<SalesIntent>([
  'CONFIRMED_ORDER',
  'SOFT_ORDER',
  'HOT_ENQUIRY',
  'ENQUIRY',
  'GENERAL_INTEREST',
  'NO_CLEAR_INTENT',
]);

/**
 * Transcribe raw audio buffer (WAV, MP3, MP4, WebM) using Gemini audio capabilities.
 */
export async function transcribeAudioNote(
  leadId: string,
  audioBuffer: Buffer,
  mimeType = 'audio/webm'
): Promise<VoiceTranscriptionResult> {
  const base64Audio = audioBuffer.toString('base64');

  const { result } = await executeAiCall<VoiceTranscriptionResult>(
    leadId,
    'transcribeAudioNote',
    async (ai, modelId) => {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              {
                text:
                  'Transcribe this voice note captured at a trade show booth. ' +
                  'It may contain code-mixed Hinglish, Hindi, Marathi, Gujarati, or English. ' +
                  'Return JSON with fields: "noteTranscript" (verbatim in original spoken language/script), ' +
                  '"noteLanguage" (BCP-47 code e.g. hi-IN, en-IN, mr-IN, gu-IN), and "noteTranscriptEn" (accurate English translation).',
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const rawText = response.text || '';
      let parsed: any = {};
      try {
        parsed = JSON.parse(rawText);
      } catch (_e) {
        parsed = {
          noteTranscript: rawText,
          noteLanguage: 'en-IN',
          noteTranscriptEn: rawText,
        };
      }

      const usageStats = response.usageMetadata
        ? {
            promptTokens: response.usageMetadata.promptTokenCount || 0,
            candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
            totalTokens: response.usageMetadata.totalTokenCount || 0,
          }
        : { promptTokens: 0, candidateTokens: 0, totalTokens: 0 };

      return {
        result: {
          noteTranscript: parsed.noteTranscript || rawText,
          noteLanguage: parsed.noteLanguage || 'en-IN',
          noteTranscriptEn: parsed.noteTranscriptEn || parsed.noteTranscript || rawText,
        },
        usage: { ...usageStats, latencyMs: 0 },
      };
    }
  );

  return result;
}

/**
 * Structure conversation transcript into ConversationInsight.
 */
export async function structureConversation(
  leadId: string,
  noteTextEn: string | null,
  context?: { companyName?: string | null; jobTitle?: string | null }
): Promise<ConversationInsight | null> {
  if (!noteTextEn || !noteTextEn.trim()) {
    return {
      intentType: 'NO_CLEAR_INTENT',
      intentEvidence: [],
      interestedIn: null,
      requirements: [],
      quantities: [],
      commercialSignals: [],
      constraints: [],
      commitments: [],
      followUpQuestions: [],
      painPoint: null,
      budgetSignal: null,
      timeline: null,
      nextAction: null,
      temperature: 'COLD' as Temperature,
      leadScore: 0,
      scoreReason: 'No conversation notes captured.',
      tags: [],
      summary: 'No conversation notes captured.',
    };
  }

  const { result } = await executeAiCall<ConversationInsight>(
    leadId,
    'structureConversation',
    async (ai, modelId) => {
      let prompt = `Analyze this conversation note: "${noteTextEn.trim()}".`;
      if (context?.companyName || context?.jobTitle) {
        prompt += ` Visitor context: Company="${context.companyName || 'Unknown'}", Title="${context.jobTitle || 'Unknown'}".`;
      }

      let parseAttempt = 0;
      let usageStats = { promptTokens: 0, candidateTokens: 0, totalTokens: 0 };

      while (parseAttempt < 2) {
        parseAttempt++;
        const response = await ai.models.generateContent({
          model: modelId,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            systemInstruction: INSIGHT_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: CONVERSATION_INSIGHT_SCHEMA,
            temperature: 0.2,
          },
        });

        if (response.usageMetadata) {
          usageStats = {
            promptTokens: response.usageMetadata.promptTokenCount || 0,
            candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
            totalTokens: response.usageMetadata.totalTokenCount || 0,
          };
        }

        const rawText = response.text || '';
        try {
          const parsed = JSON.parse(rawText) as ConversationInsight;
          const score = Math.max(0, Math.min(100, Number(parsed.leadScore) || 0));
          const temp: Temperature =
            parsed.temperature === 'HOT' || parsed.temperature === 'WARM' || parsed.temperature === 'COLD'
              ? parsed.temperature
              : score >= 75
              ? 'HOT'
              : score >= 40
              ? 'WARM'
              : 'COLD';

          const insightResult: ConversationInsight = {
            intentType: SALES_INTENTS.has(parsed.intentType as SalesIntent)
              ? parsed.intentType as SalesIntent
              : 'NO_CLEAR_INTENT',
            intentEvidence: Array.isArray(parsed.intentEvidence)
              ? parsed.intentEvidence.map((item) => item.trim()).filter(Boolean)
              : [],
            interestedIn: parsed.interestedIn?.trim() || null,
            requirements: Array.isArray(parsed.requirements) ? parsed.requirements.map((item) => item.trim()).filter(Boolean) : [],
            quantities: Array.isArray(parsed.quantities) ? parsed.quantities.map((item) => item.trim()).filter(Boolean) : [],
            commercialSignals: Array.isArray(parsed.commercialSignals) ? parsed.commercialSignals.map((item) => item.trim()).filter(Boolean) : [],
            constraints: Array.isArray(parsed.constraints) ? parsed.constraints.map((item) => item.trim()).filter(Boolean) : [],
            commitments: Array.isArray(parsed.commitments) ? parsed.commitments.map((item) => item.trim()).filter(Boolean) : [],
            followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions.map((item) => item.trim()).filter(Boolean) : [],
            painPoint: parsed.painPoint?.trim() || null,
            budgetSignal: parsed.budgetSignal?.trim() || null,
            timeline: parsed.timeline?.trim() || null,
            nextAction: parsed.nextAction?.trim() || null,
            temperature: temp,
            leadScore: score,
            scoreReason: parsed.scoreReason?.trim() || `Scored ${score} based on note content`,
            tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => t.trim()) : [],
            summary: parsed.summary?.trim() || 'Conversation note processed.',
          };

          return { result: insightResult, usage: { ...usageStats, latencyMs: 0 } };
        } catch (jsonErr: any) {
          if (parseAttempt === 1) {
            prompt += `\n\nPREVIOUS RESPONSE COULD NOT BE PARSED AS JSON: ${jsonErr.message}. Ensure valid JSON matching schema.`;
          } else {
            throw new Error(`Failed to parse ConversationInsight JSON after retry: ${jsonErr.message}`);
          }
        }
      }

      throw new Error('Conversation structuring failed after max attempts.');
    }
  );

  return result;
}
