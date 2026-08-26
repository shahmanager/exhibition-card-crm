import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { createSession, setSessionCookie, publicUser } from '@/lib/auth/session';
import { platformRateLimitAllows } from '@/lib/security/rate-limit';

export const WINDOW_MS = 15 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
const attempts = new Map<string, { count: number; firstAt: number }>();

export function requestIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') || 'unknown';
}

export async function checkRateLimit(orgId: string, ip: string) {
  const key = `${orgId}:${ip}`;
  if (!(await platformRateLimitAllows('AUTH_RATE_LIMITER', key))) {
    return { allowed: false, remainingMs: 60_000 };
  }
  const now = Date.now();
  const current = attempts.get(key);
  if (!current || now - current.firstAt >= WINDOW_MS) {
    attempts.set(key, { count: 0, firstAt: now });
    return { allowed: true, remainingMs: 0 };
  }
  if (current.count >= MAX_ATTEMPTS) {
    return { allowed: false, remainingMs: WINDOW_MS - (now - current.firstAt) };
  }
  return { allowed: true, remainingMs: 0 };
}

export function recordFailedAttempt(orgId: string, ip: string) {
  const key = `${orgId}:${ip}`;
  const current = attempts.get(key);
  if (current) current.count += 1;
  else attempts.set(key, { count: 1, firstAt: Date.now() });
}

export function clearFailedAttempts(orgId: string, ip: string) {
  attempts.delete(`${orgId}:${ip}`);
}

export function lockoutMessage(remainingMs: number) {
  const seconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const minutes = Math.ceil(seconds / 60);
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

export async function issueLoginResponse(user: typeof users.$inferSelect) {
  const token = await createSession(user);
  const response = NextResponse.json(publicUser(user));
  setSessionCookie(response, token, user.role);
  return response;
}

export async function findUserByEmail(orgId: string, email: string) {
  const [user] = await db.select().from(users).where(and(eq(users.orgId, orgId), eq(users.email, email))).limit(1);
  return user ?? null;
}
