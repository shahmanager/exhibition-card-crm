-- 0004 — replay-safe capture receipts.
--
-- ADDITIVE ONLY. Creates one table and touches nothing that already exists: no
-- ALTER, no DROP, no index change on orgs/users/sessions/events/leads/lead_assets/
-- lead_activities or on the 0002/0003 tables. Rollback is DROP TABLE capture_receipts.
--
-- Why it exists: the capture UUID is the idempotency key, but the route previously
-- kept no record of WHEN the server received a capture versus what the device clock
-- claimed. This table pins received_at (server truth), device_captured_at (device
-- claim), clock_skew_ms (difference, for diagnostics) and server_day (IST attribution
-- from received_at, so a wrong device clock can never move a lead to another day).

PRAGMA foreign_keys = ON;

CREATE TABLE capture_receipts (
  client_lead_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  received_at INTEGER NOT NULL,
  device_captured_at INTEGER NOT NULL,
  clock_skew_ms INTEGER NOT NULL,
  server_day TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX capture_receipts_org_day_idx ON capture_receipts(org_id, server_day);
