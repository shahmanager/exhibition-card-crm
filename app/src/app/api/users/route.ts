
import { eq, and } from 'drizzle-orm';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { hashSecret } from '@/lib/auth/session';
function publicUser(user: typeof users.$inferSelect) { return { id: user.id, orgId: user.orgId, name: user.name, role: user.role, email: user.email, active: user.active, createdAt: user.createdAt.toISOString() }; }

export const GET = handle(async () => {
  const session = await requireManager();
  const rows = await db.select().from(users).where(and(eq(users.orgId, session.orgId), eq(users.role, 'collector')));
  return ok(rows.map(publicUser));
});

export const POST = handle(async (req) => {
  const session = await requireManager();
  const body = await req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !body.name.trim() || typeof body.pin !== 'string' || !/^\d{4}$/.test(body.pin)) throw new ApiFailure('INVALID_INPUT', 'name and a 4-digit pin are required.');
  const [user] = await db.insert(users).values({ orgId: session.orgId, name: body.name.trim(), role: 'collector', pinHash: await hashSecret(body.pin) }).returning();
  return ok(publicUser(user), 201);
});
