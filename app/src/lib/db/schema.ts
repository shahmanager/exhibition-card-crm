/**
 * CardDesk database schema (Drizzle / Postgres).
 *
 * FROZEN CONTRACT — see docs/AGENT_RULES.md rule 2. Workers query against this; they
 * do not edit it. A missing column is a BLOCKED.md entry for the integrator.
 *
 * Two shapes here deserve explanation:
 *
 * 1. `extraction` and `insight` are jsonb, not flattened columns. They are model
 *    output whose shape will change as prompts are tuned, and every field in them is
 *    optional anyway. Flattening would mean a migration every time the prompt changes.
 *    The fields the dashboard sorts and filters on (temperature, leadScore, fullName,
 *    companyName) ARE denormalised into real columns, because sorting 500 rows by a
 *    jsonb path is slow and awkward. The pipeline writes both.
 *
 * 2. `clientLeadId` carries a unique index. It is the device-generated idempotency key
 *    (docs/DECISIONS.md D6) and is the reason a retried offline upload cannot create a
 *    duplicate lead. Do not remove the constraint to "fix" an insert error — an insert
 *    conflicting here means the retry logic is working.
 */

import {
  pgTable,
  text,
  uuid,
  timestamp,
  boolean,
  integer,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { CardExtraction, ConversationInsight } from '@/types';

export const orgs = pgTable('orgs', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    role: text('role', { enum: ['collector', 'manager'] }).notNull(),

    /** Managers only. Collectors have no email and no password. */
    email: text('email'),
    passwordHash: text('password_hash'),

    /**
     * Collectors only. A 4-digit PIN is low entropy by design (a worker must be able
     * to key it in one-handed), so it is hashed AND scoped to the org, AND the login
     * endpoint is rate-limited per org. Never store the PIN itself.
     */
    pinHash: text('pin_hash'),

    active: boolean('active').default(true).notNull(),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    orgEmailIdx: uniqueIndex('users_org_email_idx').on(t.orgId, t.email),
    orgRoleIdx: index('users_org_role_idx').on(t.orgId, t.role),
  }),
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Hashed, never the raw token — a database dump must not yield live sessions. */
    tokenHash: text('token_hash').notNull(),
    /**
     * Collector sessions are deliberately long-lived (90 days). Logging a booth worker
     * out mid-exhibition loses leads, which violates R2; the mitigation is that a
     * collector token can do nothing but create leads.
     */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    tokenIdx: uniqueIndex('sessions_token_idx').on(t.tokenHash),
    userIdx: index('sessions_user_idx').on(t.userId),
  }),
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    venue: text('venue'),
    startsOn: text('starts_on').notNull(),
    endsOn: text('ends_on').notNull(),
    /** The manager sets this once; collectors never pick an event (D8). */
    isActive: boolean('is_active').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ orgActiveIdx: index('events_org_active_idx').on(t.orgId, t.isActive) }),
);

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => orgs.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),

    /** Idempotency key generated on the device before any network call (D6). */
    clientLeadId: uuid('client_lead_id').notNull(),

    capturedById: uuid('captured_by_id')
      .notNull()
      .references(() => users.id),
    /** Denormalised so the list view never joins users to render a row. */
    capturedByName: text('captured_by_name').notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),

    /** Raw capture. Never overwritten by AI output — it is the source of truth. */
    noteTranscript: text('note_transcript'),
    noteLanguage: text('note_language'),
    noteTranscriptEn: text('note_transcript_en'),

    extraction: jsonb('extraction').$type<CardExtraction | null>(),
    insight: jsonb('insight').$type<ConversationInsight | null>(),

    /** Denormalised from the jsonb above for sorting, filtering and search. */
    fullName: text('full_name'),
    companyName: text('company_name'),
    city: text('city'),
    primaryPhone: text('primary_phone'),
    primaryEmail: text('primary_email'),
    temperature: text('temperature', { enum: ['HOT', 'WARM', 'COLD'] }),
    leadScore: integer('lead_score'),

    processingStatus: text('processing_status', {
      enum: ['PENDING', 'PROCESSING', 'DONE', 'FAILED'],
    })
      .default('PENDING')
      .notNull(),
    /** Full upstream error. Shown in Desk Mode only; Collect Mode never sees it. */
    processingError: text('processing_error'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    /** Bounded so a persistently failing model cannot loop the worker forever. */
    processingAttempts: integer('processing_attempts').default(0).notNull(),

    stage: text('stage', {
      enum: ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'],
    })
      .default('NEW')
      .notNull(),
    verified: boolean('verified').default(false).notNull(),
    /** True when any extracted field came back LOW confidence, or extraction failed. */
    needsReview: boolean('needs_review').default(false).notNull(),
    duplicateOfLeadId: uuid('duplicate_of_lead_id'),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    /** The constraint that makes offline retry safe. See the file header. */
    clientIdIdx: uniqueIndex('leads_client_id_idx').on(t.clientLeadId),
    orgCapturedIdx: index('leads_org_captured_idx').on(t.orgId, t.capturedAt),
    orgTempIdx: index('leads_org_temp_idx').on(t.orgId, t.temperature),
    orgStatusIdx: index('leads_org_status_idx').on(t.orgId, t.processingStatus),
    /** Duplicate detection scans these; without indexes it is a full table scan. */
    phoneIdx: index('leads_phone_idx').on(t.orgId, t.primaryPhone),
    emailIdx: index('leads_email_idx').on(t.orgId, t.primaryEmail),
  }),
);

export const leadAssets = pgTable(
  'lead_assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['CARD_IMAGE', 'VOICE_NOTE'] }).notNull(),
    /** Object key in R2. Never a public URL — access is via short-lived signed URLs. */
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type').notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ leadIdx: index('lead_assets_lead_idx').on(t.leadId) }),
);

export const leadActivities = pgTable(
  'lead_activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => users.id),
    authorName: text('author_name').notNull(),
    kind: text('kind', { enum: ['NOTE', 'SYSTEM'] }).notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ leadIdx: index('lead_activities_lead_idx').on(t.leadId, t.createdAt) }),
);
