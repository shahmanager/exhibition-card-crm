/**
 * Unified sign-in: one screen, one endpoint, both roles.
 *
 * Replaces the two-endpoint flow (`/api/auth/login` for managers, `/api/auth/pin-login`
 * for collectors). Those still exist and still work for accounts created by the seed
 * script, but the UI no longer calls them.
 *
 * WHY THIS SHAPE — the previous design required the manager to pre-create every
 * collector with a name and a PIN before the exhibition, and required the collector to
 * type an organisation name on a screen whose whole premise was "no typing". Both were
 * friction at the exact moment there is none to spare: a staff member handed a phone at
 * 9am on show day.
 *
 * Now: anyone types their name plus the shared booth password and is in. The account is
 * created on first sign-in. Nothing to provision, nothing to remember, nothing to
 * forget.
 *
 * SECURITY POSTURE — stated plainly because it is a deliberate trade, not an oversight:
 * a single shared booth password means anyone who has the URL and the password can add
 * leads under any name they type. For a three-day exhibition on an unlisted URL that is
 * an acceptable trade for zero-friction onboarding. It is NOT acceptable as a permanent
 * multi-tenant posture. Before this is sold to a second client, collectors need per-user
 * credentials again — the schema already supports it, only this route would change.
 *
 * Note what did NOT get relaxed: sessions are still hashed, rate limiting still applies,
 * role separation is still enforced server-side in every handler, and a collector token
 * still cannot read the dashboard.
 *
 * Failure modes:
 *   - missing name or password            → 400 "Enter your name and password."
 *   - wrong password                      → 400 "Incorrect password." (never "session
 *                                            expired" — see docs/LEARNING_LOG.md)
 *   - too many attempts                   → 400 with the wait time in plain words
 *   - database unreachable                → 500 from the handler wrapper
 */

import { and, eq } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';

import { db } from '@/lib/db';
import { orgs, users, events } from '@/lib/db/schema';
import { ApiFailure, handle } from '@/lib/api/respond';
import { hashSecret, verifySecret } from '@/lib/auth/session';
import { isEmail } from '@/lib/auth/signup';
import {
  checkRateLimit,
  clearFailedAttempts,
  issueLoginResponse,
  lockoutMessage,
  recordFailedAttempt,
  requestIp,
} from '../helpers';

/**
 * Credentials come from the environment with demo defaults. They are defaults rather
 * than literals so that changing the booth password on show morning is an env edit and
 * a redeploy, not a code change — and so the values are not sitting in the repository
 * once this is used for anything real.
 */
const MANAGER_ID = process.env.MANAGER_ID ?? 'devam';
const ORG_NAME = process.env.DEMO_ORG_NAME ?? 'Demo Industrials';

/** Constant-time compare. A plain `===` on a secret leaks its length and prefix to
 *  anyone who can measure response time; with a 4-character password that matters. */
function secretEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Find-or-create the org and its active event.
 *
 * Every lead needs an `eventId` (the schema requires it) and a collector must never be
 * asked to choose one. On a fresh database the first sign-in creates both, so the app
 * works immediately after `db:push` with no admin step.
 */
async function ensureOrgAndEvent() {
  let [org] = await db.select().from(orgs).where(eq(orgs.name, ORG_NAME)).limit(1);
  if (!org) {
    [org] = await db.insert(orgs).values({ name: ORG_NAME }).returning();
  }

  let [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.orgId, org.id), eq(events.isActive, true)))
    .limit(1);

  if (!event) {
    const today = new Date().toISOString().slice(0, 10);
    [event] = await db
      .insert(events)
      .values({
        orgId: org.id,
        name: 'Current Exhibition',
        venue: null,
        startsOn: today,
        endsOn: today,
        isActive: true,
      })
      .returning();
  }

  return { org, event };
}

/**
 * Sign in an owner who signed their own organisation up.
 *
 * A separate branch rather than a change to the booth path below, because the two have
 * genuinely different postures: this one checks a private password against that user's
 * own stored hash, the booth one checks a shared word against an environment variable.
 * Merging them would mean one code path where a mistake could let a booth password open
 * an owner's account.
 *
 * Matched on email across all orgs, which is safe because signup refuses an email that
 * already exists anywhere. Failure modes:
 *   - unknown email or wrong password → 400 "Incorrect email or password." Deliberately
 *     one message for both: telling a stranger which half was right confirms that an
 *     account exists.
 *   - an account with no password hash (a seeded collector) → the same message. Such an
 *     account has no email login and must not be told so.
 */
async function signInByEmail(request: Request, email: string, password: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  const ip = requestIp(request);
  // Keyed on the resolved org when there is one, so a lockout follows the account being
  // attacked rather than being shared by every unknown address from one IP.
  const limitKey = user?.orgId ?? 'unknown-org';
  const limit = await checkRateLimit(limitKey, ip);
  if (!limit.allowed) {
    throw new ApiFailure('INVALID_INPUT', lockoutMessage(limit.remainingMs));
  }

  const valid = user ? await verifySecret(password, user.passwordHash) : false;
  if (!user || !valid) {
    recordFailedAttempt(limitKey, ip);
    throw new ApiFailure('INVALID_INPUT', 'Incorrect email or password.');
  }
  if (!user.active) {
    throw new ApiFailure('FORBIDDEN', 'This account has been turned off.');
  }

  clearFailedAttempts(limitKey, ip);
  return issueLoginResponse(user);
}

export const POST = handle(async (request) => {
  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    password?: unknown;
  } | null;

  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!name || !password) {
    throw new ApiFailure('INVALID_INPUT', 'Enter your name and password.');
  }
  if (name.length > 120) {
    throw new ApiFailure('INVALID_INPUT', 'That is too long to be a name.');
  }

  // An email address in the name field means an owner signing in to their own workspace.
  // Checked before the booth environment variables are read, so a deployment that only
  // does self-serve signup does not have to define a booth password it never uses.
  if (isEmail(name.toLowerCase())) {
    return signInByEmail(request, name.toLowerCase(), password);
  }

  const managerPassword = process.env.MANAGER_PASSWORD;
  const boothPassword = process.env.BOOTH_PASSWORD;
  if (!managerPassword || !boothPassword) {
    throw new ApiFailure('INTERNAL', 'Sign-in credentials are not configured.');
  }
  if (name.length > 60) {
    throw new ApiFailure('INVALID_INPUT', 'That name is too long.');
  }

  const { org } = await ensureOrgAndEvent();
  const ip = requestIp(request);

  // Rate limiting runs before any password comparison, so a locked-out client cannot
  // keep probing. Shared passwords make this the main brute-force defence.
  const limit = await checkRateLimit(org.id, ip);
  if (!limit.allowed) {
    throw new ApiFailure('INVALID_INPUT', lockoutMessage(limit.remainingMs));
  }

  const isManagerId = name.toLowerCase() === MANAGER_ID.toLowerCase();
  const role: 'manager' | 'collector' = isManagerId ? 'manager' : 'collector';
  const expected = isManagerId ? managerPassword : boothPassword;

  if (!secretEquals(password, expected)) {
    recordFailedAttempt(org.id, ip);
    // Deliberately the same message for both roles: distinguishing them would confirm
    // to a stranger that "devam" is a valid manager account.
    throw new ApiFailure('INVALID_INPUT', 'Incorrect password.');
  }

  clearFailedAttempts(org.id, ip);

  // Find-or-create the account. Matched case-insensitively on name so "Ramesh" and
  // "ramesh" on day two are the same person, not two collectors with split lead counts.
  const candidates = await db
    .select()
    .from(users)
    .where(and(eq(users.orgId, org.id), eq(users.role, role)));

  let user = candidates.find((u) => u.name.toLowerCase() === name.toLowerCase());

  if (!user) {
    [user] = await db
      .insert(users)
      .values({
        orgId: org.id,
        name: isManagerId ? name : name.replace(/\s+/g, ' '),
        role,
        email: null,
        // The shared secret is still stored hashed per account. It is never the thing
        // checked at login (the env value is), but leaving the column null would break
        // the seeded-account path in /api/auth/login.
        passwordHash: role === 'manager' ? await hashSecret(managerPassword) : null,
        pinHash: role === 'collector' ? await hashSecret(boothPassword) : null,
      })
      .returning();
  }

  if (!user.active) {
    throw new ApiFailure('FORBIDDEN', 'This account has been turned off.');
  }

  return issueLoginResponse(user);
});
