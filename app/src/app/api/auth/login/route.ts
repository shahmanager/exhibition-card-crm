
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { ApiFailure, handle } from '@/lib/api/respond';
import { verifySecret } from '@/lib/auth/session';
import { checkRateLimit, clearFailedAttempts, issueLoginResponse, lockoutMessage, recordFailedAttempt, requestIp } from '../helpers';

export const POST = handle(async (request) => {
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  if (typeof body?.email !== 'string' || typeof body.password !== 'string' || !body.email.trim() || !body.password) {
    throw new ApiFailure('INVALID_INPUT', 'Email and password are required.');
  }

  const [user] = await db.select().from(users).where(eq(users.email, body.email.trim().toLowerCase())).limit(1);
  if (!user || user.role !== 'manager') throw new ApiFailure('INVALID_INPUT', 'Incorrect password.');
  const ip = requestIp(request);
  const limit = await checkRateLimit(user.orgId, ip);
  if (!limit.allowed) throw new ApiFailure('INVALID_INPUT', lockoutMessage(limit.remainingMs));
  if (!(await verifySecret(body.password, user.passwordHash))) {
    recordFailedAttempt(user.orgId, ip);
    throw new ApiFailure('INVALID_INPUT', 'Incorrect password.');
  }
  if (!user.active) throw new ApiFailure('FORBIDDEN', 'This account has been turned off.');
  clearFailedAttempts(user.orgId, ip);
  return issueLoginResponse(user);
});
