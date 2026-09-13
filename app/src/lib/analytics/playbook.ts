/**
 * What to say when you phone this customer.
 *
 * The client asked for "scripts for sales people to follow for a given customer, based on
 * the CRM". This builds one — deterministically, from stored rows and the hand-authored
 * compatibility map. No model writes any part of it.
 *
 * That is not squeamishness about models; it is what makes the script usable. A
 * generated script is fluent and occasionally invents a product the customer cannot run
 * or a gap that is not there, and a salesperson who is contradicted by a customer once
 * stops opening the screen. A script assembled from facts is blunter and always true:
 * every sentence traces to an invoice date, an installed machine, or the compatibility
 * matrix.
 *
 * The output is short on purpose. Nobody reads eleven bullet points with a phone ringing.
 */

import { compatibleWith, findSku, type CatalogItem } from '@/lib/products/catalog';
import type { ReorderEstimate } from './reorder';

export interface PlaybookInput {
  customerName: string;
  channel: 'DIRECT' | 'DEALER' | 'DISTRIBUTOR' | 'UNKNOWN';
  reorder: ReorderEstimate;
  /** SKUs of machines recorded on site. */
  machineSkus: readonly string[];
  /** SKUs this customer has actually bought, however long ago. */
  purchasedSkus: readonly string[];
  /** Their most-ordered consumable, by line count. */
  topProductName: string | null;
  /** The most recent conversation summary, if there is one. */
  lastConversation: { summary: string | null; daysAgo: number } | null;
  lifetimePaise: number;
}

export interface Opportunity {
  sku: string;
  name: string;
  /** Why this customer specifically. Always cites the machine or the purchase. */
  because: string;
}

export interface CallPlan {
  /** One line: the reason this call is on today's list at all. */
  why: string;
  /** The opening, in words a person would actually say. */
  opening: string;
  /** Things to establish, in order. */
  ask: string[];
  /** Products worth raising, each justified by what they already run. */
  offer: Opportunity[];
  /** Facts to have in mind. Never invented; each is a stored row. */
  know: string[];
  /** True when there is genuinely no reason to call today. */
  quiet: boolean;
}

/**
 * Build the plan.
 *
 * Failure mode worth naming: a customer with no order history produces a plan that says
 * so rather than a generic sales script. "We do not know what they buy" is useful; a
 * script pretending to knowledge is worse than silence because it will be read aloud.
 */
export function buildCallPlan(input: PlaybookInput): CallPlan {
  const { reorder } = input;
  const know: string[] = [];
  const ask: string[] = [];

  const machines = input.machineSkus
    .map((sku) => findSku(sku))
    .filter((item): item is CatalogItem => Boolean(item));

  if (machines.length > 0) {
    know.push(`They run ${machines.map((m) => m.name).join(' and ')}.`);
  } else {
    // Not knowing the machine is itself the most valuable thing to fix on the call:
    // without it, nothing can be recommended with confidence, ever.
    ask.push('Which printer are they actually running? Nothing can be recommended until this is on the record.');
  }

  if (input.topProductName) know.push(`They usually buy ${input.topProductName}.`);
  if (input.lifetimePaise > 0) {
    know.push(`They have bought ${formatRupees(input.lifetimePaise)} from you over the whole relationship.`);
  }
  if (input.channel === 'DEALER' || input.channel === 'DISTRIBUTOR') {
    know.push(
      'They are a dealer, so their order timing reflects their stock levels rather than a machine running out. ' +
        'Ask what their customers are asking for.',
    );
  }
  if (input.lastConversation?.summary) {
    know.push(`Last conversation, ${describeDays(input.lastConversation.daysAgo)}: ${input.lastConversation.summary}`);
  }

  const offer = findOpportunities(machines, input.purchasedSkus);

  // The reason to call, in descending order of how much it matters commercially.
  if (reorder.status === 'LAPSED') {
    ask.unshift('Are they still running the machine at all?');
    ask.push('If they are buying elsewhere, what changed — price, delivery time, or a problem nobody told us about?');
    return {
      why: `Silent for ${reorder.daysSinceLast} days against a usual ${reorder.medianIntervalDays}-day rhythm.`,
      opening:
        `"${input.customerName}? It has been a while since your last order — I wanted to check the machine is running alright."` +
        ' Open with the machine, not with the order. A customer who has moved supplier will say so once they are talking.',
      ask,
      offer,
      know,
      quiet: false,
    };
  }

  if (reorder.status === 'DUE') {
    ask.unshift('How much stock do they have left?');
    return {
      why: `${reorder.daysOverdue} days past their usual ${reorder.medianIntervalDays}-day gap.`,
      opening:
        `"You normally order about every ${reorder.medianIntervalDays} days and it has been ${reorder.daysSinceLast} — ` +
        `are you getting low?" Say the number. It shows you are paying attention to them specifically.`,
      ask,
      offer,
      know,
      quiet: false,
    };
  }

  if (reorder.status === 'INSUFFICIENT_DATA') {
    ask.unshift('What are they printing, on what, and how often?');
    return {
      why: reorder.insufficient
        ? `Only ${reorder.insufficient.have} order${reorder.insufficient.have === 1 ? '' : 's'} on record — not enough to know their rhythm.`
        : 'No order history yet.',
      opening:
        `"I am just making sure we have your details right."` +
        ' There is no rhythm to refer to yet, so this call is for learning what they run, not for closing.',
      ask,
      offer,
      know,
      quiet: false,
    };
  }

  // ON_RHYTHM. Calling to sell them what they are about to order anyway is a nuisance
  // call, and saying so is more useful than manufacturing a reason.
  return {
    why: `Ordering on schedule — about every ${reorder.medianIntervalDays} days, last one ${reorder.daysSinceLast} days ago.`,
    opening:
      offer.length > 0
        ? `"While I have you — are you still doing everything by hand on the second line?" There is no reorder reason to call, so only call if the opportunity below is worth their time.`
        : 'Nothing to chase. They are ordering on time and there is nothing new to offer them.',
    ask,
    offer,
    know,
    quiet: offer.length === 0,
  };
}

/**
 * Adjacent products this customer could actually use.
 *
 * Derived from the compatibility matrix, not from "customers like you also bought". At a
 * few hundred customers an association rule is noise; a matrix that says which cartridge
 * physically fits which printer is a fact on day one. It also cannot embarrass a
 * salesperson by suggesting something the customer's machine will not take.
 */
export function findOpportunities(
  machines: readonly CatalogItem[],
  purchasedSkus: readonly string[],
): Opportunity[] {
  const owned = new Set(purchasedSkus);
  const seen = new Set<string>();
  const opportunities: Opportunity[] = [];

  for (const machine of machines) {
    for (const fit of compatibleWith(machine.sku)) {
      if (owned.has(fit.sku) || seen.has(fit.sku)) continue;
      seen.add(fit.sku);
      opportunities.push({
        sku: fit.sku,
        name: fit.name,
        because: `Fits the ${machine.name} they already run, and they have never bought it.`,
      });
    }
  }

  return opportunities;
}

/** Indian formatting, matching `lib/number.ts`. Kept simple: this is prose, not a figure. */
function formatRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (rupees >= 10_000_000) return `₹${(rupees / 10_000_000).toFixed(2)} crore`;
  if (rupees >= 100_000) return `₹${(rupees / 100_000).toFixed(2)} lakh`;
  return `₹${rupees.toLocaleString('en-IN')}`;
}

function describeDays(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months === 1 ? 'about a month ago' : `about ${months} months ago`;
}
