/**
 * The connector registry — what a client can plug into CardDesk, and what each one
 * switches on.
 *
 * Owns the honest half of the sales conversation. Every entry states, in the client's
 * own terms, three things: what we need from them, what stops being guesswork once it is
 * connected, and what the product does in the meantime. A connector page that lists
 * logos and says "integrations available" is how software gets bought and then
 * abandoned; this one says which screen is dark and why.
 *
 * A static registry rather than rows in a table because these are code: each kind has a
 * sync implementation, or does not exist. The database records only that a given org has
 * asked for one and whether it is working. `CONNECTION_KINDS` in `db/platform.ts` and
 * the CHECK constraint in migration 0003 must agree with the keys here — the guard test
 * in `tests/connections-registry.test.ts` asserts it.
 *
 * `secretEnv` names the environment variable that must hold the credential. It is a
 * name, never a value, and this module never reads it: whether a secret is present is a
 * server-side question answered in `status.ts`, so that a client bundle can import the
 * catalogue without importing the shape of our secrets.
 */

import type { ConnectionKind } from '@/lib/db/platform';

export interface Connector {
  kind: ConnectionKind;
  name: string;
  /** One line, in the client's words, for the connections list. */
  summary: string;
  /** What we need from them to switch it on. Plain steps, not API vocabulary. */
  needs: readonly string[];
  /** What becomes true once it is connected. Never aspirational — only shipped screens. */
  unlocks: readonly string[];
  /** What the product does while this is not connected. Honesty about the dark screen. */
  withoutIt: string;
  /** The environment variable holding the credential. A name only. */
  secretEnv: string | null;
  /**
   * Whether the sync implementation exists yet. `PLANNED` connectors are listed because
   * the client asked for them and needs to see them on the roadmap — but they are
   * labelled, never made to look available.
   */
  readiness: 'AVAILABLE' | 'PLANNED';
  /** Roughly how often data arrives, for the "last synced" line to be judged against. */
  cadence: string;
}

export const CONNECTORS: readonly Connector[] = [
  {
    kind: 'TALLY',
    name: 'Tally',
    summary: 'Customers, invoices and outstanding balances from the accounting PC.',
    needs: [
      'The office PC that runs Tally, switched on during office hours',
      'A one-time install of the CardDesk relay on that PC',
      'Tally left in a state where the relay can read the company (no password change needed)',
    ],
    unlocks: [
      'Reorder timing for every customer, from real invoice dates',
      'Lifetime value and revenue at risk',
      'Which customers have gone quiet, ranked by what they were worth',
    ],
    withoutIt:
      'The customer book stays empty. Reorder analytics cannot be estimated from anything else — an invoice date is the only honest source for when someone last bought.',
    secretEnv: 'TALLY_RELAY_TOKEN',
    readiness: 'PLANNED',
    cadence: 'Every 15 minutes during office hours',
  },
  {
    kind: 'CALL_RECORDINGS',
    name: 'Call recordings',
    summary: 'Sales calls transcribed and filed against the customer they were about.',
    needs: [
      'Call recording switched on for the sales handsets',
      'Recordings syncing to one Google Drive folder',
      'Read access to that folder for the CardDesk service account',
    ],
    unlocks: [
      'Every call transcribed, in Hindi, Marathi or English, and attached to the customer',
      'What was promised on a call, searchable months later',
      'Follow-ups raised from the call itself rather than from memory',
    ],
    withoutIt:
      'Calls stay in the heads of the people who made them. Nothing on a customer record shows what was actually discussed, and the sales history is whatever someone remembers to type.',
    secretEnv: 'GOOGLE_DRIVE_SERVICE_ACCOUNT',
    readiness: 'PLANNED',
    cadence: 'Every 10 minutes',
  },
  {
    kind: 'WHATSAPP',
    name: 'WhatsApp Business',
    summary: 'Customer messages on the customer record, and approved replies going out.',
    needs: [
      'A WhatsApp Business account on a number the team already uses',
      'Meta Business verification for that number',
      'Message templates approved for the reminders you want to send',
    ],
    unlocks: [
      'Incoming messages matched to the customer and shown on their record',
      'Reorder reminders sent — after a person approves each one',
    ],
    withoutIt:
      'Reorder reminders are a list to work through by hand. The list is still correct; sending is still manual.',
    secretEnv: 'WHATSAPP_ACCESS_TOKEN',
    readiness: 'PLANNED',
    cadence: 'Live, as messages arrive',
  },
  {
    kind: 'EMAIL',
    name: 'Email',
    summary: 'Enquiries and quotes filed against the right customer automatically.',
    needs: ['The shared sales mailbox', 'App-password or OAuth access to read it'],
    unlocks: [
      'Enquiries landing as leads without anyone retyping them',
      'Quote and order threads on the customer record',
    ],
    withoutIt: 'Email enquiries are entered by hand, or missed.',
    secretEnv: 'EMAIL_INBOX_CREDENTIAL',
    readiness: 'PLANNED',
    cadence: 'Every 5 minutes',
  },
  {
    kind: 'CATALOGUE',
    name: 'Product catalogue',
    summary: 'Your printers, cartridges and spares, so the system knows what fits what.',
    needs: ['A price list or product export, in any format — a spreadsheet is fine'],
    unlocks: [
      'Cartridges matched to the machine a customer actually runs',
      'Cross-sell suggestions that are physically possible for that customer',
      'Product names recognised in call transcripts and notes',
    ],
    withoutIt:
      'CardDesk ships with a starter catalogue built from your website. It is enough to demonstrate matching and not enough to quote from.',
    secretEnv: null,
    readiness: 'AVAILABLE',
    cadence: 'On upload',
  },
  {
    kind: 'GST',
    name: 'GST portal',
    summary: 'GSTIN verification and filing status for the businesses you sell to.',
    needs: ['GST portal API credentials, or a GSP subscription'],
    unlocks: [
      'GSTINs verified against the register rather than merely well-formed',
      'A warning before invoicing a customer whose registration has lapsed',
    ],
    withoutIt:
      'A GSTIN is checked for shape and checksum only. That catches typing mistakes, not a cancelled registration.',
    secretEnv: 'GST_API_KEY',
    readiness: 'PLANNED',
    cadence: 'On demand',
  },
];

export const CONNECTOR_BY_KIND: Readonly<Record<ConnectionKind, Connector>> =
  Object.fromEntries(CONNECTORS.map((c) => [c.kind, c])) as Record<ConnectionKind, Connector>;

export function connector(kind: ConnectionKind): Connector {
  const found = CONNECTOR_BY_KIND[kind];
  if (!found) throw new Error(`Unknown connector kind: ${kind}`);
  return found;
}
