/**
 * POST /api/auth/signup — create an organisation and its first manager.
 *
 * The only route that creates a tenant. See `lib/auth/signup.ts` for the security
 * posture; the short version is that this is off unless `SIGNUP_ACCESS_CODE` is set, and
 * when it is off the route answers 404 rather than 403.
 *
 * On success the caller is signed in immediately. Making someone sign up and then sign
 * in again with credentials they typed forty seconds ago is friction with no security
 * value — the password was just verified by virtue of being chosen.
 *
 * Failure modes:
 *   - signup disabled for this deployment  → 404 (the route does not exist here)
 *   - wrong access code                    → 400 "That access code is not valid."
 *   - a field missing or too short         → 400 naming the field
 *   - email already used                   → 409 "An account already exists for that email."
 *   - too many attempts from one address   → 400 with the wait time
 *
 * What is deliberately NOT done here: no welcome email, no verification link, no trial
 * timer. Each of those is a real feature with its own failure modes, and none of them
 * has to exist for a client to start using the product.
 */

import { eq } from 'drizzle-orm';
import { timingSafeEqual } from 'node:crypto';

import { db } from '@/lib/db';
import { orgs, users } from '@/lib/db/schema';
import { orgProfiles } from '@/lib/db/platform';
import { ApiFailure, handle } from '@/lib/api/respond';
import { hashSecret } from '@/lib/auth/session';
import { signupAccessCode, validateSignup } from '@/lib/auth/signup';
import {
  checkRateLimit,
  clearFailedAttempts,
  issueLoginResponse,
  lockoutMessage,
  recordFailedAttempt,
  requestIp,
} from '../helpers';

/** Constant-time compare: a plain `===` leaks the code's length and prefix by timing. */
function secretEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export const POST = handle(async (request) => {
  const expectedCode = signupAccessCode();
  if (!expectedCode) {
    throw new ApiFailure('NOT_FOUND', 'Not found.');
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const input = validateSignup(body ?? {});

  const ip = requestIp(request);
  // Rate limited against a fixed pseudo-org: there is no real org to key on before one
  // exists, and the whole point is to stop someone creating a hundred of them.
  const limit = await checkRateLimit('signup', ip);
  if (!limit.allowed) {
    throw new ApiFailure('INVALID_INPUT', lockoutMessage(limit.remainingMs));
  }

  if (!secretEquals(input.accessCode, expectedCode)) {
    recordFailedAttempt('signup', ip);
    throw new ApiFailure('INVALID_INPUT', 'That access code is not valid.');
  }
  clearFailedAttempts('signup', ip);

  // Email is unique per org in the schema, so a cross-org check has to be explicit.
  // Without it, two orgs could hold the same login email and the email sign-in path
  // would have to pick one — which is a coin toss, and a coin toss into someone else's
  // customer data is not acceptable.
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
  if (existing) {
    throw new ApiFailure('CONFLICT', 'An account already exists for that email.');
  }

  const [org] = await db.insert(orgs).values({ name: input.orgName }).returning();

  // D1 has no interactive transactions, so the org can exist for a moment without its
  // profile or its first user. That ordering is chosen deliberately: an org with no
  // profile is harmless and self-heals on the next save, whereas a user with no org
  // would be unreachable by every query in the codebase, all of which are org-scoped.
  const [user] = await db
    .insert(users)
    .values({
      orgId: org.id,
      name: input.fullName,
      role: 'manager',
      email: input.email,
      passwordHash: await hashSecret(input.password),
      pinHash: null,
    })
    .returning();

  await db.insert(orgProfiles).values({
    orgId: org.id,
    city: input.city,
    sells: input.sells,
    plan: 'TRIAL',
  });

  console.info('[signup] org created', { orgId: org.id, userId: user.id });

  return issueLoginResponse(user);
});
