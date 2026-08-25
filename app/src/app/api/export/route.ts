import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle } from '@/lib/api/respond';

function csvCell(value: unknown) {
  const text = value instanceof Date ? value.toISOString() : value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const GET = handle(async (req) => {
  const { orgId } = await requireManager();
  const params = new URL(req.url).searchParams;
  if ((params.get('format') ?? 'csv') !== 'csv') throw new ApiFailure('INVALID_INPUT', 'format must be csv.');
  const conditions = [eq(leads.orgId, orgId)];
  const temperature = params.get('temperature');
  const stage = params.get('stage');
  const capturedById = params.get('capturedById');
  const needsReview = params.get('needsReview');
  const q = params.get('q');
  if (temperature) { if (!['HOT', 'WARM', 'COLD'].includes(temperature)) throw new ApiFailure('INVALID_INPUT', 'temperature is invalid.'); conditions.push(eq(leads.temperature, temperature as any)); }
  if (stage) { if (!['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'].includes(stage)) throw new ApiFailure('INVALID_INPUT', 'stage is invalid.'); conditions.push(eq(leads.stage, stage as any)); }
  if (capturedById) conditions.push(eq(leads.capturedById, capturedById));
  if (needsReview !== null) { if (needsReview !== 'true' && needsReview !== 'false') throw new ApiFailure('INVALID_INPUT', 'needsReview must be a boolean.'); conditions.push(eq(leads.needsReview, needsReview === 'true')); }
  if (q) { const like = `%${q}%`; conditions.push(or(ilike(leads.fullName, like), ilike(leads.companyName, like), ilike(leads.noteTranscript, like), sql`${leads.extraction}::text ilike ${like}`, sql`${leads.insight}::text ilike ${like}`)!); }
  const rows = await db.select().from(leads).where(and(...conditions)).orderBy(desc(leads.capturedAt));
  const columns = ['id', 'orgId', 'eventId', 'clientLeadId', 'capturedById', 'capturedByName', 'capturedAt', 'noteTranscript', 'noteLanguage', 'noteTranscriptEn', 'extraction', 'insight', 'fullName', 'companyName', 'city', 'primaryPhone', 'primaryEmail', 'temperature', 'leadScore', 'processingStatus', 'processingError', 'processedAt', 'processingAttempts', 'stage', 'verified', 'needsReview', 'duplicateOfLeadId', 'createdAt', 'updatedAt'];
  const lines = [columns.join(','), ...rows.map((row) => columns.map((column) => csvCell((row as Record<string, unknown>)[column])).join(','))];
  return new Response(`\uFEFF${lines.join('\r\n')}\r\n`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="carddesk-leads.csv"', 'Cache-Control': 'no-store' } });
});
