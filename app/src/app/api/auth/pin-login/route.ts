
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { ApiFailure, handle } from '@/lib/api/respond';
import { findOrgBySlug, verifySecret } from '@/lib/auth/session';
import { checkRateLimit, clearFailedAttempts, issueLoginResponse, lockoutMessage, recordFailedAttempt, requestIp } from '../helpers';

export const POST = handle(async (request) => {
  const body = await request.json().catch(() => null) as { orgSlug?: unknown; pin?: unknown } | null;
  if (typeof body?.orgSlug !== 'string' || typeof body.pin !== 'string' || !/^\d{4}$/.test(body.pin)) {
    throw new ApiFailure('INVALID_INPUT', 'orgSlug and a 4-digit PIN are required.');
  }

  const org = await findOrgBySlug(body.orgSlug.trim());
  if (!org) throw new ApiFailure('INVALID_INPUT', 'Incorrect PIN');
  const ip = requestIp(request);
  const limit = await checkRateLimit(org.id, ip);
  if (!limit.allowed) throw new ApiFailure('INVALID_INPUT', lockoutMessage(limit.remainingMs));

  const candidates = await db.select().from(users).where(and(eq(users.orgId, org.id), eq(users.role, 'collector')));
  let user = null;
  for (const candidate of candidates) {
    if (await verifySecret(body.pin, candidate.pinHash)) {
      user = candidate;
      break;
    }
  }
  if (!user) {
    recordFailedAttempt(org.id, ip);
    throw new ApiFailure('INVALID_INPUT', 'Incorrect PIN');
  }
  if (!user.active) throw new ApiFailure('FORBIDDEN', 'This account has been turned off.');
  clearFailedAttempts(org.id, ip);
  return issueLoginResponse(user);
});
