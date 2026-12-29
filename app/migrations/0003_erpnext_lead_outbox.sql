-- Approved immutable ERPNext feed. Rollback: DROP TABLE erpnext_lead_outbox;
PRAGMA foreign_keys = ON;
CREATE TABLE erpnext_lead_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  -- A committed approval must survive offline delivery, even if the original is removed.
  lead_id TEXT NOT NULL,
  client_lead_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  org_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  captured_by_id TEXT NOT NULL,
  captured_at INTEGER NOT NULL,
  full_name TEXT,
  company_name TEXT,
  primary_phone TEXT,
  primary_email TEXT,
  temperature TEXT,
  interest TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(lead_id, revision)
);
CREATE INDEX erpnext_outbox_org_seq_idx ON erpnext_lead_outbox(org_id, seq);
