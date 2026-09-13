import { and, eq, gte, like, lte, or, sql } from 'drizzle-orm';
import { Type } from '@google/genai';
import type { AskResponse, Temperature, PipelineStage } from '@/types';
import { db } from '@/lib/db';
import { leads } from '@/lib/db/schema';
import { requireManager } from '@/lib/api/guard';
import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { executeAiCall } from '@/lib/ai/client';

interface AskFilter {
  temperature: Temperature | null;
  stage: PipelineStage | null;
  city: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  collector: string | null;
  terms: string[];
}

const FILTER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    temperature: { type: Type.STRING, enum: ['HOT', 'WARM', 'COLD'], nullable: true },
    stage: { type: Type.STRING, enum: ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'], nullable: true },
    city: { type: Type.STRING, nullable: true },
    dateFrom: { type: Type.STRING, nullable: true, description: 'ISO date YYYY-MM-DD, inclusive' },
    dateTo: { type: Type.STRING, nullable: true, description: 'ISO date YYYY-MM-DD, inclusive' },
    collector: { type: Type.STRING, nullable: true },
    terms: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Important free-text terms to search' },
  },
  required: ['terms'],
};

const EMPTY_FILTER: AskFilter = { temperature: null, stage: null, city: null, dateFrom: null, dateTo: null, collector: null, terms: [] };

function validDate(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function cleanFilter(value: unknown): AskFilter {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    temperature: ['HOT', 'WARM', 'COLD'].includes(String(raw.temperature)) ? raw.temperature as Temperature : null,
    stage: ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'].includes(String(raw.stage)) ? raw.stage as PipelineStage : null,
    city: typeof raw.city === 'string' && raw.city.trim() ? raw.city.trim() : null,
    dateFrom: validDate(raw.dateFrom) ? raw.dateFrom as string : null,
    dateTo: validDate(raw.dateTo) ? raw.dateTo as string : null,
    collector: typeof raw.collector === 'string' && raw.collector.trim() ? raw.collector.trim() : null,
    terms: Array.isArray(raw.terms) ? raw.terms.filter((term): term is string => typeof term === 'string' && Boolean(term.trim())).map((term) => term.trim()).slice(0, 8) : [],
  };
}

function heuristicFilter(question: string): AskFilter {
  const lower = question.toLowerCase();
  const result = { ...EMPTY_FILTER, terms: [] as string[] };
  if (/\bhot|urgent|priority|first/.test(lower)) result.temperature = 'HOT';
  if (/warm/.test(lower)) result.temperature = 'WARM';
  if (/cold/.test(lower)) result.temperature = 'COLD';
  for (const stage of ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'] as PipelineStage[]) if (lower.includes(stage.toLowerCase())) result.stage = stage;
  const cities = ['Pune', 'Mumbai', 'Delhi', 'Bengaluru', 'Bangalore', 'Ahmedabad', 'Hyderabad', 'Chennai', 'Kolkata'];
  result.city = cities.find((city) => lower.includes(city.toLowerCase())) ?? null;
  if (/today/.test(lower)) { const date = new Date().toISOString().slice(0, 10); result.dateFrom = date; result.dateTo = date; }
  if (/tomorrow/.test(lower)) { const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10); result.dateFrom = date; result.dateTo = date; }
  if (/this month/.test(lower)) { const now = new Date(); result.dateFrom = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10); result.dateTo = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10); }
  const stop = new Set(['who', 'are', 'the', 'from', 'everyone', 'who', 'asked', 'about', 'which', 'leads', 'want', 'delivery', 'this', 'month', 'summarise', 'today', 'should', 'i', 'call', 'first', 'tomorrow', 'and', 'why']);
  result.terms = question.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter((word) => word.length > 2 && !stop.has(word.toLowerCase())).slice(0, 6);
  return result;
}

async function interpret(question: string): Promise<AskFilter> {
  if (!process.env.GEMINI_API_KEY) return heuristicFilter(question);
  try {
    const { result } = await executeAiCall('ask', 'interpretQuestion', async (ai, modelId) => {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: [{ role: 'user', parts: [{ text: `Turn this CRM question into filters. Use null for unknown and do not infer values not present. Question: ${question}` }] }],
        config: { responseMimeType: 'application/json', responseSchema: FILTER_SCHEMA, temperature: 0 },
      });
      return { result: cleanFilter(JSON.parse(response.text || '{}')) };
    });
    return result;
  } catch (error) {
    console.warn('[ask] interpretation model failed; using transparent heuristic', error instanceof Error ? error.message : String(error));
    return heuristicFilter(question);
  }
}

function interpretationText(filter: AskFilter) {
  const parts = [filter.temperature && `temperature is ${filter.temperature}`, filter.stage && `stage is ${filter.stage}`, filter.city && `city contains “${filter.city}”`, filter.dateFrom && `captured from ${filter.dateFrom}${filter.dateTo ? ` to ${filter.dateTo}` : ''}`, filter.collector && `captured by ${filter.collector}`, filter.terms.length && `text includes ${filter.terms.join(', ')}`].filter(Boolean);
  return parts.length ? `I read this as: ${parts.join('; ')}.` : 'I read this as: all leads, with no additional filters.';
}

/**
 * The most rows Ask will read into a model prompt.
 *
 * The cap is real and the product must say so. Before this, `queryRows` capped silently
 * at 100 and `answer()` returned the model's prose verbatim - so "how many leads from
 * Pune?" over 140 matches produced a number the MODEL derived from the 100 rows it
 * happened to see. Confidently wrong, in prose, with nothing on screen to reveal it.
 */
const ASK_ROW_CAP = 100;

/**
 * The WHERE clause, shared by the row query and the count query.
 *
 * One function so a total can never describe a different set from the rows beneath it -
 * the same rule the dashboard's summary strip follows.
 */
function filterConditions(orgId: string, filter: AskFilter) {
  const conditions = [eq(leads.orgId, orgId)];
  if (filter.temperature) conditions.push(eq(leads.temperature, filter.temperature));
  if (filter.stage) conditions.push(eq(leads.stage, filter.stage));
  if (filter.city) conditions.push(like(leads.city, `%${filter.city}%`));
  if (filter.collector) conditions.push(like(leads.capturedByName, `%${filter.collector}%`));
  if (filter.dateFrom) conditions.push(gte(leads.capturedAt, new Date(`${filter.dateFrom}T00:00:00`)));
  if (filter.dateTo) conditions.push(lte(leads.capturedAt, new Date(`${filter.dateTo}T23:59:59.999`)));
  for (const term of filter.terms) {
    const pattern = `%${term}%`;
    conditions.push(or(like(leads.fullName, pattern), like(leads.companyName, pattern), like(leads.city, pattern), like(leads.noteTranscript, pattern), sql`${leads.extraction} like ${pattern}`, sql`${leads.insight} like ${pattern}`)!);
  }
  return conditions;
}

async function queryRows(orgId: string, filter: AskFilter) {
  const conditions = filterConditions(orgId, filter);
  return db.select({ id: leads.id, fullName: leads.fullName, companyName: leads.companyName, city: leads.city, temperature: leads.temperature, leadScore: leads.leadScore, insight: leads.insight, capturedByName: leads.capturedByName, capturedAt: leads.capturedAt }).from(leads).where(and(...conditions)).orderBy(sql`${leads.leadScore} is null`, sql`${leads.leadScore} desc`, sql`${leads.capturedAt} desc`).limit(ASK_ROW_CAP);
}

/**
 * The true number of matching leads, counted by the database.
 *
 * This is the number the UI shows. The model is never asked for it, and is instructed
 * not to state counts at all - no user-visible number originates from a model.
 */
async function countMatches(orgId: string, filter: AskFilter): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(...filterConditions(orgId, filter)));
  return Number(row?.total ?? 0);
}

async function answer(question: string, rows: Awaited<ReturnType<typeof queryRows>>, total: number) {
  if (!rows.length) return 'Nothing matched those filters. Try a broader question, such as “show all leads from Pune”.';
  if (!process.env.GEMINI_API_KEY) return rows.slice(0, 4).map((row, index) => `${index + 1}. ${row.fullName || 'Unnamed lead'}${row.companyName ? ` at ${row.companyName}` : ''} — ${((row.insight as any)?.scoreReason || (row.insight as any)?.summary || 'Review this lead next.')}`).join('\n');
  const safeRows = rows.map((row) => ({ id: row.id, name: row.fullName, company: row.companyName, city: row.city, temperature: row.temperature, score: row.leadScore, reason: (row.insight as any)?.scoreReason ?? null, summary: (row.insight as any)?.summary ?? null, capturedBy: row.capturedByName, capturedAt: row.capturedAt.toISOString() }));
  const { result } = await executeAiCall('ask', 'answerQuestion', async (ai, modelId) => {
    const response = await ai.models.generateContent({ model: modelId, contents: [{ role: 'user', parts: [{ text: `Question: ${question}\n\nYou have been given ${safeRows.length} of ${total} matching leads.\n\nAuthoritative matching rows (use only these rows; never invent or mention another lead):\n${JSON.stringify(safeRows)}` }] }], config: { systemInstruction: 'Answer in concise plain text for a sales manager. Name only leads in the supplied rows and explain why. NEVER state a count, total, percentage or any other figure the reader could mistake for a measurement - the interface shows the true totals separately, and a number from you would be derived only from the rows you were shown. Describe and prioritise; do not tally. If rows are empty, say nothing matched and suggest a broader question.', temperature: 0.2 } });
    return { result: response.text || 'Nothing matched those filters.' };
  });
  return result;
}

export const POST = handle(async (req) => {
  const { orgId } = await requireManager();
  const body = await req.json().catch(() => null);
  if (!body || typeof body.question !== 'string' || !body.question.trim() || body.question.length > 500) throw new ApiFailure('INVALID_INPUT', 'question is required and must be 500 characters or fewer.');
  const question = body.question.trim();
  const filter = await interpret(question);
  const [rows, matchedCount] = await Promise.all([queryRows(orgId, filter), countMatches(orgId, filter)]);
  const response: AskResponse = {
    answer: await answer(question, rows, matchedCount),
    matchedLeadIds: rows.map((row) => row.id),
    interpretation: interpretationText(filter),
    matchedCount,
    shownCount: rows.length,
  };
  return ok(response);
});
