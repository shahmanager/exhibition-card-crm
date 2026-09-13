import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();
const updatedAt = () => integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const crmOutbox = sqliteTable('crm_outbox', {
  id: id('id'),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  clientLeadId: text('client_lead_id').notNull(),
  operation: text('operation', { enum: ['UPSERT_COMPANY_PERSON'] }).default('UPSERT_COMPANY_PERSON').notNull(),
  status: text('status', { enum: ['PENDING', 'FAILED', 'SENT'] }).default('PENDING').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('crm_outbox_capture_idx').on(t.clientLeadId),
  index('crm_outbox_status_idx').on(t.status, t.createdAt),
]);

export const crmSyncState = sqliteTable('crm_sync_state', {
  clientLeadId: text('client_lead_id').primaryKey(),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  status: text('status', { enum: ['SYNC_PENDING', 'SYNC_FAILED', 'SYNCED'] }).default('SYNC_PENDING').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('crm_sync_state_org_status_idx').on(t.orgId, t.status)]);
