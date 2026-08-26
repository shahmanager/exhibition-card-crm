import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { handle, ok } from '@/lib/api/respond';
import { indiaDateKey, indiaDayEnd, indiaDayStart, indiaHour } from '@/lib/time/india-day';

export const GET = handle(async () => {
  const { orgId } = await requireManager();
  // IST, not the Worker's UTC clock — this report is printed and handed to the client,
  // and it was stamped with yesterday's date every morning before 05:30 IST.
  const start = indiaDayStart();
  const end = indiaDayEnd();
  const rows = await db.select().from(leads).where(and(eq(leads.orgId, orgId), gte(leads.capturedAt, start), lt(leads.capturedAt, end))).orderBy(desc(leads.leadScore), desc(leads.capturedAt));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour: String(hour).padStart(2, '0'), count: 0 }));
  const interestCounts = new Map<string, number>();
  for (const row of rows) {
    hours[indiaHour(row.capturedAt)].count++;
    const interest = (row.insight as any)?.interestedIn;
    if (typeof interest === 'string' && interest.trim()) interestCounts.set(interest.trim(), (interestCounts.get(interest.trim()) ?? 0) + 1);
  }
  const serialise = (row: typeof rows[number]) => ({ id: row.id, fullName: row.fullName, companyName: row.companyName, city: row.city, score: row.leadScore, temperature: row.temperature, reason: (row.insight as any)?.scoreReason ?? (row.insight as any)?.summary ?? 'Review conversation notes before calling.', nextAction: (row.insight as any)?.nextAction ?? null });
  return ok({ date: indiaDateKey(), totalLeads: rows.length, hotList: rows.filter((row) => row.temperature === 'HOT').slice(0, 8).map(serialise), topInterests: [...interestCounts].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, count]) => ({ label, count })), perHour: hours, callOrder: rows.filter((row) => row.temperature === 'HOT' || (row.leadScore ?? 0) >= 40).slice(0, 8).map(serialise) });
});
