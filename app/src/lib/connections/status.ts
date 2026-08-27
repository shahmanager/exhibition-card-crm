/**
 * Resolving what a connection's state actually is.
 *
 * Three facts decide it, and they disagree often enough that the disagreement is the
 * interesting part:
 *
 *   1. Does the registry have a working sync for this kind? (`readiness`)
 *   2. Has the client asked for it? (a row in `connections`)
 *   3. Is the credential actually present in the environment? (`secretPresent`)
 *
 * The combinations that matter are the awkward ones. A client who asked for Tally three
 * weeks ago and whose credential was never provisioned must not see "Connected" because
 * a row exists — that is precisely the masked failure this codebase has already paid
 * for once, when a wrong password reported itself as an expired session. So a stored
 * status of CONNECTED with no credential present resolves to NEEDS_CREDENTIAL, and the
 * screen says who is holding it up.
 *
 * Splitting this from `registry.ts` keeps the catalogue importable by a client bundle:
 * only this module knows which environment variables exist, and it runs server-side.
 */

import type { ConnectionKind, ConnectionStatus } from '@/lib/db/platform';
import { CONNECTORS, type Connector } from './registry';

/**
 * What the client sees. A superset of the stored statuses, because two of these are
 * derived rather than recorded.
 */
export type ResolvedStatus =
  /** No row. Nobody has asked for it. */
  | 'NOT_CONNECTED'
  /** Asked for, credential not yet provisioned — the ball is with us. */
  | 'NEEDS_CREDENTIAL'
  /** Everything present, last sync succeeded. */
  | 'CONNECTED'
  /** Credential present, last sync failed. `lastError` says how. */
  | 'ERROR'
  /** Stopped on purpose by the client. */
  | 'PAUSED'
  /** The client wants it and we have not built the sync yet — the ball is with us. */
  | 'NOT_BUILT';

export interface ConnectionRowLike {
  kind: ConnectionKind;
  status: ConnectionStatus;
  displayName: string | null;
  lastSyncAt: Date | null;
  lastError: string | null;
}

export interface ResolvedConnection {
  connector: Connector;
  status: ResolvedStatus;
  displayName: string | null;
  lastSyncAt: Date | null;
  lastError: string | null;
  /** Who has to act next. Shown verbatim — the client should never have to work it out. */
  nextStep: string;
  /** True when the client can start using what this connector unlocks. */
  live: boolean;
}

/**
 * Merge registry, stored rows and credential presence into one list, in registry order.
 *
 * `secretPresent` is passed in rather than read here so this function is pure and the
 * tests can drive every combination without touching `process.env`.
 */
export function resolveConnections(
  rows: readonly ConnectionRowLike[],
  secretPresent: (envName: string | null) => boolean,
): ResolvedConnection[] {
  const byKind = new Map(rows.map((r) => [r.kind, r]));

  return CONNECTORS.map((connector) => {
    const row = byKind.get(connector.kind);
    const hasSecret = connector.secretEnv === null || secretPresent(connector.secretEnv);
    const status = resolveStatus(connector, row, hasSecret);

    return {
      connector,
      status,
      displayName: row?.displayName ?? null,
      lastSyncAt: row?.lastSyncAt ?? null,
      lastError: row?.lastError ?? null,
      nextStep: nextStep(connector, status),
      live: status === 'CONNECTED',
    };
  });
}

/**
 * The decision itself, exported so it can be tested against combinations the current
 * registry does not yet contain — in particular "built, requested, credential missing",
 * which becomes reachable the moment Tally's sync lands and is exactly the case that
 * must not report as Connected.
 */
export function resolveStatus(
  connector: Connector,
  row: ConnectionRowLike | undefined,
  hasSecret: boolean,
): ResolvedStatus {
  if (!row) return 'NOT_CONNECTED';
  if (row.status === 'PAUSED') return 'PAUSED';

  // Order matters: "we have not built it" outranks "you have not given us a key",
  // because asking a client for credentials we cannot yet use is worse than telling
  // them the truth. Both put the ball on our side of the net.
  if (connector.readiness === 'PLANNED') return 'NOT_BUILT';
  if (!hasSecret) return 'NEEDS_CREDENTIAL';
  if (row.status === 'ERROR') return 'ERROR';
  if (row.status === 'REQUESTED') return 'NEEDS_CREDENTIAL';
  return 'CONNECTED';
}

function nextStep(connector: Connector, status: ResolvedStatus): string {
  switch (status) {
    case 'NOT_CONNECTED':
      return `Ask for ${connector.name} when you are ready. Nothing breaks until you do.`;
    case 'NEEDS_CREDENTIAL':
      return 'Requested. We are provisioning the credential — no action needed from you.';
    case 'NOT_BUILT':
      return 'Requested. This connector is on the build list and is not available yet.';
    case 'ERROR':
      return 'The last sync failed. We are looking at it; the error is shown below.';
    case 'PAUSED':
      return 'Paused by you. Resume it whenever you want the data flowing again.';
    case 'CONNECTED':
      return `Working. Data arrives ${connector.cadence.toLowerCase()}.`;
  }
}

/** Reads the environment. Server-only — never call this from a client component. */
export function envSecretPresent(envName: string | null): boolean {
  if (!envName) return true;
  const value = process.env[envName];
  return typeof value === 'string' && value.trim().length > 0;
}
