-- 0003 — the platform layer: connections and org setup.
--
-- ADDITIVE ONLY, on the same terms as 0002. This migration creates two tables and
-- touches nothing that already exists: no ALTER, no DROP, no index change on
-- orgs/users/sessions/events/leads/lead_assets/lead_activities or on the seven tables
-- 0002 added. Applying it to a live database cannot lose a row, and rolling it back is
-- DROP TABLE on the two tables below.
--
-- Why it exists: until now an organisation could only come into being through a seed
-- script and a hardcoded environment variable, and there was nowhere to record that a
-- client had connected their accounting system. Both are required before a client can
-- sign up themselves and connect their systems afterwards, which is the ordinary
-- sequence for every business that buys software: buy first, integrate over the
-- following weeks.
--
-- SECRETS ARE NOT STORED HERE. `secret_ref` holds the NAME of an environment variable
-- or Worker secret, never its value (AGENTS.md security rule: connector secrets live in
-- the process environment, never the database). A row in this table says "this org has
-- authorised Tally, and the credential is under this name" — it does not say what the
-- credential is. Anyone who exfiltrates this table gets a list of integrations, not a
-- way into the client's accounts.

PRAGMA foreign_keys = ON;

-- ── Connections: a client system this org has hooked up ─────────────────────────
-- One row per (org, kind). `kind` is checked against the registry in
-- src/lib/connections/registry.ts — the CHECK below and that file must be changed
-- together, and the guard test asserts they agree.
CREATE TABLE connections (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN (
    'TALLY','WHATSAPP','CALL_RECORDINGS','EMAIL','CATALOGUE','GST'
  )),
  -- NOT_CONNECTED is never stored: a connector with no row IS not connected, and
  -- storing the absence would mean writing six rows for every org that signs up.
  -- REQUESTED  — the client asked for it; we have not provisioned the credential yet.
  -- CONNECTED  — credential present and the last sync succeeded.
  -- ERROR      — credential present and the last sync failed; last_error says how.
  -- PAUSED     — deliberately stopped by the client.
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK(status IN ('REQUESTED','CONNECTED','ERROR','PAUSED')),
  -- What the client calls this system, e.g. "Tally on the Andheri office PC".
  display_name TEXT,
  -- Non-secret configuration only: a folder id, a machine name, a sync window.
  config_json TEXT,
  -- The NAME of the environment variable holding the credential. Never the credential.
  secret_ref TEXT,
  requested_by_id TEXT REFERENCES users(id),
  last_sync_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX connections_org_kind_idx ON connections(org_id, kind);
CREATE INDEX connections_org_status_idx ON connections(org_id, status);

-- ── Org profile: what the client told us about themselves at signup ─────────────
-- A separate table rather than columns on `orgs` for the same reason 0002 left `leads`
-- alone: `orgs` is on the live capture path and an ALTER on it is a risk this feature
-- does not need to take. One row per org, created at signup.
CREATE TABLE org_profiles (
  org_id TEXT PRIMARY KEY NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  industry TEXT,
  city TEXT,
  -- Free text on purpose. "What do you sell?" answered in the client's own words is
  -- worth more at signup than a dropdown that forces them into our categories.
  sells TEXT,
  team_size INTEGER,
  -- The plan they signed up on. Not enforced anywhere yet; recorded so that when
  -- limits do arrive they apply to what was agreed rather than to a guess.
  plan TEXT NOT NULL DEFAULT 'TRIAL' CHECK(plan IN ('TRIAL','STANDARD','PLUS')),
  onboarded_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
