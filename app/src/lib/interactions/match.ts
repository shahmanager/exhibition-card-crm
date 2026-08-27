/**
 * Deciding which customer a call, message or email belongs to.
 *
 * This is the module that can do the most damage quietly. Attaching a recorded
 * conversation to the wrong business puts one customer's pricing, complaints and
 * commitments on another customer's record, where a salesperson will read it as fact
 * before their next call. There is no error message for that and no way to notice it
 * from the screen.
 *
 * So the rule is absolute: a match is made only when exactly one business can own the
 * number. Everything else is `AMBIGUOUS` — which is a real, actionable state carrying
 * the candidates, not a failure — or `UNMATCHED`. Neither is a bug to be tuned away.
 * A human resolving twenty ambiguous calls a month is cheap; one mis-filed call that
 * nobody catches is not.
 *
 * Pure by construction: it receives the org's contact numbers and returns a decision.
 * No queries, no side effects, every branch testable.
 */

export type MatchStatus = 'MATCHED' | 'AMBIGUOUS' | 'UNMATCHED';

/** One contact number belonging to one party. */
export interface ChannelIndexEntry {
  partyId: string;
  partyName: string;
  /** E.164, as stored by `party_channels.value_norm`. */
  valueNorm: string;
}

/** A captured lead's number, so an exhibition contact who phones later is recognised. */
export interface LeadIndexEntry {
  leadId: string;
  leadName: string | null;
  companyName: string | null;
  phoneNorm: string;
}

export interface MatchCandidate {
  partyId: string | null;
  leadId: string | null;
  label: string;
  /** Why this candidate was proposed, shown to whoever resolves it. */
  because: string;
}

export interface MatchDecision {
  status: MatchStatus;
  /** Set only when status is MATCHED. Never populated for a guess. */
  partyId: string | null;
  candidates: MatchCandidate[];
  /** One sentence for the screen. States what was decided and on what evidence. */
  explanation: string;
}

/**
 * The last ten digits of an Indian number, used as a fallback key.
 *
 * Necessary because the same subscriber legitimately appears as `+919892533418`,
 * `9892533418` and `09892533418` across a phone's call log, a Tally ledger and a
 * spreadsheet somebody typed. It is a weaker key than full E.164 and is only ever used
 * after an exact match has already failed.
 */
export function lastTenDigits(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/**
 * Resolve a peer number to a customer.
 *
 * Failure modes, all of them deliberate outcomes rather than errors:
 *   - the number is unreadable            → UNMATCHED, explanation says so
 *   - no party or lead holds it           → UNMATCHED
 *   - exactly one party holds it          → MATCHED
 *   - several parties hold it             → AMBIGUOUS with every candidate. This is a
 *                                           company switchboard shared by two group
 *                                           companies, and it is common enough that
 *                                           picking the first would be wrong regularly
 *   - no party, but one captured lead     → AMBIGUOUS, not MATCHED: a lead is someone we
 *                                           met once, and promoting that to "this is
 *                                           their customer record" is a decision a person
 *                                           should make
 */
export function matchInteraction(
  peerValueNorm: string | null,
  channels: readonly ChannelIndexEntry[],
  leads: readonly LeadIndexEntry[] = [],
): MatchDecision {
  if (!peerValueNorm) {
    return {
      status: 'UNMATCHED',
      partyId: null,
      candidates: [],
      explanation: 'No usable number came with this conversation, so it cannot be matched automatically.',
    };
  }

  const exact = channels.filter((c) => c.valueNorm === peerValueNorm);
  const byParty = groupByParty(exact.length > 0 ? exact : looseMatches(peerValueNorm, channels));
  const loose = exact.length === 0 && byParty.size > 0;

  if (byParty.size === 1) {
    const [partyId, entry] = [...byParty.entries()][0];
    return {
      status: 'MATCHED',
      partyId,
      candidates: [{ partyId, leadId: null, label: entry.partyName, because: 'This number is on their record.' }],
      explanation: loose
        ? `Matched to ${entry.partyName} on the last ten digits of the number.`
        : `Matched to ${entry.partyName} — this number is on their record.`,
    };
  }

  if (byParty.size > 1) {
    // A shared switchboard. Naming all of them and stopping is the only correct move:
    // there is genuinely no way to tell from the number alone which company was called.
    const candidates = [...byParty.entries()].map(([partyId, entry]) => ({
      partyId,
      leadId: null,
      label: entry.partyName,
      because: 'This number is on their record too.',
    }));
    return {
      status: 'AMBIGUOUS',
      partyId: null,
      candidates,
      explanation:
        `${candidates.length} customers share this number, so it is not clear which one this was. ` +
        'Pick the right one and it will be remembered.',
    };
  }

  const leadHits = leads.filter(
    (l) => l.phoneNorm === peerValueNorm || lastTenDigits(l.phoneNorm) === lastTenDigits(peerValueNorm),
  );
  if (leadHits.length > 0) {
    return {
      status: 'AMBIGUOUS',
      partyId: null,
      candidates: leadHits.map((l) => ({
        partyId: null,
        leadId: l.leadId,
        label: l.companyName || l.leadName || 'Captured lead',
        because: 'This number was captured on a visiting card, but they are not a customer yet.',
      })),
      explanation:
        'This number belongs to a lead captured at an exhibition, not to a customer yet. ' +
        'Confirm who they are and the conversation will be filed against them.',
    };
  }

  return {
    status: 'UNMATCHED',
    partyId: null,
    candidates: [],
    explanation: 'Nobody in your customer list has this number. Attach it to a customer, or add them.',
  };
}

function looseMatches(peer: string, channels: readonly ChannelIndexEntry[]): ChannelIndexEntry[] {
  const key = lastTenDigits(peer);
  if (!key) return [];
  return channels.filter((c) => lastTenDigits(c.valueNorm) === key);
}

function groupByParty(entries: readonly ChannelIndexEntry[]): Map<string, ChannelIndexEntry> {
  const map = new Map<string, ChannelIndexEntry>();
  for (const entry of entries) if (!map.has(entry.partyId)) map.set(entry.partyId, entry);
  return map;
}
