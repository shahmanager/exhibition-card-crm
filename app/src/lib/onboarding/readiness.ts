/**
 * Setup readiness — what a new organisation still has to do before the platform is
 * worth anything to them.
 *
 * Computed from facts every time, never stored. A stored checklist drifts: someone
 * deletes the last collector and the tick stays green, or a client marks a step done to
 * clear the badge and the screen now lies about their own data. Counting the rows costs
 * a handful of milliseconds and cannot go stale.
 *
 * The order is the order a client should actually work in, which is not the order the
 * engineering was done in: get your people in first (that is free and immediate), then
 * your catalogue (one spreadsheet), then the accounting connection (needs an IT visit),
 * then call recording (needs handsets configured). Putting the hardest step first is how
 * onboarding stalls in week one.
 *
 * `blocking` marks the steps without which a whole screen stays dark, as opposed to the
 * ones that merely make it better. Only blocking steps hold back the "ready" verdict —
 * a client who never uploads a catalogue still has a working CRM.
 */

export interface ReadinessInput {
  /** Users in the org, including the person who signed up. */
  userCount: number;
  /** Customers, however they arrived: sync, import or by hand. */
  partyCount: number;
  /** Products beyond the starter catalogue we ship. */
  productCount: number;
  /** Orders on record. Reorder analytics needs these and nothing else will do. */
  orderCount: number;
  /** Connector kinds currently resolving to CONNECTED. */
  liveConnectorCount: number;
  /** Leads captured. The exhibition path, which works with no setup at all. */
  leadCount: number;
}

export interface ReadinessStep {
  id: 'team' | 'catalogue' | 'customers' | 'orders' | 'connections';
  title: string;
  /** Why it matters, in one sentence a business owner would accept. */
  why: string;
  done: boolean;
  blocking: boolean;
  /** Where to go to do it. */
  href: string;
  action: string;
}

export interface Readiness {
  steps: ReadinessStep[];
  doneCount: number;
  /** True when every blocking step is done. */
  ready: boolean;
  /** The one thing to do next, or null when there is nothing left. */
  next: ReadinessStep | null;
  /**
   * What the client can do *right now*, regardless of setup. Stated because a new
   * workspace that shows only a to-do list reads as broken, and the capture path
   * genuinely works from the first minute.
   */
  usableToday: string;
}

export function assessReadiness(input: ReadinessInput): Readiness {
  const steps: ReadinessStep[] = [
    {
      id: 'team',
      title: 'Add your team',
      why: 'Everyone who talks to a customer needs their own login, or the record of who did what is worthless.',
      done: input.userCount > 1,
      blocking: false,
      href: '/team',
      action: 'Invite the sales team',
    },
    {
      id: 'catalogue',
      title: 'Load your product list',
      why: 'Without it, the system cannot tell which cartridge fits which machine, so it cannot suggest anything.',
      done: input.productCount > 0,
      blocking: false,
      href: '/settings/import',
      action: 'Upload a price list',
    },
    {
      id: 'customers',
      title: 'Bring in your customers',
      why: 'The CRM has nothing to show until it knows who you sell to.',
      done: input.partyCount > 0,
      blocking: true,
      href: '/settings/import',
      action: 'Import your customer list',
    },
    {
      id: 'orders',
      title: 'Bring in your order history',
      why: 'Reorder timing is measured from real invoice dates. There is no other honest source for it.',
      done: input.orderCount > 0,
      blocking: true,
      href: '/settings/import',
      action: 'Import your invoices',
    },
    {
      id: 'connections',
      title: 'Connect a live system',
      why: 'A one-time import goes stale in a week. A connection keeps the numbers true without anyone typing.',
      done: input.liveConnectorCount > 0,
      blocking: false,
      href: '/settings',
      action: 'Choose what to connect',
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const ready = steps.every((s) => s.done || !s.blocking);
  const next = steps.find((s) => !s.done && s.blocking) ?? steps.find((s) => !s.done) ?? null;

  return { steps, doneCount, ready, next, usableToday: usableToday(input) };
}

function usableToday(input: ReadinessInput): string {
  if (input.orderCount > 0 && input.partyCount > 0) {
    return 'Everything is connected. The customer book is live and reorder timing is being computed from your own invoices.';
  }
  if (input.partyCount > 0) {
    return 'Your customers are here. Reorder timing stays quiet until order history arrives — it will not be guessed from anything else.';
  }
  if (input.leadCount > 0) {
    return 'Card capture is working and your leads are safe. The customer book fills up once your accounting system is connected.';
  }
  return 'Card capture works right now with no setup: open it on a phone, photograph a visiting card, and the details are extracted and filed.';
}
