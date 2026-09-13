/**
 * Taking a conversation into the system: record it, match it, transcribe it.
 *
 * The order matters and is not the obvious one. The interaction row is written *first*,
 * before any transcription is attempted, because the recording is evidence and the
 * transcript is an interpretation of it (invariant I2). If Gemini is down, the model is
 * rate-limited, or the audio is unreadable, the call must still exist on the customer's
 * record with its date, its number and its duration — all of which are facts. A pipeline
 * that transcribes first and saves afterwards loses the whole conversation whenever the
 * interpretation step fails, which is exactly when you would want the record.
 *
 * Idempotency comes from `(orgId, sourceSystem, externalRef)`, which the schema already
 * enforces with a unique index. A Drive folder poll that redelivers the same file — and
 * it will, on every restart — produces one interaction, not one per poll.
 */

import { and, eq, isNotNull } from 'drizzle-orm';

import { db } from '@/lib/db';
import { interactions, parties, partyChannels } from '@/lib/db/commercial';
import { leads } from '@/lib/db/schema';
import { parseIndianPhone } from '@/lib/import/fields';
import { matchInteraction, type MatchDecision } from './match';

export interface IngestInput {
  channel: 'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING' | 'EXHIBITION' | 'NOTE';
  direction?: 'INBOUND' | 'OUTBOUND' | 'UNKNOWN';
  /** When the conversation happened, not when it was uploaded. */
  occurredAt: Date;
  durationSeconds?: number | null;
  /** The other party's number or address, as the source system wrote it. */
  peerValue?: string | null;
  mediaKey?: string | null;
  mediaMime?: string | null;
  /** A transcript the source already has. Skips our own transcription when present. */
  transcript?: string | null;
  sourceSystem: string;
  /** The source's own id for this item. Required — without it nothing can deduplicate. */
  externalRef: string;
}

export interface IngestResult {
  id: string;
  created: boolean;
  match: MatchDecision;
}

/**
 * The org's contact index, loaded once per batch rather than per item.
 *
 * A folder poll delivering forty recordings would otherwise run forty identical pairs of
 * queries. Callers ingesting a batch should build this once and pass it in.
 */
export async function loadContactIndex(orgId: string) {
  const [channelRows, leadRows] = await Promise.all([
    db
      .select({ partyId: partyChannels.partyId, partyName: parties.name, valueNorm: partyChannels.valueNorm })
      .from(partyChannels)
      .innerJoin(parties, eq(partyChannels.partyId, parties.id))
      .where(and(eq(partyChannels.orgId, orgId), eq(partyChannels.kind, 'PHONE'))),
    db
      .select({ leadId: leads.id, leadName: leads.fullName, companyName: leads.companyName, phone: leads.primaryPhone })
      .from(leads)
      .where(and(eq(leads.orgId, orgId), isNotNull(leads.primaryPhone))),
  ]);

  return {
    channels: channelRows.filter((c) => c.valueNorm).map((c) => ({
      partyId: c.partyId, partyName: c.partyName, valueNorm: c.valueNorm as string,
    })),
    leads: leadRows
      .map((l) => {
        const parsed = parseIndianPhone(l.phone ?? '');
        return parsed.ok
          ? { leadId: l.leadId, leadName: l.leadName, companyName: l.companyName, phoneNorm: parsed.value }
          : null;
      })
      .filter((l): l is NonNullable<typeof l> => l !== null),
  };
}

export type ContactIndex = Awaited<ReturnType<typeof loadContactIndex>>;

/**
 * Record one conversation.
 *
 * Returns `created: false` when this item was already ingested, without touching the
 * existing row: a redelivery must not overwrite a match a person has since corrected by
 * hand.
 */
export async function ingestInteraction(
  orgId: string,
  input: IngestInput,
  index: ContactIndex,
): Promise<IngestResult> {
  const [existing] = await db
    .select({ id: interactions.id, partyId: interactions.partyId, matchStatus: interactions.matchStatus })
    .from(interactions)
    .where(and(
      eq(interactions.orgId, orgId),
      eq(interactions.sourceSystem, input.sourceSystem),
      eq(interactions.externalRef, input.externalRef),
    ))
    .limit(1);

  if (existing) {
    return {
      id: existing.id,
      created: false,
      match: {
        status: existing.matchStatus === 'MANUAL' ? 'MATCHED' : (existing.matchStatus as MatchDecision['status']),
        partyId: existing.partyId,
        candidates: [],
        explanation: 'This conversation was already on file; nothing was changed.',
      },
    };
  }

  // The number is normalised before matching, never after. A raw call-log string and a
  // stored E.164 differ by punctuation alone, and comparing them unnormalised is how a
  // known customer's call ends up in the unmatched queue.
  const parsed = input.peerValue ? parseIndianPhone(input.peerValue) : null;
  const peerValueNorm = parsed?.ok ? parsed.value : null;

  const decision = matchInteraction(peerValueNorm, index.channels, index.leads);

  const [created] = await db.insert(interactions).values({
    orgId,
    partyId: decision.status === 'MATCHED' ? decision.partyId : null,
    channel: input.channel,
    direction: input.direction ?? 'UNKNOWN',
    occurredAt: input.occurredAt,
    durationSeconds: input.durationSeconds ?? null,
    peerValue: input.peerValue ?? null,
    peerValueNorm,
    mediaKey: input.mediaKey ?? null,
    mediaMime: input.mediaMime ?? null,
    transcript: input.transcript ?? null,
    matchStatus: decision.status,
    // A conversation that arrived with its own transcript needs nothing from us; one
    // with audio is PENDING until transcription runs; one with neither is DONE because
    // there is nothing left to do to it.
    processingStatus: input.transcript ? 'DONE' : input.mediaKey ? 'PENDING' : 'DONE',
    sourceSystem: input.sourceSystem,
    externalRef: input.externalRef,
  }).returning({ id: interactions.id });

  console.info('[interactions] ingested', {
    orgId, id: created.id, channel: input.channel, match: decision.status,
  });

  return { id: created.id, created: true, match: decision };
}

/**
 * Attach a conversation to a customer by hand, and remember the number.
 *
 * The remembering is the point, and it is why this is not a one-line UPDATE. When a
 * person resolves an unmatched call, the reason it was unmatched is that the number was
 * not on anyone's record — so recording the answer without recording the number would
 * ask them the same question again after the next call, for ever. Adding the number to
 * the customer means the queue shrinks as it is worked, rather than refilling.
 *
 * `matchStatus` becomes MANUAL rather than MATCHED so the distinction survives: later
 * analysis can tell what the system worked out from what a person corrected, which is
 * the only way to know whether the matcher is any good.
 */
export async function attachInteraction(
  orgId: string,
  interactionId: string,
  partyId: string,
): Promise<{ ok: true; remembered: boolean } | { ok: false; reason: string }> {
  const [interaction] = await db
    .select()
    .from(interactions)
    .where(and(eq(interactions.orgId, orgId), eq(interactions.id, interactionId)))
    .limit(1);
  if (!interaction) return { ok: false, reason: 'That conversation is not on file.' };

  const [party] = await db
    .select({ id: parties.id })
    .from(parties)
    .where(and(eq(parties.orgId, orgId), eq(parties.id, partyId)))
    .limit(1);
  if (!party) return { ok: false, reason: 'That customer is not in your list.' };

  await db
    .update(interactions)
    .set({ partyId, matchStatus: 'MANUAL', updatedAt: new Date() })
    .where(eq(interactions.id, interactionId));

  let remembered = false;
  if (interaction.peerValueNorm) {
    const [already] = await db
      .select({ id: partyChannels.id })
      .from(partyChannels)
      .where(and(eq(partyChannels.partyId, partyId), eq(partyChannels.valueNorm, interaction.peerValueNorm)))
      .limit(1);
    if (!already) {
      await db.insert(partyChannels).values({
        orgId,
        partyId,
        kind: 'PHONE',
        value: interaction.peerValue ?? interaction.peerValueNorm,
        valueNorm: interaction.peerValueNorm,
        isPrimary: false,
      });
      remembered = true;
    }
  }

  console.info('[interactions] attached by hand', { orgId, interactionId, partyId, remembered });
  return { ok: true, remembered };
}
