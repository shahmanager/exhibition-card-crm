import { and, eq, gte } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { handle, ok } from '@/lib/api/respond';

export const GET = handle(async () => {
  const { orgId } = await requireManager();
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const rows = await db.select({ capturedAt: leads.capturedAt, temperature: leads.temperature, needsReview: leads.needsReview, insight: leads.insight }).from(leads).where(and(eq(leads.orgId, orgId), gte(leads.capturedAt, start)));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour: String(hour).padStart(2, '0'), count: 0 }));
  const interests = new Map<string, number>();
  for (const row of rows) { hours[row.capturedAt.getHours()].count++; const label = (row.insight as any)?.interestedIn; if (typeof label === 'string' && label.trim()) interests.set(label, (interests.get(label) ?? 0) + 1); }
  return ok({ totalToday: rows.length, hotCount: rows.filter((r) => r.temperature === 'HOT').length, needsReviewCount: rows.filter((r) => r.needsReview).length, topInterests: [...interests].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, count]) => ({ label, count })), perHour: hours });
});
