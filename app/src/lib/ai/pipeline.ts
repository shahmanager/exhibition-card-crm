/**
 * Main AI Pipeline Execution Engine for CardDesk.
 *
 * SPEC_AI_PIPELINE Section 1 requirements:
 * Entry point: processLead(leadId) — called asynchronously by POST /api/process/[leadId].
 *
 * Flow:
 * 1. Load lead + assets
 * 2. Set PROCESSING state + increment attempts
 * 3. Concurrent Step A (extract card) and Step B (transcribe voice)
 * 4. Step C (structure conversation) using B transcript or typed note
 * 5. Denormalise into database columns (fullName, companyName, city, primaryPhone, primaryEmail, temperature, leadScore)
 * 6. Deterministic duplicate detection (matches 10-digit phone or lowercase email within org)
 * 7. Set needsReview = true if any confidence is LOW, extraction failed, or duplicate detected
 * 8. Set DONE or FAILED (partial success = DONE with insight: null; FAILED only if nothing usable produced)
 * 9. Store full upstream error text in processingError for Desk Mode inspection
 */

import { db } from '../db';
import { leads, leadAssets } from '../db/schema';
import { eq } from 'drizzle-orm';
import { CardExtraction, ConversationInsight, ProcessingStatus } from '@/types';
import { extractCardImage } from './card-extraction';
import { transcribeAudioNote, structureConversation } from './conversation';
import { detectDuplicateLead } from './duplicate';
import { forwardLeadToBop360 } from '../bop360/forward';
import { getObject } from '../storage';
import { readAfterWrite } from '../storage/read-after-write';

export interface ProcessLeadResult {
  success: boolean;
  status: ProcessingStatus;
  leadId: string;
  error?: string;
}

/**
 * Fetch raw binary buffer for a lead asset.
 * Reads only from the Worker's private media binding. User-supplied URLs are never
 * fetched: every capture must reference an organisation-owned signed upload key.
 */
async function fetchAssetBuffer(storageKey: string): Promise<Buffer | null> {
  try {
    const object = await readAfterWrite(() => getObject(storageKey));
    if (object) return object;

  } catch (err) {
    console.error(`[AI Pipeline] Failed to fetch asset buffer for key ${storageKey}:`, err);
  }
  return null;
}

/**
 * Main entry point: process a lead asynchronously.
 */
export async function processLead(leadId: string): Promise<ProcessLeadResult> {
  console.log(`[AI Pipeline] Starting processLead for leadId: ${leadId}`);

  // Step 1: Load lead from DB
  const [targetLead] = await db
    .select()
    .from(leads)
    .where(eq(leads.id, leadId));

  if (!targetLead) {
    return {
      success: false,
      status: 'FAILED',
      leadId,
      error: `Lead with ID ${leadId} not found in database.`,
    };
  }

  // Cap at 3 processing attempts
  if (targetLead.processingAttempts >= 3 && targetLead.processingStatus === 'FAILED') {
    console.warn(`[AI Pipeline] Lead ${leadId} has reached maximum processing attempts (3).`);
    return {
      success: false,
      status: 'FAILED',
      leadId,
      error: 'Maximum processing attempts (3) exceeded.',
    };
  }

  // Step 2: Set status to PROCESSING & increment attempts
  const currentAttempts = (targetLead.processingAttempts || 0) + 1;
  await db
    .update(leads)
    .set({
      processingStatus: 'PROCESSING',
      processingAttempts: currentAttempts,
      updatedAt: new Date(),
    })
    .where(eq(leads.id, leadId));

  let cardExtraction: CardExtraction | null = null;
  let voiceNoteTranscript: string | null = targetLead.noteTranscript || null;
  let voiceNoteTranscriptEn: string | null = targetLead.noteTranscriptEn || null;
  let voiceNoteLanguage: string | null = targetLead.noteLanguage || null;
  let conversationInsight: ConversationInsight | null = null;
  let extractionError: string | null = null;

  try {
    // Load associated assets
    const assets = await db
      .select()
      .from(leadAssets)
      .where(eq(leadAssets.leadId, leadId));

    const cardAsset = assets.find((a) => a.kind === 'CARD_IMAGE');
    const voiceAsset = assets.find((a) => a.kind === 'VOICE_NOTE');

    // Step A & B: card extraction and voice transcription run concurrently — they are
    // independent, and serialising them roughly doubles the time a lead sits PENDING.
    //
    // Each task RETURNS its result rather than assigning to a variable in the enclosing
    // scope. That is not a style preference: TypeScript's control-flow analysis cannot
    // see assignments made inside a closure, so `let x: T | null = null` stays narrowed
    // to `null` after the await, and every later `x?.field` fails to compile as
    // `Property 'field' does not exist on type 'never'`. Returning the value keeps the
    // type honest and removes eleven build errors.

    type VoiceResult = {
      noteTranscript: string | null;
      noteLanguage: string | null;
      noteTranscriptEn: string | null;
    };

    const cardTask: Promise<CardExtraction | null> = cardAsset
      ? (async () => {
          try {
            const imageBuffer = await fetchAssetBuffer(cardAsset.storageKey);
            if (!imageBuffer) {
              console.warn(`[AI Pipeline] Card image buffer empty or unreachable for lead ${leadId}`);
              return null;
            }
            return await extractCardImage(leadId, imageBuffer, cardAsset.mimeType);
          } catch (err: any) {
            console.error(`[AI Pipeline] Card extraction failed for lead ${leadId}:`, err);
            extractionError = `Card extraction error: ${err?.message || String(err)}`;
            return null;
          }
        })()
      : Promise.resolve(null);

    const voiceTask: Promise<VoiceResult | null> = voiceAsset
      ? (async () => {
          try {
            const audioBuffer = await fetchAssetBuffer(voiceAsset.storageKey);
            if (!audioBuffer) return null;
            return await transcribeAudioNote(leadId, audioBuffer, voiceAsset.mimeType);
          } catch (err: any) {
            console.error(`[AI Pipeline] Voice note transcription failed for lead ${leadId}:`, err);
            return null;
          }
        })()
      : Promise.resolve(null);

    // Both tasks already swallow their own errors and resolve to null, so this settles
    // rather than rejects. Kept as allSettled anyway: a future task that forgets to
    // catch must not abort the other one and lose a transcription we already paid for.
    const [cardSettled, voiceSettled] = await Promise.allSettled([cardTask, voiceTask]);

    cardExtraction = cardSettled.status === 'fulfilled' ? cardSettled.value : null;

    if (voiceSettled.status === 'fulfilled' && voiceSettled.value) {
      voiceNoteTranscript = voiceSettled.value.noteTranscript;
      voiceNoteLanguage = voiceSettled.value.noteLanguage;
      voiceNoteTranscriptEn = voiceSettled.value.noteTranscriptEn;
    }

    // Step C: Conversation Structuring. A collector may write the requirement below
    // the visiting card instead of recording audio, so both sources are first-class
    // sales evidence and are labelled before being combined.
    const evidenceParts: string[] = [];
    const spokenOrTypedNote = voiceNoteTranscriptEn || voiceNoteTranscript || targetLead.noteTranscript;
    if (spokenOrTypedNote?.trim()) {
      evidenceParts.push(`VOICE NOTE / COLLECTOR NOTE:\n${spokenOrTypedNote.trim()}`);
    }
    const writtenNotes = cardExtraction?.writtenNotes ?? [];
    if (writtenNotes.length) {
      evidenceParts.push(`WRITTEN NOTE ON PHOTO:\n${writtenNotes.join('\n')}`);
    }
    const effectiveNoteEn = evidenceParts.join('\n\n') || null;
    if (effectiveNoteEn || voiceAsset) {
      try {
        conversationInsight = await structureConversation(leadId, effectiveNoteEn, {
          companyName: cardExtraction?.companyName,
          jobTitle: cardExtraction?.jobTitle,
        });
      } catch (err: any) {
        console.error(`[AI Pipeline] Conversation structuring failed for lead ${leadId}:`, err);
      }
    }

    // Step D: Deterministic Duplicate Detection
    const phonesToMatch = cardExtraction?.phones || (targetLead.primaryPhone ? [targetLead.primaryPhone] : []);
    const emailsToMatch = cardExtraction?.emails || (targetLead.primaryEmail ? [targetLead.primaryEmail] : []);
    const duplicateResult = await detectDuplicateLead(
      targetLead.orgId,
      leadId,
      phonesToMatch,
      emailsToMatch
    );

    // Evaluate needsReview: true if extraction failed, confidence is LOW, or duplicate detected
    let needsReview = false;
    if (!cardExtraction) {
      needsReview = true;
    } else if (cardExtraction.fieldConfidence) {
      const confValues = Object.values(cardExtraction.fieldConfidence);
      if (confValues.includes('LOW')) {
        needsReview = true;
      }
    }
    if (duplicateResult.isDuplicate) {
      needsReview = true;
    }

    // Evaluate final status: Partial success is success (DONE).
    // FAILED only if both card extraction AND conversation insight yielded nothing usable.
    const isUsable = Boolean(cardExtraction || conversationInsight);
    const finalStatus: ProcessingStatus = isUsable ? 'DONE' : 'FAILED';
    const finalError = isUsable ? null : (extractionError || 'AI processing produced no usable output.');

    // Denormalise into DB columns
    await db
      .update(leads)
      .set({
        noteTranscript: voiceNoteTranscript,
        noteLanguage: voiceNoteLanguage,
        noteTranscriptEn: voiceNoteTranscriptEn,
        extraction: cardExtraction,
        insight: conversationInsight,

        // Denormalised columns for list sorting and search
        fullName: cardExtraction?.fullName || targetLead.fullName || null,
        companyName: cardExtraction?.companyName || targetLead.companyName || null,
        city: cardExtraction?.city || targetLead.city || null,
        primaryPhone: cardExtraction?.phones?.[0] || targetLead.primaryPhone || null,
        primaryEmail: cardExtraction?.emails?.[0] || targetLead.primaryEmail || null,
        temperature: conversationInsight?.temperature || null,
        leadScore: conversationInsight?.leadScore ?? null,

        processingStatus: finalStatus,
        processingError: finalError,
        processedAt: new Date(),
        needsReview,
        duplicateOfLeadId: duplicateResult.duplicateOfLeadId,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, leadId));

    console.log(
      `[AI Pipeline] Completed lead ${leadId}: status=${finalStatus} needsReview=${needsReview} ` +
      `duplicate=${duplicateResult.isDuplicate ? duplicateResult.duplicateOfLeadId : 'none'}`
    );

    if (isUsable) {
      // Bridge forward, never processing: a BOP360 outage must not flip a
      // DONE lead to FAILED. Failures land in bop360_sync as FAILED with a
      // retryable reason; the bop360-retry route reuses the same function.
      try {
        const forwarded = await forwardLeadToBop360(leadId);
        if (!forwarded.ok && !forwarded.skipped) {
          console.error(`[AI Pipeline] BOP360 forward failed for lead ${leadId}: ${forwarded.error}`);
        }
      } catch (forwardErr) {
        console.error(`[AI Pipeline] BOP360 forward threw for lead ${leadId}:`, forwardErr);
      }
    }

    return {
      success: isUsable,
      status: finalStatus,
      leadId,
      error: finalError || undefined,
    };
  } catch (fatalErr: any) {
    const errorMsg = fatalErr?.message || String(fatalErr);
    console.error(`[AI Pipeline] Fatal pipeline error for lead ${leadId}:`, fatalErr);

    await db
      .update(leads)
      .set({
        processingStatus: 'FAILED',
        processingError: errorMsg,
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(leads.id, leadId));

    return {
      success: false,
      status: 'FAILED',
      leadId,
      error: errorMsg,
    };
  }
}
