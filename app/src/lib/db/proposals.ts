import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

const newId = () => crypto.randomUUID();
const id = (name: string) => text(name).primaryKey().$defaultFn(newId);
const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();
const updatedAt = () => integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull();

export const extractionRuns = sqliteTable('extraction_runs', {
  id: id('id'),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  clientLeadId: text('client_lead_id').notNull(),
  runNo: integer('run_no').notNull(),
  modelId: text('model_id').notNull(),
  status: text('status', { enum: ['SUCCEEDED', 'FAILED', 'EMPTY'] }).notNull(),
  error: text('error'),
  createdAt: createdAt(),
}, (t) => [index('extraction_runs_lead_idx').on(t.leadId, t.runNo)]);

export const commercialProposals = sqliteTable('commercial_proposals', {
  id: id('id'),
  orgId: text('org_id').notNull(),
  leadId: text('lead_id').notNull(),
  clientLeadId: text('client_lead_id').notNull(),
  version: integer('version').notNull(),
  payloadJson: text('payload_json').notNull(),
  provenanceJson: text('provenance_json').notNull(),
  status: text('status', { enum: ['PROPOSED', 'CORRECTED', 'SUPERSEDED'] }).default('PROPOSED').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('commercial_proposals_lead_version_idx').on(t.leadId, t.version)]);
