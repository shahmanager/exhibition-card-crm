import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const captureReceipts = sqliteTable('capture_receipts', {
  clientLeadId: text('client_lead_id').primaryKey(),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  receivedAt: integer('received_at', { mode: 'timestamp_ms' }).notNull(),
  deviceCapturedAt: integer('device_captured_at', { mode: 'timestamp_ms' }).notNull(),
  clockSkewMs: integer('clock_skew_ms').notNull(),
  serverDay: text('server_day').notNull(),
  createdAt: createdAt(),
}, (t) => [index('capture_receipts_org_day_idx').on(t.orgId, t.serverDay)]);
