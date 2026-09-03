-- 0008 — call capture sources (Goal 3 coverage registry).
--
-- ADDITIVE ONLY. Creates one table and touches nothing that already exists: no
-- ALTER, no DROP, no index change on any prior table. Rollback is DROP TABLE
-- call_sources.
--
-- Why it exists: phone → Drive recording has no coverage guarantee — it depends on
-- handset, OS and region, and iPhones are not capturable at all (CLIENT_ANSWERS §8).
-- This table records, per salesperson, HOW their calls reach CardDesk (automatic
-- folder sync, manual entry, or nothing), which Drive folder is theirs, the poll
-- cursor for that folder, and when audio last arrived. The timeline reads this to
-- state coverage instead of implying completeness. There is deliberately no
-- retention clock here: call audio is burden-of-proof evidence and nothing
-- auto-deletes without the owner's explicit sign-off.

PRAGMA foreign_keys = ON;

CREATE TABLE call_sources (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK(source IN ('ANDROID_AUTO','IPHONE_MANUAL','NONE')),
  folder_id TEXT,
  last_cursor TEXT,
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX call_sources_org_user_idx ON call_sources(org_id, user_id);
