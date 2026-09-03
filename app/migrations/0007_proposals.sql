-- 0007 — versioned extraction runs and commercial proposals.
--
-- ADDITIVE ONLY. Creates two tables and touches nothing that already exists: no
-- ALTER, no DROP, no index change on any prior table. Rollback is DROP TABLE on
-- the two tables below.
--
-- Why it exists: AI output is never written onto the lead or executed directly.
-- Each model pass is recorded as an extraction_runs row (SUCCEEDED/FAILED/EMPTY);
-- each validated interpretation becomes a versioned commercial_proposals row with
-- its evidence refs and model provenance. Corrections append a new version —
-- nothing here is ever updated in place.

PRAGMA foreign_keys = ON;

CREATE TABLE extraction_runs (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  client_lead_id TEXT NOT NULL,
  run_no INTEGER NOT NULL,
  model_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('SUCCEEDED','FAILED','EMPTY')),
  error TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX extraction_runs_lead_idx ON extraction_runs(lead_id, run_no);

CREATE TABLE commercial_proposals (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  client_lead_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  provenance_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','CORRECTED','SUPERSEDED')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX commercial_proposals_lead_version_idx ON commercial_proposals(lead_id, version);
