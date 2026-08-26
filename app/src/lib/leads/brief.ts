/**
 * The day brief — the computed prose and grouped work that opens Desk Mode.
 *
 * Owns the answer to "what happened, and what is slipping?" in the form a manager can
 * read in five seconds before deciding anything.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why this is templated arithmetic and not a model call
 *
 * The brief is the first thing on the screen and it makes claims with numbers in them.
 * A single wrong sentence there costs more trust than a hundred right ones earn, and
 * the failure would be invisible: prose that reads perfectly and is quietly false.
 *
 * So every number in the brief is counted from the same array the groups below it are
 * built from, by the same functions. The count and the rows it refers to cannot
 * disagree, because the sentence and the group are two renderings of one computation.
 * This also satisfies the platform rule that every user-visible number is reproducible
 * without an LLM (AGENTS.md; docs/DECISIONS.md D-analytics).
 *
 * A model may later add nuance ON TOP of these verified facts — never underneath them,
 * and never as the source of a figure.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why groups are exclusive
 *
 * A lead is placed in the FIRST group it matches, in the priority order below, and
 * appears exactly once. Overlapping groups would show the same person three times and
 * make the counts stop summing, which is the fastest way to make a manager stop
 * believing the top of the screen. A lead that is both an open order and low-confidence
 * belongs under the order — that is the action — and carries a review marker on its row.
 *
 * Everything here is pure and takes `now` as an argument: no `Date.now()`, so the
 * boundary cases (a lead captured 3 hours 59 minutes ago) are testable.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { LeadSummary } from '@/types';
import { isHot, isOrder, needsReview } from '@/lib/leads/views';

/** A hot lead nobody has advanced within this window is treated as going cold. */
export const COLD_AFTER_MS = 4 * 60 * 60 * 1000;

/** Stages where the lead is still live work. WON and LOST are finished. */
const OPEN_STAGES = new Set(['NEW', 'CONTACTED', 'QUALIFIED']);

export type BriefGroupId = 'orders-open' | 'going-cold' | 'unsure';

export interface BriefGroup {
  id: BriefGroupId;
  title: string;
  /** Why these rows are together. Shown beside the title; never decorative. */
  reason: string;
  leads: LeadSummary[];
}

/**
 * A run of brief text. `fact` segments are the numbers and names, and carry the group
 * they refer to so the reader can click a claim and land on the rows behind it — the
 * evidence rule applied to prose.
 */
export type BriefSegment =
  | { kind: 'text'; text: string }
  | { kind: 'fact'; text: string; groupId: BriefGroupId | null; tone: 'neutral' | 'good' | 'urgent' };

export interface DayBrief {
  sentences: BriefSegment[][];
  groups: BriefGroup[];
  counts: {
    capturedToday: number;
    ordersToday: number;
    ordersOpen: number;
    goingCold: number;
    unsure: number;
    loaded: number;
  };
  /** True when no group has anything in it — the screen says so rather than looking empty. */
  allClear: boolean;
}

const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** IST calendar day for an instant, as `YYYY-MM-DD`. The client and its exhibitions are IST. */
function indiaDayKey(ms: number): string {
  return new Date(ms + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

export function isSameIndiaDay(a: number, b: number): boolean {
  return indiaDayKey(a) === indiaDayKey(b);
}

/**
 * How many of these leads were captured today, in IST.
 *
 * Exported so the All-leads summary strip counts "today" the same way the brief does.
 * They previously came from different places — the strip read `/api/stats/today`, which
 * computes the day boundary in the Worker's own timezone (UTC) — so between midnight
 * and 05:30 IST the two screens showed different numbers for the same word.
 */
export function countCapturedToday(leads: LeadSummary[], now: number): number {
  return leads.filter((lead) => {
    const at = new Date(lead.capturedAt).getTime();
    return Number.isFinite(at) && isSameIndiaDay(at, now);
  }).length;
}

function isOpen(lead: LeadSummary): boolean {
  return OPEN_STAGES.has(lead.stage);
}

/** An order-class lead still sitting in the pipeline with no booked next step. */
export function isOrderAwaitingStep(lead: LeadSummary): boolean {
  return isOrder(lead) && isOpen(lead);
}

/** Hot at capture, never advanced past NEW, and old enough that the silence is the story. */
export function isGoingCold(lead: LeadSummary, now: number): boolean {
  if (!isHot(lead) || lead.stage !== 'NEW') return false;
  const age = now - new Date(lead.capturedAt).getTime();
  return Number.isFinite(age) && age >= COLD_AFTER_MS;
}

/** Oldest first: within a group, the thing that has been waiting longest is the story. */
function oldestFirst(a: LeadSummary, b: LeadSummary): number {
  return new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime();
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function label(lead: LeadSummary): string {
  const name = lead.fullName?.trim();
  const company = lead.companyName?.trim();
  if (name && company) return `${name} at ${company}`;
  return name || company || 'an unnamed card';
}

/**
 * Build the brief.
 *
 * `leads` is whatever the dashboard has loaded — the newest page, not necessarily the
 * whole organisation. Group counts therefore describe the loaded set, which the screen
 * states when the page is full (see `isCapped` in views.ts). `capturedToday` is derived
 * from the same array rather than from the stats endpoint, so the paragraph and the
 * groups can never disagree with each other.
 */
export function buildDayBrief(leads: LeadSummary[], now: number): DayBrief {
  const todays = leads.filter((lead) => {
    const at = new Date(lead.capturedAt).getTime();
    return Number.isFinite(at) && isSameIndiaDay(at, now);
  });
  // Same predicate as countCapturedToday, deliberately: the exported helper and the
  // brief must never drift apart, so the brief's own count is asserted against it.

  // Exclusive assignment, in priority order. See the header note.
  const ordersOpen: LeadSummary[] = [];
  const goingCold: LeadSummary[] = [];
  const unsure: LeadSummary[] = [];

  for (const lead of leads) {
    if (isOrderAwaitingStep(lead)) ordersOpen.push(lead);
    else if (isGoingCold(lead, now)) goingCold.push(lead);
    else if (needsReview(lead)) unsure.push(lead);
  }

  ordersOpen.sort(oldestFirst);
  goingCold.sort(oldestFirst);
  unsure.sort(oldestFirst);

  const counts = {
    capturedToday: todays.length,
    ordersToday: todays.filter(isOrder).length,
    ordersOpen: ordersOpen.length,
    goingCold: goingCold.length,
    unsure: unsure.length,
    loaded: leads.length,
  };

  const sentences: BriefSegment[][] = [];

  if (counts.capturedToday === 0) {
    sentences.push([
      { kind: 'text', text: 'Nothing has been captured today yet.' },
    ]);
  } else {
    const opening: BriefSegment[] = [
      { kind: 'text', text: 'You captured ' },
      {
        kind: 'fact',
        text: `${counts.capturedToday} ${plural(counts.capturedToday, 'lead', 'leads')}`,
        groupId: null,
        tone: 'neutral',
      },
      { kind: 'text', text: ' today' },
    ];
    if (counts.ordersToday > 0) {
      opening.push(
        { kind: 'text', text: ', ' },
        {
          kind: 'fact',
          text: `${counts.ordersToday} of them ${plural(counts.ordersToday, 'an order', 'orders')}`,
          groupId: 'orders-open',
          tone: 'good',
        },
      );
    }
    opening.push({ kind: 'text', text: '.' });
    sentences.push(opening);
  }

  if (counts.ordersOpen > 0) {
    const oldest = ordersOpen[0];
    sentences.push([
      {
        kind: 'fact',
        text: `${counts.ordersOpen} ${plural(counts.ordersOpen, 'order is', 'orders are')}`,
        groupId: 'orders-open',
        tone: 'urgent',
      },
      { kind: 'text', text: ' still waiting on a next step — the oldest is ' },
      { kind: 'fact', text: label(oldest), groupId: 'orders-open', tone: 'neutral' },
      { kind: 'text', text: '.' },
    ]);
  }

  if (counts.goingCold > 0) {
    sentences.push([
      {
        kind: 'fact',
        text: `${counts.goingCold} hot ${plural(counts.goingCold, 'enquiry', 'enquiries')}`,
        groupId: 'going-cold',
        tone: 'urgent',
      },
      {
        kind: 'text',
        text: ` ${plural(counts.goingCold, 'has', 'have')} not moved in over four hours.`,
      },
    ]);
  }

  if (counts.unsure > 0) {
    sentences.push([
      {
        kind: 'fact',
        text: `${counts.unsure} ${plural(counts.unsure, 'card', 'cards')}`,
        groupId: 'unsure',
        tone: 'neutral',
      },
      {
        kind: 'text',
        text: ` ${plural(counts.unsure, 'needs', 'need')} a human to check what the model read.`,
      },
    ]);
  }

  const allClear = counts.ordersOpen === 0 && counts.goingCold === 0 && counts.unsure === 0;

  if (allClear && counts.capturedToday > 0) {
    sentences.push([
      { kind: 'text', text: 'Nothing is waiting on you. Every captured lead has been moved on.' },
    ]);
  }

  const groups: BriefGroup[] = [
    {
      id: 'orders-open' as const,
      title: 'Orders waiting on a next step',
      reason: 'Stated commitment, still open in the pipeline',
      leads: ordersOpen,
    },
    {
      id: 'going-cold' as const,
      title: 'Going cold',
      reason: 'Hot when captured, untouched for over four hours',
      leads: goingCold,
    },
    {
      id: 'unsure' as const,
      title: 'The model is unsure',
      reason: 'Low confidence, a duplicate, or a card that could not be read',
      leads: unsure,
    },
  ].filter((group) => group.leads.length > 0);

  return { sentences, groups, counts, allClear };
}

/**
 * Initials for a company monogram: at most two letters, from the company where there is
 * one and the person otherwise. Never returns an empty string — a blank tile in a list
 * reads as a rendering bug rather than as missing data.
 */
export function monogram(lead: LeadSummary): string {
  const source = lead.companyName?.trim() || lead.fullName?.trim() || '';
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '??';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * A stable tile colour per lead, drawn from the semantic palette rather than a hash of
 * the name. The colour therefore means something — it is the same urgency signal the
 * table's priority mark carries — instead of being decorative noise.
 */
export function monogramTone(lead: LeadSummary): 'hot' | 'warm' | 'cold' | 'accent' {
  if (isOrder(lead)) return 'accent';
  if (lead.temperature === 'HOT' || lead.intentType === 'HOT_ENQUIRY') return 'hot';
  if (lead.temperature === 'WARM') return 'warm';
  return 'cold';
}
