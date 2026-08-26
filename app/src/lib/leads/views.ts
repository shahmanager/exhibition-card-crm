/**
 * Desk Mode saved views — the answer to "who needs action, what do they want, why now?"
 *
 * Owns the predicates behind the dashboard's segmented views and the counts in the
 * operational summary strip. Pure functions over `LeadSummary`, deliberately: the
 * definition of "needs action" is a product decision that has to be readable, testable,
 * and identical everywhere it is shown. A count in the summary strip that disagrees
 * with the rows the matching view lists destroys trust in the whole screen.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why these run client-side over the loaded page rather than as API filters
 *
 * `GET /api/leads` filters on indexed columns (temperature, stage, needsReview). Two of
 * the views below depend on `intentType`, which lives inside the `insight` JSON blob and
 * has no index — filtering it server-side would mean either a JSON scan per request or a
 * schema migration, and this slice is explicitly not allowed to change query behaviour
 * (docs/PROJECT_STATUS.md, work package A2).
 *
 * The exhibition ceiling makes that safe: the dashboard loads `limit=200`, which is also
 * the API maximum, so at ≤200 leads the loaded page *is* the whole org. Above 200 the
 * counts describe the newest 200 only — which is why `isCapped()` exists and why the
 * dashboard says so on screen instead of quietly under-counting.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { LeadSummary } from '@/types';

export type DeskView = 'action' | 'orders' | 'hot' | 'review' | 'all';

/** Matches the `limit=200` the dashboard requests and the API's own maximum. */
export const DESK_VIEW_PAGE_SIZE = 200;

export const DESK_VIEWS: Array<{ id: DeskView; label: string; hint: string }> = [
  { id: 'action', label: 'Needs action', hint: 'Open leads with a next step or money on the table' },
  { id: 'orders', label: 'Orders', hint: 'Confirmed and soft orders' },
  { id: 'hot', label: 'Hot', hint: 'Hot priority or hot enquiry' },
  { id: 'review', label: 'Review', hint: 'Low-confidence extraction, duplicates, and failures' },
  { id: 'all', label: 'All', hint: 'Every captured lead' },
];

/** Stages where the lead is still live work. WON and LOST are finished. */
const OPEN_STAGES = new Set(['NEW', 'CONTACTED', 'QUALIFIED']);

/** Intents that represent stated commercial commitment rather than curiosity. */
const ORDER_INTENTS = new Set(['CONFIRMED_ORDER', 'SOFT_ORDER']);

/** Order-class intent plus the strongest enquiry — the set worth interrupting a day for. */
const URGENT_INTENTS = new Set(['CONFIRMED_ORDER', 'SOFT_ORDER', 'HOT_ENQUIRY']);

export function isOrder(lead: LeadSummary): boolean {
  return lead.intentType !== null && ORDER_INTENTS.has(lead.intentType);
}

export function isHot(lead: LeadSummary): boolean {
  return lead.temperature === 'HOT' || lead.intentType === 'HOT_ENQUIRY';
}

/**
 * A lead a manager still has to do something about.
 *
 * Open stage AND (an explicit next action OR commercial urgency). The stage clause is
 * what stops the view filling with WON and LOST rows, which is the failure mode of a
 * plain "has a next action" filter — a won order keeps its next action forever.
 */
export function needsAction(lead: LeadSummary): boolean {
  if (!OPEN_STAGES.has(lead.stage)) return false;
  const hasNextAction = Boolean(lead.nextAction?.trim());
  const urgent = lead.intentType !== null && URGENT_INTENTS.has(lead.intentType);
  return hasNextAction || urgent;
}

/**
 * A lead a human must look at before it can be trusted.
 * FAILED is included: an extraction that never ran needs a person just as much as a
 * low-confidence one, and it is otherwise reachable only by scrolling the full list.
 */
export function needsReview(lead: LeadSummary): boolean {
  return lead.needsReview || lead.processingStatus === 'FAILED';
}

export function matchesView(view: DeskView, lead: LeadSummary): boolean {
  switch (view) {
    case 'action':
      return needsAction(lead);
    case 'orders':
      return isOrder(lead);
    case 'hot':
      return isHot(lead);
    case 'review':
      return needsReview(lead);
    case 'all':
      return true;
  }
}

export function filterByView(view: DeskView, leads: LeadSummary[]): LeadSummary[] {
  return view === 'all' ? leads : leads.filter((lead) => matchesView(view, lead));
}

export function countByView(leads: LeadSummary[]): Record<DeskView, number> {
  const counts: Record<DeskView, number> = { action: 0, orders: 0, hot: 0, review: 0, all: leads.length };
  for (const lead of leads) {
    if (needsAction(lead)) counts.action += 1;
    if (isOrder(lead)) counts.orders += 1;
    if (isHot(lead)) counts.hot += 1;
    if (needsReview(lead)) counts.review += 1;
  }
  return counts;
}

/**
 * True when the loaded page is full, so counts describe the newest 200 leads rather
 * than the organisation. The dashboard renders this as a sentence; silent truncation
 * reads as "covered everything" when it did not.
 */
export function isCapped(leads: LeadSummary[]): boolean {
  return leads.length >= DESK_VIEW_PAGE_SIZE;
}
