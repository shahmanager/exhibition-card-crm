import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const evidenceItems = sqliteTable('evidence_items', {
  id: id('id'),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  clientLeadId: text('client_lead_id').notNull(),
  kind: text('kind', { enum: ['CARD_PHOTO', 'VOICE', 'WRITTEN_NOTE'] }).notNull(),
  storageKey: text('storage_key').notNull(),
  mimeType: text('mime_type').notNull(),
  bytes: integer('bytes').notNull(),
  transcriptText: text('transcript_text'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('evidence_items_key_idx').on(t.storageKey),
  index('evidence_items_lead_idx').on(t.leadId, t.kind),
]);
