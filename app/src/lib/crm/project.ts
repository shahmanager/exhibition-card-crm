import type { TwentyCompanyInput, TwentyPersonInput, TwentyPort } from './twenty-adapter';

export type MatchDecision = 'unique' | 'none' | 'ambiguous';

export interface MatchCandidate {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
}

export function normalizeName(value: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

export function decideMatch(candidates: MatchCandidate[]): MatchDecision {
  if (candidates.length === 0) return 'none';
  if (candidates.length === 1) return 'unique';
  const distinct = new Set(candidates.map((c) => c.id));
  return distinct.size === 1 ? 'unique' : 'ambiguous';
}

export type SyncStatus = 'SYNC_PENDING' | 'SYNC_FAILED' | 'SYNCED';

export interface SyncTransition {
  status: SyncStatus;
  attempts: number;
  lastError: string | null;
}

export function nextSyncState(current: SyncTransition, error: Error | null): SyncTransition {
  if (!error) return { status: 'SYNCED', attempts: current.attempts, lastError: null };
  return {
    status: 'SYNC_FAILED',
    attempts: current.attempts + 1,
    lastError: error.message.slice(0, 500),
  };
}

export function buildProjection(args: {
  clientLeadId: string;
  fullName: string | null;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  domain: string | null;
  addressFull: string | null;
}): { company: TwentyCompanyInput | null; person: TwentyPersonInput } {
  const { clientLeadId, fullName, companyName, email, phone, domain, addressFull } = args;
  return {
    company: companyName?.trim()
      ? { name: companyName.trim(), domain, phone, addressFull, sourceCaptureId: clientLeadId }
      : null,
    person: {
      fullName: fullName?.trim() ? fullName.trim() : null,
      email,
      phone,
      companyName: companyName?.trim() ? companyName.trim() : null,
      sourceCaptureId: clientLeadId,
    },
  };
}

export async function projectCapture(
  port: TwentyPort,
  projection: { company: TwentyCompanyInput | null; person: TwentyPersonInput },
  companyMatch: MatchDecision,
  personMatch: MatchDecision,
): Promise<{ companyId: string | null; personId: string | null; deferred: boolean }> {
  if (companyMatch === 'ambiguous' || personMatch === 'ambiguous') {
    return { companyId: null, personId: null, deferred: true };
  }
  const companyId =
    projection.company && (companyMatch === 'unique' || companyMatch === 'none')
      ? (await port.upsertCompany(projection.company)).id
      : null;
  const personId = (await port.upsertPerson(projection.person)).id;
  return { companyId, personId, deferred: false };
}
