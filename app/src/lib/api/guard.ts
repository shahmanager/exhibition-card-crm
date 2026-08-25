/**
 * Authorisation guards. Every route handler calls one of these first.
 *
 * Owns: the deny-by-default boundary. There is no open mode, no dev bypass, no
 * `?debug=1`, and no environment in which these return a user without a valid session
 * (docs/DECISIONS.md D8). If someone cannot sign in, fix their account — never widen
 * the guard.
 *
 * Seam with WP1: this file is WP0's and is frozen for workers. It delegates to
 * `@/lib/auth/session`, which WP1 owns and implements. WP1 must export exactly:
 *
 *     export async function getSession(): Promise<SessionContext | null>
 *
 * WP1 does not need to edit this file to do that.
 *
 * Failure modes:
 *   - no session cookie, or an expired/unknown token → throws UNAUTHENTICATED (401)
 *   - a collector calling a desk route → throws FORBIDDEN (403)
 *   - a disabled account → throws FORBIDDEN, not UNAUTHENTICATED, so the UI can say
 *     "this account has been turned off" rather than sending them round the login loop
 */

import { ApiFailure } from './respond';
import type { Role, User } from '@/types';

export interface SessionContext {
  user: User;
  orgId: string;
}

/**
 * Resolved lazily so WP0 and WP1 can land independently: until WP1 ships
 * `src/lib/auth/session.ts`, every guarded route returns a clean 401 instead of
 * failing to build. That is the correct behaviour for a server with no auth layer —
 * it refuses everyone.
 */
async function loadSession(): Promise<SessionContext | null> {
  try {
    const mod = await import('@/lib/auth/session');
    return await mod.getSession();
  } catch {
    console.warn('[guard] auth layer not present yet (WP1); denying all requests');
    return null;
  }
}

export async function requireUser(): Promise<SessionContext> {
  const session = await loadSession();
  if (!session) {
    throw new ApiFailure('UNAUTHENTICATED', 'Please sign in.');
  }
  if (!session.user.active) {
    throw new ApiFailure('FORBIDDEN', 'This account has been turned off.');
  }
  return session;
}

export async function requireRole(role: Role): Promise<SessionContext> {
  const session = await requireUser();
  if (session.user.role !== role) {
    throw new ApiFailure('FORBIDDEN', 'You do not have access to this.');
  }
  return session;
}

export const requireManager = () => requireRole('manager');

/**
 * Guards POST /api/process/[leadId], which triggers paid model calls. A shared secret
 * rather than a session, because the caller is POST /api/leads, not a person.
 *
 * Compared with `timingSafeEqual` on purpose — a plain `===` on a secret leaks its
 * length and prefix to anyone who can measure the response.
 */
export function requireInternalToken(req: Request): void {
  const expected = process.env.INTERNAL_TOKEN;
  if (!expected) {
    throw new ApiFailure('INTERNAL', 'INTERNAL_TOKEN is not configured.');
  }
  const got = req.headers.get('x-internal-token') ?? '';
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { timingSafeEqual } = require('node:crypto') as typeof import('node:crypto');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new ApiFailure('FORBIDDEN', 'Invalid internal token.');
  }
}

/**
 * Rejects a boolean where a number is expected.
 *
 * `typeof true === 'boolean'` but JSON round-trips and loose comparisons let a `true`
 * reach a numeric field and become 1. This has bitten the sibling project twice, which
 * is why it is a named function rather than an inline check people forget.
 */
export function requireNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value) || typeof value === 'boolean') {
    throw new ApiFailure('INVALID_INPUT', `${field} must be a number.`);
  }
  return value;
}
