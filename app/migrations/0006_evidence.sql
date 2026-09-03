-- 0006 — immutable evidence metadata.
--
-- ADDITIVE ONLY. Creates one table and touches nothing that already exists: no
-- ALTER, no DROP, no index change on any prior table. Rollback is DROP TABLE
-- evidence_items.
--
-- Why it exists: object storage holds the bytes; the database holds only keys and
-- immutable metadata. One row per (capture, kind, key): card photo, voice note and
-- written note stay separate rows so a handwritten requirement is never merged into
-- a voice summary. UNIQUE(storage_key) makes a replayed capture unable to duplicate
-- a reference. There is deliberately no update or delete path — corrections live in
-- the extraction/proposal layer (next slice), never as edits to evidence.

PRAGMA foreign_keys = ON;

CREATE TABLE evidence_items (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  client_lead_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('CARD_PHOTO','VOICE','WRITTEN_NOTE')),
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  transcript_text TEXT,
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX evidence_items_key_idx ON evidence_items(storage_key);
CREATE INDEX evidence_items_lead_idx ON evidence_items(lead_id, kind);
