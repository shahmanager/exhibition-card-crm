import { cookies } from 'next/headers';
import { createHash, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';

import { and, eq, gt } from 'drizzle-orm';
import { db } from '@/lib/db';
import { orgs, sessions, users } from '@/lib/db/schema';
import type { User } from '@/types';
import type { SessionContext } from '@/lib/api/guard';

function deriveKey(secret: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(secret, salt, length, { N: 16_384, r: 8, p: 1 }, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}
export const SESSION_COOKIE = 'session';
export const COLLECTOR_SESSION_DAYS = 90;
export const MANAGER_SESSION_DAYS = 7;

function publicUser(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    role: row.role,
    email: row.email,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(secret, salt, 64);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifySecret(secret: string, encoded: string | null): Promise<boolean> {
  if (!encoded) return false;
  const [algorithm, saltText, hashText] = encoded.split('$');
  if (algorithm !== 'scrypt' || !saltText || !hashText) return false;
  try {
    const salt = Buffer.from(saltText, 'hex');
    const expected = Buffer.from(hashText, 'hex');
    const actual = await deriveKey(secret, salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(user: typeof users.$inferSelect): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const days = user.role === 'collector' ? COLLECTOR_SESSION_DAYS : MANAGER_SESSION_DAYS;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashSessionToken(token),
    expiresAt,
  });
  return token;
}

/**
 * `Secure` is set in production and omitted in development.
 *
 * Not a relaxation of the security posture — it is what makes the product testable.
 * WP2's definition of done requires capturing on a real phone, which reaches the dev
 * server over `http://192.168.x.x:3000`. Browsers silently discard a `Secure` cookie on
 * a plain-HTTP non-localhost origin, so login would appear to succeed and then every
 * subsequent request would 401, with nothing in any log explaining why. That is exactly
 * the class of masked failure this project has already paid for.
 *
 * Production is HTTPS on Vercel, where `Secure` is always applied.
 */
const SECURE_COOKIE = process.env.NODE_ENV === 'production' ? ' Secure;' : '';

export function setSessionCookie(response: Response, token: string, role: 'collector' | 'manager') {
  const maxAge = (role === 'collector' ? COLLECTOR_SESSION_DAYS : MANAGER_SESSION_DAYS) * 24 * 60 * 60;
  response.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Max-Age=${maxAge}; Path=/; HttpOnly;${SECURE_COOKIE} SameSite=Lax`,
  );
}

export function clearSessionCookie(response: Response) {
  response.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly;${SECURE_COOKIE} SameSite=Lax`,
  );
}

export async function deleteSession(token: string | null | undefined): Promise<void> {
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token)));
}

export async function getSession(): Promise<SessionContext | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashSessionToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);

  if (!row) return null;
  return { user: publicUser(row.user), orgId: row.user.orgId };
}

export async function findOrgBySlug(slug: string) {
  // The frozen schema has no slug column; deployments use the org name as its login slug.
  const [org] = await db.select().from(orgs).where(eq(orgs.name, slug)).limit(1);
  return org ?? null;
}

export { publicUser };
