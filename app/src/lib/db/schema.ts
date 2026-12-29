/**
 * CardDesk database schema (Drizzle / Cloudflare D1).
 *
 * The public field contract is unchanged from the original Postgres schema. SQLite
 * stores dates as epoch milliseconds, booleans as integers, and AI output as JSON text;
 * Drizzle maps those values back to the existing application types.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { CardExtraction, ConversationInsight } from '@/types';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const orgs = sqliteTable('orgs', {
  id: id('id'), name: text('name').notNull(), createdAt: createdAt(),
});

export const users = sqliteTable('users', {
  id: id('id'),
  orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  role: text('role', { enum: ['collector', 'manager'] }).notNull(),
  email: text('email'), passwordHash: text('password_hash'), pinHash: text('pin_hash'),
  active: integer('active', { mode: 'boolean' }).default(true).notNull(),
  lastSyncAt: integer('last_sync_at', { mode: 'timestamp_ms' }), createdAt: createdAt(),
}, (t) => [uniqueIndex('users_org_email_idx').on(t.orgId, t.email), index('users_org_role_idx').on(t.orgId, t.role)]);

export const sessions = sqliteTable('sessions', {
  id: id('id'),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex('sessions_token_idx').on(t.tokenHash), index('sessions_user_idx').on(t.userId)]);

export const events = sqliteTable('events', {
  id: id('id'), orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(), venue: text('venue'), startsOn: text('starts_on').notNull(),
  endsOn: text('ends_on').notNull(), isActive: integer('is_active', { mode: 'boolean' }).default(false).notNull(),
  createdAt: createdAt(),
}, (t) => [index('events_org_active_idx').on(t.orgId, t.isActive)]);

export const leads = sqliteTable('leads', {
  id: id('id'), orgId: text('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  eventId: text('event_id').notNull().references(() => events.id), clientLeadId: text('client_lead_id').notNull(),
  capturedById: text('captured_by_id').notNull().references(() => users.id), capturedByName: text('captured_by_name').notNull(),
  capturedAt: integer('captured_at', { mode: 'timestamp_ms' }).notNull(),
  noteTranscript: text('note_transcript'), noteLanguage: text('note_language'), noteTranscriptEn: text('note_transcript_en'),
  extraction: text('extraction', { mode: 'json' }).$type<CardExtraction | null>(),
  insight: text('insight', { mode: 'json' }).$type<ConversationInsight | null>(),
  fullName: text('full_name'), companyName: text('company_name'), city: text('city'),
  primaryPhone: text('primary_phone'), primaryEmail: text('primary_email'),
  temperature: text('temperature', { enum: ['HOT', 'WARM', 'COLD'] }), leadScore: integer('lead_score'),
  processingStatus: text('processing_status', { enum: ['PENDING', 'PROCESSING', 'DONE', 'FAILED'] }).default('PENDING').notNull(),
  processingError: text('processing_error'), processedAt: integer('processed_at', { mode: 'timestamp_ms' }),
  processingAttempts: integer('processing_attempts').default(0).notNull(),
  stage: text('stage', { enum: ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'] }).default('NEW').notNull(),
  verified: integer('verified', { mode: 'boolean' }).default(false).notNull(),
  needsReview: integer('needs_review', { mode: 'boolean' }).default(false).notNull(),
  duplicateOfLeadId: text('duplicate_of_lead_id'), createdAt: createdAt(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
}, (t) => [
  uniqueIndex('leads_client_id_idx').on(t.clientLeadId), index('leads_org_captured_idx').on(t.orgId, t.capturedAt),
  index('leads_org_temp_idx').on(t.orgId, t.temperature), index('leads_org_status_idx').on(t.orgId, t.processingStatus),
  index('leads_phone_idx').on(t.orgId, t.primaryPhone), index('leads_email_idx').on(t.orgId, t.primaryEmail),
]);

export const leadAssets = sqliteTable('lead_assets', {
  id: id('id'), leadId: text('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['CARD_IMAGE', 'VOICE_NOTE'] }).notNull(), storageKey: text('storage_key').notNull(),
  mimeType: text('mime_type').notNull(), bytes: integer('bytes').notNull(), createdAt: createdAt(),
}, (t) => [index('lead_assets_lead_idx').on(t.leadId)]);

export const leadActivities = sqliteTable('lead_activities', {
  id: id('id'), leadId: text('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  authorId: text('author_id').references(() => users.id), authorName: text('author_name').notNull(),
  kind: text('kind', { enum: ['NOTE', 'SYSTEM'] }).notNull(), body: text('body').notNull(), createdAt: createdAt(),
}, (t) => [index('lead_activities_lead_idx').on(t.leadId, t.createdAt)]);

/**
 * BOP360 bridge sync state (migration 0002). One row per lead, written only
 * when a forward to BOP360 is attempted. CardDesk processing status is
 * untouched: a SENT/FAILED bridge row never changes PENDING/DONE/FAILED.
 */
export const bop360Sync = sqliteTable('bop360_sync', {
  leadId: text('lead_id').primaryKey().references(() => leads.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['PENDING', 'SENT', 'LINKED', 'FAILED'] }).default('PENDING').notNull(),
  bop360CaptureId: text('bop360_capture_id'),
  attempts: integer('attempts').default(0).notNull(),
  lastError: text('last_error'),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
}, (t) => [index('bop360_sync_status_idx').on(t.status)]);

export const erpnextLeadOutbox = sqliteTable('erpnext_lead_outbox', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  leadId: text('lead_id').notNull(),
  clientLeadId: text('client_lead_id').notNull(),
  revision: integer('revision').notNull(), orgId: text('org_id').notNull(), eventId: text('event_id').notNull(),
  eventName: text('event_name').notNull(), capturedById: text('captured_by_id').notNull(), capturedAt: integer('captured_at').notNull(),
  fullName: text('full_name'), companyName: text('company_name'), primaryPhone: text('primary_phone'), primaryEmail: text('primary_email'),
  temperature: text('temperature'), interest: text('interest'), note: text('note'), createdAt: createdAt(),
}, (t) => [uniqueIndex('erpnext_outbox_lead_revision_idx').on(t.leadId, t.revision), index('erpnext_outbox_org_seq_idx').on(t.orgId, t.seq)]);
