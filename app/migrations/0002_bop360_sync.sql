-- BOP360 bridge sync state: one row per lead, written only when a forward is
-- attempted. Additive; no existing table is altered. Rollback: DROP TABLE
-- bop360_sync (loses only bridge retry pointers; leads and evidence stay).
PRAGMA foreign_keys = ON;
CREATE TABLE bop360_sync (lead_id TEXT PRIMARY KEY NOT NULL REFERENCES leads(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENT','LINKED','FAILED')), bop360_capture_id TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, updated_at INTEGER NOT NULL);
CREATE INDEX bop360_sync_status_idx ON bop360_sync(status);
