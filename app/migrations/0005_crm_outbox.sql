-- 0005 — CRM projection outbox and sync state.
--
-- ADDITIVE ONLY. Creates two tables and touches nothing that already exists: no
-- ALTER, no DROP, no index change on any prior table. Rollback is DROP TABLE on
-- the two tables below.
--
-- Why it exists: Twenty owns its CRM tables and this service never writes them
-- directly. A capture therefore enqueues a typed projection request (crm_outbox)
-- and a visible sync state (crm_sync_state) in the SAME atomic batch as the lead
-- itself. A failed Twenty call leaves the capture SYNC_PENDING/SYNC_FAILED and
-- retryable — the capture is never discarded and never silently half-projected.

PRAGMA foreign_keys = ON;

CREATE TABLE crm_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  client_lead_id TEXT NOT NULL,
  operation TEXT NOT NULL DEFAULT 'UPSERT_COMPANY_PERSON' CHECK(operation IN ('UPSERT_COMPANY_PERSON')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','FAILED','SENT')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX crm_outbox_capture_idx ON crm_outbox(client_lead_id);
CREATE INDEX crm_outbox_status_idx ON crm_outbox(status, created_at);

CREATE TABLE crm_sync_state (
  client_lead_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'SYNC_PENDING' CHECK(status IN ('SYNC_PENDING','SYNC_FAILED','SYNCED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX crm_sync_state_org_status_idx ON crm_sync_state(org_id, status);
