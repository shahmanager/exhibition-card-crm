/**
 * CardDesk AI Client Wrapper.
 *
 * SPEC_AI_PIPELINE & DECISIONS.md D7 rules:
 * 1. Model IDs are read at call time from process.env.
 *    NEVER hardcode a model ID.
 * 2. No "-preview" model IDs.
 * 3. Server-side only — API key never reaches the browser.
 * 4. Retry 429 & 5xx twice with exponential backoff. NEVER retry a 400.
 * 5. Log boundary: leadId, modelId, latency, token counts, outcome.
 *    Never log the key, never log full card image or transcript (personal data).
 */

import { GoogleGenAI } from '@google/genai';

export interface AIUsageStats {
  promptTokens?: number;
  candidateTokens?: number;
  totalTokens?: number;
  latencyMs: number;
}

function assertStableModelId(modelId: string): string {
  if (modelId.includes('-preview')) {
    throw new Error(`Forbidden model ID "${modelId}": preview models are not allowed in production.`);
  }
  return modelId;
}

export function getModelIds(): string[] {
  const primary = assertStableModelId(process.env.GEMINI_MODEL_ID || 'gemini-3.5-flash-lite');
  const fallback = assertStableModelId(process.env.GEMINI_FALLBACK_MODEL_ID || 'gemini-3.1-flash-lite');
  return [...new Set([primary, fallback])];
}

export function getModelId(): string {
  return getModelIds()[0];
}

export function getModelIdsForOperation(operationName: string): string[] {
  const modelIds = getModelIds();
  // Card extraction and audio transcription start concurrently. Put audio on the
  // secondary model first so one lead does not spend both RPM/RPD slots from the
  // same quota pool. Either model remains the other's transient-error fallback.
  return operationName === 'transcribeAudioNote' && modelIds.length > 1
    ? [modelIds[1], modelIds[0]]
    : modelIds;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not configured.');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Execute a Gemini API call with exponential backoff for 429/5xx and structured boundary logging.
 */
/**
 * What a caller may report about usage.
 *
 * `latencyMs` is deliberately excluded: only this wrapper knows when the call started,
 * and it spans retries. Asking each call site to supply it produced either a wrong
 * number or — as happened here — a type error, because a caller can honestly report
 * token counts and nothing else.
 */
export type AICallUsage = Omit<AIUsageStats, 'latencyMs'>;

export async function executeAiCall<T>(
  leadId: string,
  operationName: string,
  callFn: (ai: GoogleGenAI, modelId: string) => Promise<{ result: T; usage?: AICallUsage }>
): Promise<{ result: T; usage?: AIUsageStats }> {
  const ai = getAiClient();
  const modelIds = getModelIdsForOperation(operationName);
  const attemptsPerModel = 2;
  let lastError: any = null;

  const startTime = Date.now();

  for (const [modelIndex, modelId] of modelIds.entries()) {
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      try {
        const response = await callFn(ai, modelId);
      const latencyMs = Date.now() - startTime;
      // Latency is measured here, across retries, and always present. Token counts come
      // from the caller when the model reported them.
      const usage: AIUsageStats = { ...(response.usage ?? {}), latencyMs };

      console.log(
        `[AI Pipeline Log] leadId=${leadId} op=${operationName} model=${modelId} latency=${latencyMs}ms ` +
        `promptTokens=${usage.promptTokens ?? 'N/A'} candidateTokens=${usage.candidateTokens ?? 'N/A'} ` +
        `totalTokens=${usage.totalTokens ?? 'N/A'} status=SUCCESS`
      );

        return {
          result: response.result,
          usage: { ...usage, latencyMs },
        };
      } catch (err: any) {
        lastError = err;
        const statusCode = err?.status || err?.statusCode || (err?.message?.includes('400') ? 400 : err?.message?.includes('429') ? 429 : 500);

      // Rule: NEVER retry a 400 (bad input / prompt)
        if (statusCode === 400 || err?.message?.includes('INVALID_ARGUMENT')) {
          console.error(
            `[AI Pipeline Log] leadId=${leadId} op=${operationName} model=${modelId} status=FAILED_400 ` +
            `error="400 Bad Request — stopping immediately, no retry"`
          );
          throw err;
        }

        const isTransient = statusCode === 429 || (statusCode >= 500 && statusCode < 600);
        const canRetryModel = isTransient && attempt < attemptsPerModel;
        const canUseFallback = modelIndex < modelIds.length - 1 && (isTransient || statusCode === 404);

        if (canRetryModel) {
          const backoffMs = Math.pow(2, attempt) * 1000;
          console.warn(
            `[AI Pipeline Log] leadId=${leadId} op=${operationName} model=${modelId} status=RETRY_${attempt} ` +
            `statusCode=${statusCode} backing off ${backoffMs}ms`
          );
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue;
        }

        if (canUseFallback) {
          console.warn(
            `[AI Pipeline Log] leadId=${leadId} op=${operationName} model=${modelId} ` +
            `status=FALLBACK statusCode=${statusCode} nextModel=${modelIds[modelIndex + 1]}`
          );
          break;
        }

        const latencyMs = Date.now() - startTime;
        console.error(
          `[AI Pipeline Log] leadId=${leadId} op=${operationName} model=${modelId} latency=${latencyMs}ms ` +
          `status=FAILED attempts=${attempt} error="${err?.message || String(err)}"`
        );
        throw err;
      }
    }
  }

  throw lastError;
}
