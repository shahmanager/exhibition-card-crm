/**
 * Turning a recorded call into text, and text into something a salesperson can act on.
 *
 * Two steps, kept separate because they fail differently and are worth different things.
 * The transcript is close to raw evidence — a faithful record of what was said, in the
 * language it was said in — and it is stored immutably alongside the audio (invariant
 * I2). The summary is interpretation: useful, and never the thing anyone reconciles
 * against.
 *
 * What the model is allowed to produce here is deliberately bounded. It may summarise,
 * translate, and say what was promised. It may NOT produce a figure that appears anywhere
 * as a number in the product — no order values, no quantities, no dates parsed into
 * fields (invariant I1). A price mentioned on a call stays inside the prose where a
 * person reads it in context, and reaches a numeric field only when someone types it
 * into an order.
 *
 * Failure is expected and survivable: the interaction row already exists with its date,
 * number and duration before any of this runs, so a model outage costs the transcript,
 * never the record of the call.
 */

import { eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { interactions } from '@/lib/db/commercial';
import { getObject } from '@/lib/storage/r2';
import { executeAiCall } from '@/lib/ai/client';

export interface CallReading {
  transcript: string;
  language: string;
  transcriptEn: string;
  summary: string;
}

/** How long a recording may be before it is refused rather than silently truncated. */
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

/**
 * Transcribe and summarise one interaction's audio.
 *
 * Failure modes, each recorded on the row so the screen can say which happened:
 *   - no audio on this interaction  → returns null, status DONE (nothing to do)
 *   - the object is missing from storage → status FAILED, "the recording could not be read"
 *   - the model errors or times out → status FAILED with the reason, retryable
 *
 * Sets PROCESSING first so a second worker picking up the same row does not pay for the
 * same call twice.
 */
export async function transcribeInteraction(interactionId: string): Promise<CallReading | null> {
  const [row] = await db.select().from(interactions).where(eq(interactions.id, interactionId)).limit(1);
  if (!row) throw new Error(`No interaction ${interactionId}`);
  if (!row.mediaKey) {
    await db.update(interactions)
      .set({ processingStatus: 'DONE', updatedAt: new Date() })
      .where(eq(interactions.id, interactionId));
    return null;
  }

  await db.update(interactions)
    .set({ processingStatus: 'PROCESSING', processingError: null, updatedAt: new Date() })
    .where(eq(interactions.id, interactionId));

  try {
    const audio = await getObject(row.mediaKey);
    if (!audio) throw new Error('The recording could not be read from storage.');
    if (audio.byteLength > MAX_AUDIO_BYTES) {
      throw new Error('That recording is too long to transcribe in one piece.');
    }

    const reading = await readCall(interactionId, audio, row.mediaMime ?? 'audio/mpeg');

    await db.update(interactions).set({
      transcript: reading.transcript,
      transcriptLanguage: reading.language,
      transcriptEn: reading.transcriptEn,
      summary: reading.summary,
      processingStatus: 'DONE',
      processingError: null,
      updatedAt: new Date(),
    }).where(eq(interactions.id, interactionId));

    return reading;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcription failed.';
    console.error('[interactions] transcription failed', { interactionId, error: message });
    await db.update(interactions).set({
      processingStatus: 'FAILED',
      // The reason is stored and shown. "Processing failed" with no reason is the
      // masked-error pattern this codebase has already paid for.
      processingError: message.slice(0, 300),
      updatedAt: new Date(),
    }).where(eq(interactions.id, interactionId));
    throw err;
  }
}

const PROMPT =
  'This is a recorded business phone call between a supplier of industrial batch-coding ' +
  'printers and ink cartridges, and their customer or dealer in India. It may be in ' +
  'Hindi, Marathi, Gujarati, English or a mixture of them.\n\n' +
  'Return JSON with exactly these fields:\n' +
  '  "transcript"   — verbatim, in the language and script actually spoken. Do not tidy ' +
  'the grammar and do not translate.\n' +
  '  "language"     — BCP-47 code of the dominant language, e.g. hi-IN, mr-IN, en-IN.\n' +
  '  "transcriptEn" — a faithful English translation.\n' +
  '  "summary"      — at most three sentences covering what the customer wanted, what ' +
  'was agreed, and anything either side promised to do next.\n\n' +
  'Do not state any figure you did not clearly hear. If a quantity, price or date was ' +
  'unclear, say it was unclear rather than choosing a number.';

/**
 * The model call itself.
 *
 * `executeAiCall` carries the retry, model fallback and usage accounting that the rest
 * of the AI layer uses; going around it would give this path different reliability
 * behaviour from every other model call in the product.
 */
async function readCall(interactionId: string, audio: Buffer, mimeType: string): Promise<CallReading> {
  const { result } = await executeAiCall<CallReading>(
    interactionId,
    'transcribeCall',
    async (ai, modelId) => {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: audio.toString('base64') } },
            { text: PROMPT },
          ],
        }],
        config: { responseMimeType: 'application/json', temperature: 0.1 },
      });

      const raw = response.text || '';
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        // A model that returns prose instead of JSON has still produced a transcript.
        // Keeping it verbatim is better than discarding the whole call.
        parsed = { transcript: raw, language: 'en-IN', transcriptEn: raw, summary: '' };
      }

      const text = (key: string, fallback = '') =>
        typeof parsed[key] === 'string' ? (parsed[key] as string) : fallback;

      const usage = response.usageMetadata
        ? {
            promptTokens: response.usageMetadata.promptTokenCount || 0,
            candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
            totalTokens: response.usageMetadata.totalTokenCount || 0,
          }
        : { promptTokens: 0, candidateTokens: 0, totalTokens: 0 };

      const transcript = text('transcript', raw);
      return {
        result: {
          transcript,
          language: text('language', 'en-IN'),
          transcriptEn: text('transcriptEn', transcript),
          summary: text('summary'),
        },
        usage: { ...usage, latencyMs: 0 },
      };
    },
  );

  return result;
}
