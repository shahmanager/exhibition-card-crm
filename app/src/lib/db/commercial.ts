/**
 * The commercial spine — parties, products, machines, orders, interactions.
 *
 * Kept in its own file rather than appended to `schema.ts` because it is a different
 * layer with a different lifecycle: `schema.ts` holds the exhibition capture path that is
 * already live and must not move, while everything here is new, additive, and mirrors or
 * extends what the accounting system knows.
 *
 * Matches `migrations/0002_commercial_spine.sql` exactly. That migration is additive —
 * it creates tables and alters nothing — so applying it cannot lose a row, and the
 * rollback is a DROP of these seven tables.
 *
 * Money is stored in paise as integers. Floating-point rupees is a rounding bug waiting
 * for a reconciliation meeting with the client's accountant.
 */

import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import { leads, orgs, users } from './schema';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

/**
 * A business we trade with.
 *
 * `channel` is commercially load-bearing, not a label: a dealer's reorder rhythm measures
 * their stocking policy rather than end demand, so every metric is reported per channel
 * and never pooled. `segment` decides ink chemistry, which makes it a real analytic
 * dimension for this client.
 */
export const parties = sqliteTable('parties', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  channel: text('channel', { enum: ['DIRECT', 'DEALER', 'DISTRIBUTOR', 'UNKNOWN'] }).default('DIRECT').notNull(),
  city: text('city'),
  state: text('state'),
  gstin: text('gstin'),
  segment: text('segment', {
    enum: ['PHARMA', 'FMCG', 'FURNITURE', 'CORRUGATED', 'LOGISTICS', 'SMARTCARD', 'OTHER'],
  }),
  ownerUserId: text('owner_user_id').references(() => users.id),
  externalRef: text('external_ref'),
  sourceSystem: text('source_system'),
  syncedAt: integer('synced_at', { mode: 'timestamp_ms' }),
  notes: text('notes'),
  active: integer('active', { mode: 'boolean' }).default(true).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('parties_org_name_idx').on(t.orgId, t.name),
  index('parties_org_channel_idx').on(t.orgId, t.channel),
  index('parties_org_segment_idx').on(t.orgId, t.segment),
]);

/**
 * How we reach a party.
 *
 * Deliberately NOT unique on (orgId, kind, valueNorm): a company switchboard legitimately
 * belongs to several contacts, and one customer is routinely five to eight numbers.
 * `valueNorm` — E.164 for phones, lowercase for email — is the key an inbound call or
 * WhatsApp thread uses to find its customer.
 */
export const partyChannels = sqliteTable('party_channels', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  partyId: text('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['PHONE', 'EMAIL', 'WHATSAPP'] }).notNull(),
  value: text('value').notNull(),
  valueNorm: text('value_norm').notNull(),
  personName: text('person_name'),
  role: text('role'),
  isPrimary: integer('is_primary', { mode: 'boolean' }).default(false).notNull(),
  createdAt: createdAt(),
}, (t) => [
  index('party_channels_lookup_idx').on(t.orgId, t.kind, t.valueNorm),
  index('party_channels_party_idx').on(t.partyId),
]);

/**
 * The item master.
 *
 * No price column, deliberately. Price lives in the accounting system, carries an `as of`,
 * and mirroring it into a column here would create a number that goes silently stale.
 */
export const products = sqliteTable('products', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['PRINTER', 'CARTRIDGE', 'SPARE', 'SERVICE'] }).notNull(),
  brand: text('brand'),
  chemistry: text('chemistry', { enum: ['SOLVENT', 'AQUA', 'UV'] }),
  printHeightMm: real('print_height_mm'),
  /** GST Unique Quantity Code. A quantity without a unit is never coerced. */
  uqc: text('uqc').default('NOS').notNull(),
  consumable: integer('consumable', { mode: 'boolean' }).default(false).notNull(),
  active: integer('active', { mode: 'boolean' }).default(true).notNull(),
  externalRef: text('external_ref'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('products_org_sku_idx').on(t.orgId, t.sku),
  index('products_org_kind_idx').on(t.orgId, t.kind),
]);

/**
 * The installed base — which machine a customer actually runs.
 *
 * The spine of a razor-and-blades business. A printer model determines which cartridges a
 * customer can reorder, so without this reorder prediction and cross-sell have no basis.
 */
export const machines = sqliteTable('machines', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  partyId: text('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  productId: text('product_id').references(() => products.id),
  serialNo: text('serial_no'),
  installedOn: integer('installed_on', { mode: 'timestamp_ms' }),
  /** NULL means unknown; consumption is then derived from order history alone. */
  shiftsPerDay: integer('shifts_per_day'),
  status: text('status', { enum: ['ACTIVE', 'IDLE', 'RETIRED', 'UNKNOWN'] }).default('ACTIVE').notNull(),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('machines_party_idx').on(t.partyId),
  index('machines_org_product_idx').on(t.orgId, t.productId),
]);

export const orders = sqliteTable('orders', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  partyId: text('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  docType: text('doc_type', { enum: ['QUOTE', 'ORDER', 'PROFORMA', 'INVOICE', 'CREDIT_NOTE'] })
    .default('INVOICE').notNull(),
  docNo: text('doc_no'),
  orderedOn: integer('ordered_on', { mode: 'timestamp_ms' }).notNull(),
  totalPaise: integer('total_paise'),
  status: text('status', { enum: ['DRAFT', 'CONFIRMED', 'DISPATCHED', 'DELIVERED', 'CANCELLED'] })
    .default('CONFIRMED').notNull(),
  sourceSystem: text('source_system'),
  externalRef: text('external_ref'),
  syncedAt: integer('synced_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('orders_org_party_date_idx').on(t.orgId, t.partyId, t.orderedOn),
  index('orders_org_date_idx').on(t.orgId, t.orderedOn),
  // One document from one source is one order, however many times it is re-synced.
  uniqueIndex('orders_org_external_idx').on(t.orgId, t.sourceSystem, t.externalRef),
]);

export const orderLines = sqliteTable('order_lines', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  orderId: text('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  productId: text('product_id').references(() => products.id),
  /**
   * Kept verbatim even when `productId` resolves, so an unrecognised item is never lost
   * and a mis-resolution stays auditable against what the document actually said.
   */
  description: text('description').notNull(),
  qty: real('qty').notNull(),
  uqc: text('uqc').default('NOS').notNull(),
  unitPricePaise: integer('unit_price_paise'),
  lineTotalPaise: integer('line_total_paise'),
  createdAt: createdAt(),
}, (t) => [
  index('order_lines_order_idx').on(t.orderId),
  index('order_lines_org_product_idx').on(t.orgId, t.productId),
]);

/**
 * The unified conversation record.
 *
 * A call, a WhatsApp thread, an email, a meeting or an exhibition capture all land here,
 * so a customer's history is one timeline regardless of channel. Raw media stays in KV and
 * is referenced by key, never inlined: evidence is immutable (I2), and the transcript is
 * always primary over the model-derived summary beside it.
 */
export const interactions = sqliteTable('interactions', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  partyId: text('party_id').references(() => parties.id, { onDelete: 'set null' }),
  channel: text('channel', { enum: ['CALL', 'WHATSAPP', 'EMAIL', 'MEETING', 'EXHIBITION', 'NOTE'] }).notNull(),
  direction: text('direction', { enum: ['INBOUND', 'OUTBOUND', 'UNKNOWN'] }),
  occurredAt: integer('occurred_at', { mode: 'timestamp_ms' }).notNull(),
  durationSeconds: integer('duration_seconds'),
  peerValue: text('peer_value'),
  peerValueNorm: text('peer_value_norm'),
  mediaKey: text('media_key'),
  mediaMime: text('media_mime'),
  transcript: text('transcript'),
  transcriptLanguage: text('transcript_language'),
  transcriptEn: text('transcript_en'),
  summary: text('summary'),
  insight: text('insight', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  /** An ambiguous match is never silently attached to the nearest-looking customer. */
  matchStatus: text('match_status', { enum: ['MATCHED', 'AMBIGUOUS', 'UNMATCHED', 'MANUAL'] })
    .default('UNMATCHED').notNull(),
  processingStatus: text('processing_status', { enum: ['PENDING', 'PROCESSING', 'DONE', 'FAILED'] })
    .default('PENDING').notNull(),
  processingError: text('processing_error'),
  sourceSystem: text('source_system'),
  /** The connector's own id, so a redelivered item produces one interaction, not two. */
  externalRef: text('external_ref'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('interactions_org_party_date_idx').on(t.orgId, t.partyId, t.occurredAt),
  index('interactions_org_date_idx').on(t.orgId, t.occurredAt),
  index('interactions_peer_idx').on(t.orgId, t.peerValueNorm),
  index('interactions_match_idx').on(t.orgId, t.matchStatus),
  uniqueIndex('interactions_org_external_idx').on(t.orgId, t.sourceSystem, t.externalRef),
]);

/**
 * Links a captured exhibition lead to the party it turned out to be.
 *
 * A separate table rather than a column on `leads`, so migration 0002 stays additive and
 * the live capture path is untouched.
 */
export const leadsPartyLink = sqliteTable('leads_party_link', {
  leadId: text('lead_id').primaryKey().notNull().references(() => leads.id, { onDelete: 'cascade' }),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  partyId: text('party_id').notNull().references(() => parties.id, { onDelete: 'cascade' }),
  linkedById: text('linked_by_id').references(() => users.id),
  linkedAt: integer('linked_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
}, (t) => [index('leads_party_link_party_idx').on(t.partyId)]);
