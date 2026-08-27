/**
 * The platform layer — connections and org profiles.
 *
 * Separate from both `schema.ts` (the live capture path) and `commercial.ts` (the trade
 * data) because it is about the *tenant* rather than about their business: who signed
 * up, what they told us, and which of their systems they have hooked up.
 *
 * Matches `migrations/0003_platform_onboarding.sql` exactly.
 *
 * NO SECRET IS STORED HERE. `secretRef` is the name of an environment variable, never
 * its value — see the migration header for why that distinction is load-bearing.
 */

import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import { orgs, users } from './schema';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

/** The connector kinds the platform knows about. Mirrors the CHECK in migration 0003. */
export const CONNECTION_KINDS = [
  'TALLY',
  'WHATSAPP',
  'CALL_RECORDINGS',
  'EMAIL',
  'CATALOGUE',
  'GST',
] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];

/**
 * Stored statuses only.
 *
 * `NOT_CONNECTED` is deliberately absent: a connector with no row is not connected, and
 * materialising six rows of absence per org would make "which integrations does this
 * client actually use?" a question about rows rather than about reality.
 */
export const CONNECTION_STATUSES = ['REQUESTED', 'CONNECTED', 'ERROR', 'PAUSED'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const connections = sqliteTable('connections', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: CONNECTION_KINDS }).notNull(),
  status: text('status', { enum: CONNECTION_STATUSES }).default('REQUESTED').notNull(),
  displayName: text('display_name'),
  configJson: text('config_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  secretRef: text('secret_ref'),
  requestedById: text('requested_by_id').references(() => users.id),
  lastSyncAt: integer('last_sync_at', { mode: 'timestamp_ms' }),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('connections_org_kind_idx').on(t.orgId, t.kind),
  index('connections_org_status_idx').on(t.orgId, t.status),
]);

export const PLANS = ['TRIAL', 'STANDARD', 'PLUS'] as const;
export type Plan = (typeof PLANS)[number];

export const orgProfiles = sqliteTable('org_profiles', {
  orgId: text('org_id').primaryKey().notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  industry: text('industry'),
  city: text('city'),
  sells: text('sells'),
  teamSize: integer('team_size'),
  plan: text('plan', { enum: PLANS }).default('TRIAL').notNull(),
  onboardedAt: integer('onboarded_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
