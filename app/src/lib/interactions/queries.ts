/**
 * Reads over conversations.
 *
 * Two questions this answers, and they are different screens: "what was said to this
 * customer" (the record) and "which conversations does nobody own yet" (the queue).
 *
 * Tenancy: every query is constrained by the session's `orgId`.
 */

import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/lib/db';
import { interactions, parties, partyChannels } from '@/lib/db/commercial';
import { matchInteraction, type MatchCandidate } from './match';

export interface ConversationRow {
  id: string;
  channel: string;
  direction: string | null;
  occurredAt: Date;
  durationSeconds: number | null;
  peerValue: string | null;
  peerValueNorm: string | null;
  transcript: string | null;
  transcriptEn: string | null;
  summary: string | null;
  matchStatus: string;
  processingStatus: string;
  processingError: string | null;
  partyId: string | null;
  partyName: string | null;
  hasAudio: boolean;
}

/** Every conversation on one customer's record, newest first. */
export async function listForParty(orgId: string, partyId: string, limit = 50): Promise<ConversationRow[]> {
  const rows = await db
    .select()
    .from(interactions)
    .where(and(eq(interactions.orgId, orgId), eq(interactions.partyId, partyId)))
    .orderBy(desc(interactions.occurredAt))
    .limit(limit);

  return rows.map((r) => ({ ...shape(r), partyName: null }));
}

export interface UnresolvedConversation extends ConversationRow {
  candidates: MatchCandidate[];
  explanation: string;
}

/**
 * The queue: conversations that could not be filed automatically.
 *
 * Candidates are recomputed on read rather than stored at ingest. The customer book
 * changes — a number gets added, a customer is created by an import — and a queue that
 * shows the candidates as they looked three weeks ago sends someone to resolve by hand
 * a call that would now match on its own.
 */
export async function listUnresolved(orgId: string, limit = 100): Promise<UnresolvedConversation[]> {
  const rows = await db
    .select()
    .from(interactions)
    .where(and(
      eq(interactions.orgId, orgId),
      inArray(interactions.matchStatus, ['UNMATCHED', 'AMBIGUOUS']),
    ))
    .orderBy(desc(interactions.occurredAt))
    .limit(limit);

  if (rows.length === 0) return [];

  const channels = (await db
    .select({ partyId: partyChannels.partyId, partyName: parties.name, valueNorm: partyChannels.valueNorm })
    .from(partyChannels)
    .innerJoin(parties, eq(partyChannels.partyId, parties.id))
    .where(and(eq(partyChannels.orgId, orgId), eq(partyChannels.kind, 'PHONE'))))
    .filter((c) => c.valueNorm)
    .map((c) => ({ partyId: c.partyId, partyName: c.partyName, valueNorm: c.valueNorm as string }));

  return rows.map((row) => {
    const decision = matchInteraction(row.peerValueNorm, channels);
    return {
      ...shape(row),
      partyName: null,
      candidates: decision.candidates,
      explanation: decision.explanation,
    };
  });
}

export interface ConversationCounts {
  total: number;
  unresolved: number;
  needsTranscription: number;
  failed: number;
}

export async function conversationCounts(orgId: string): Promise<ConversationCounts> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)`,
      unresolved: sql<number>`sum(case when ${interactions.matchStatus} in ('UNMATCHED','AMBIGUOUS') then 1 else 0 end)`,
      needsTranscription: sql<number>`sum(case when ${interactions.processingStatus} = 'PENDING' then 1 else 0 end)`,
      failed: sql<number>`sum(case when ${interactions.processingStatus} = 'FAILED' then 1 else 0 end)`,
    })
    .from(interactions)
    .where(eq(interactions.orgId, orgId));

  return {
    total: Number(row?.total ?? 0),
    unresolved: Number(row?.unresolved ?? 0),
    needsTranscription: Number(row?.needsTranscription ?? 0),
    failed: Number(row?.failed ?? 0),
  };
}

/** Customers a person can choose from when filing a conversation by hand. */
export async function pickableCustomers(orgId: string) {
  return db
    .select({ id: parties.id, name: parties.name, city: parties.city })
    .from(parties)
    .where(and(eq(parties.orgId, orgId), eq(parties.active, true)))
    .orderBy(parties.name);
}

function shape(row: typeof interactions.$inferSelect): Omit<ConversationRow, 'partyName'> {
  return {
    id: row.id,
    channel: row.channel,
    direction: row.direction,
    occurredAt: row.occurredAt,
    durationSeconds: row.durationSeconds,
    peerValue: row.peerValue,
    peerValueNorm: row.peerValueNorm,
    transcript: row.transcript,
    transcriptEn: row.transcriptEn,
    summary: row.summary,
    matchStatus: row.matchStatus,
    processingStatus: row.processingStatus,
    processingError: row.processingError,
    partyId: row.partyId,
    // The key is never sent to the browser — a media key is a capability, and the audio
    // is reached through a signed URL issued per request instead.
    hasAudio: Boolean(row.mediaKey),
  };
}
