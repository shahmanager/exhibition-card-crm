import { getSignedUrl } from '@/lib/storage';
import { and, asc, desc, eq, like, lt, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { bop360Sync, leadActivities, leadAssets, leads } from '@/lib/db/schema';
import type { ConversationInsight } from '@/types';

const limitMax = 200;
const temperatures = new Set(['HOT', 'WARM', 'COLD']);
const stages = new Set(['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST']);

type Cursor = { capturedAt: string; id: string };

function parseWrittenNotes(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.trim());
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.trim())
      : [];
  } catch {
    return [];
  }
}

export function productsWantedForSummary(insight: ConversationInsight | null, writtenNotes: string[]): string[] {
  const structured = [insight?.interestedIn, ...(insight?.requirements ?? [])]
    .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    .map((item) => item.trim());
  return [...new Set(structured.length ? structured : writtenNotes)].slice(0, 3);
}

export function parseLeadLimit(value: string | null): number {
  const limit = Number(value ?? 25);
  if (!Number.isInteger(limit) || limit < 1 || limit > limitMax) {
    throw new Error(`limit must be an integer between 1 and ${limitMax}`);
  }
  return limit;
}

function decodeCursor(value: string | null): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString()) as Cursor;
    if (typeof parsed.capturedAt !== 'string' || Number.isNaN(Date.parse(parsed.capturedAt)) || typeof parsed.id !== 'string') return null;
    return parsed;
  } catch { return null; }
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export async function listLeadSummaries(orgId: string, params: URLSearchParams) {
  const rawLimit = parseLeadLimit(params.get('limit'));
  const cursor = decodeCursor(params.get('cursor'));
  if (params.get('cursor') && !cursor) throw new Error('cursor is invalid');
  const conditions = [eq(leads.orgId, orgId)];
  const temperature = params.get('temperature');
  const stage = params.get('stage');
  const capturedById = params.get('capturedById');
  const needsReview = params.get('needsReview');
  const q = params.get('q');
  if (temperature) {
    if (!temperatures.has(temperature)) throw new Error('temperature is invalid');
    conditions.push(eq(leads.temperature, temperature as any));
  }
  if (stage) {
    if (!stages.has(stage)) throw new Error('stage is invalid');
    conditions.push(eq(leads.stage, stage as any));
  }
  if (capturedById) conditions.push(eq(leads.capturedById, capturedById));
  if (needsReview !== null) {
    if (needsReview !== 'true' && needsReview !== 'false') throw new Error('needsReview must be a boolean');
    conditions.push(eq(leads.needsReview, needsReview === 'true'));
  }
  if (q) conditions.push(or(like(leads.fullName, `%${q}%`), like(leads.companyName, `%${q}%`), like(leads.noteTranscript, `%${q}%`), like(leads.insight, `%${q}%`))!);
  if (cursor) {
    const capturedAt = new Date(cursor.capturedAt);
    conditions.push(or(lt(leads.capturedAt, capturedAt), and(eq(leads.capturedAt, capturedAt), lt(leads.id, cursor.id)))!);
  }

  const rows = await db.select({
    id: leads.id, fullName: leads.fullName, companyName: leads.companyName,
    primaryPhone: leads.primaryPhone, primaryEmail: leads.primaryEmail,
    website: sql<string | null>`json_extract(${leads.extraction}, '$.website')`,
    writtenNotesJson: sql<string | null>`json_extract(${leads.extraction}, '$.writtenNotes')`,
    temperature: leads.temperature, leadScore: leads.leadScore,
    insight: leads.insight, stage: leads.stage,
    processingStatus: leads.processingStatus, capturedByName: leads.capturedByName,
    capturedAt: leads.capturedAt, needsReview: leads.needsReview,
  }).from(leads).where(and(...conditions)).orderBy(desc(leads.capturedAt), desc(leads.id)).limit(rawLimit + 1);
  const hasMore = rows.length > rawLimit;
  const items = rows.slice(0, rawLimit).map(({ insight, writtenNotesJson, ...row }) => {
    const writtenNotes = parseWrittenNotes(writtenNotesJson);
    return {
      ...row,
      summary: insight?.summary ?? writtenNotes[0] ?? null,
      intentType: insight?.intentType ?? null,
      productsWanted: productsWantedForSummary(insight, writtenNotes),
      nextAction: insight?.nextAction ?? null,
      capturedAt: row.capturedAt.toISOString(),
    };
  });
  return { items, nextCursor: hasMore ? encodeCursor({ capturedAt: rows[rawLimit - 1].capturedAt.toISOString(), id: rows[rawLimit - 1].id }) : null };
}

export async function getLead(orgId: string, id: string) {
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, id), eq(leads.orgId, orgId)));
  if (!lead) return null;
  const [assets, activities, syncRows] = await Promise.all([
    db.select().from(leadAssets).where(eq(leadAssets.leadId, id)).orderBy(asc(leadAssets.createdAt)),
    db.select().from(leadActivities).where(eq(leadActivities.leadId, id)).orderBy(asc(leadActivities.createdAt)),
    db.select().from(bop360Sync).where(eq(bop360Sync.leadId, id)),
  ]);
  const signedAssets = await Promise.all(assets.map(async (asset) => ({
    ...asset,
    createdAt: asset.createdAt.toISOString(),
    signedUrl: await signAsset(asset.storageKey),
  })));
  return {
    ...lead,
    capturedAt: lead.capturedAt.toISOString(),
    processedAt: lead.processedAt?.toISOString() ?? null,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    assets: signedAssets,
    bop360Sync: syncRows[0]
      ? {
          status: syncRows[0].status,
          bop360CaptureId: syncRows[0].bop360CaptureId,
          attempts: syncRows[0].attempts,
          lastError: syncRows[0].lastError,
        }
      : null,
    activities: activities.map((activity) => ({
      ...activity,
      createdAt: activity.createdAt.toISOString(),
    })),
  };
}

async function signAsset(key: string): Promise<string> {
  return getSignedUrl(key, 900);
}

export function publicLead(lead: Awaited<ReturnType<typeof getLead>>) { return lead; }
