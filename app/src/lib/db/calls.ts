import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();
const updatedAt = () => integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const callSources = sqliteTable('call_sources', {
  id: id('id'),
  orgId: text('org_id').notNull(),
  userId: text('user_id').notNull(),
  source: text('source', { enum: ['ANDROID_AUTO', 'IPHONE_MANUAL', 'NONE'] }).notNull(),
  folderId: text('folder_id'),
  lastCursor: text('last_cursor'),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('call_sources_org_user_idx').on(t.orgId, t.userId)]);
