-- 0002 — the commercial spine: customers, products, orders, interactions.
--
-- ADDITIVE ONLY. This migration creates new tables and touches nothing that already
-- exists: no ALTER, no DROP, no index change, no data rewrite on orgs/users/sessions/
-- events/leads/lead_assets/lead_activities. Applying it to a live database cannot lose a
-- row, and rolling it back is DROP TABLE on the seven tables below.
--
-- Why it exists: everything the client actually asked for — a CRM, reorder analytics,
-- operations, call transcripts landing on a customer record — needs somewhere to put a
-- customer, a product and an order. Until now the schema held leads and nothing else, so
-- the product could only ever be an exhibition capture tool.
--
-- `leads` is deliberately left alone. A lead is a captured card; a party is a business
-- you trade with. They are different things, and a lead becomes linked to a party through
-- `leads_party_link` rather than by mutating the leads table.

PRAGMA foreign_keys = ON;

-- ── Parties: the businesses we sell to ──────────────────────────────────────────
-- `channel` matters commercially: a dealer's reorder rhythm measures their stocking
-- policy, not end demand, so every metric is reported per channel and never pooled.
CREATE TABLE parties (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'DIRECT' CHECK(channel IN ('DIRECT','DEALER','DISTRIBUTOR','UNKNOWN')),
  city TEXT,
  state TEXT,
  gstin TEXT,
  -- The industry this customer prints for. Decides ink chemistry, so it is a real
  -- analytic dimension rather than a label.
  segment TEXT CHECK(segment IN ('PHARMA','FMCG','FURNITURE','CORRUGATED','LOGISTICS','SMARTCARD','OTHER')),
  owner_user_id TEXT REFERENCES users(id),
  -- Mirrored from the accounting system; never authoritative here.
  external_ref TEXT,
  source_system TEXT,
  synced_at INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX parties_org_name_idx ON parties(org_id, name);
CREATE INDEX parties_org_channel_idx ON parties(org_id, channel);
CREATE INDEX parties_org_segment_idx ON parties(org_id, segment);

-- ── Contact channels: how we reach a party ──────────────────────────────────────
-- Deliberately NOT unique on (org_id, kind, value): a company switchboard legitimately
-- belongs to several contacts, and one customer is routinely five to eight numbers.
-- `value_norm` is E.164 for phones, lowercase for email — it is the join key that lets an
-- inbound call or WhatsApp thread find its customer.
CREATE TABLE party_channels (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('PHONE','EMAIL','WHATSAPP')),
  value TEXT NOT NULL,
  value_norm TEXT NOT NULL,
  person_name TEXT,
  role TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX party_channels_lookup_idx ON party_channels(org_id, kind, value_norm);
CREATE INDEX party_channels_party_idx ON party_channels(party_id);

-- ── Products ────────────────────────────────────────────────────────────────────
-- Seeded from lib/products/catalog.ts and replaced by the accounting item master once
-- that is connected. No price column: price lives in the accounting system, carries an
-- `as of`, and is never mirrored into a column that can silently go stale.
CREATE TABLE products (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('PRINTER','CARTRIDGE','SPARE','SERVICE')),
  brand TEXT,
  chemistry TEXT CHECK(chemistry IN ('SOLVENT','AQUA','UV')),
  print_height_mm REAL,
  -- GST Unique Quantity Code. A quantity without a unit is never coerced.
  uqc TEXT NOT NULL DEFAULT 'NOS',
  consumable INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  external_ref TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX products_org_sku_idx ON products(org_id, sku);
CREATE INDEX products_org_kind_idx ON products(org_id, kind);

-- ── Installed base: which machine a customer actually runs ──────────────────────
-- The spine of a razor-and-blades business. A printer model determines which cartridges
-- a customer can reorder, so without this table reorder prediction and cross-sell have
-- no basis at all.
CREATE TABLE machines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id),
  serial_no TEXT,
  installed_on INTEGER,
  -- How hard the machine is run. Drives expected consumption; NULL means unknown and
  -- consumption is then derived from order history alone.
  shifts_per_day INTEGER,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','IDLE','RETIRED','UNKNOWN')),
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX machines_party_idx ON machines(party_id);
CREATE INDEX machines_org_product_idx ON machines(org_id, product_id);

-- ── Orders and their lines ──────────────────────────────────────────────────────
-- Mirrored from the accounting system, or entered at the desk before the invoice exists.
-- Amounts are stored in paise as integers: floating-point money is a rounding bug waiting
-- for a reconciliation meeting.
CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'INVOICE' CHECK(doc_type IN ('QUOTE','ORDER','PROFORMA','INVOICE','CREDIT_NOTE')),
  doc_no TEXT,
  ordered_on INTEGER NOT NULL,
  total_paise INTEGER,
  status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('DRAFT','CONFIRMED','DISPATCHED','DELIVERED','CANCELLED')),
  source_system TEXT,
  external_ref TEXT,
  synced_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX orders_org_party_date_idx ON orders(org_id, party_id, ordered_on);
CREATE INDEX orders_org_date_idx ON orders(org_id, ordered_on);
CREATE UNIQUE INDEX orders_org_external_idx ON orders(org_id, source_system, external_ref);

CREATE TABLE order_lines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id),
  -- Kept verbatim even when product_id resolves, so an unrecognised item is never lost
  -- and a mis-resolution is always auditable against what the document actually said.
  description TEXT NOT NULL,
  qty REAL NOT NULL,
  uqc TEXT NOT NULL DEFAULT 'NOS',
  unit_price_paise INTEGER,
  line_total_paise INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX order_lines_order_idx ON order_lines(order_id);
CREATE INDEX order_lines_org_product_idx ON order_lines(org_id, product_id);

-- ── Interactions: the unified record for every conversation ─────────────────────
-- A call, a WhatsApp thread, an email, a meeting or an exhibition capture all land here,
-- so a customer's history is one timeline regardless of channel. Raw media stays in KV
-- and is referenced, never inlined — evidence is immutable (I2).
CREATE TABLE interactions (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK(channel IN ('CALL','WHATSAPP','EMAIL','MEETING','EXHIBITION','NOTE')),
  direction TEXT CHECK(direction IN ('INBOUND','OUTBOUND','UNKNOWN')),
  occurred_at INTEGER NOT NULL,
  duration_seconds INTEGER,
  -- The counterparty identifier as it arrived, normalised for matching.
  peer_value TEXT,
  peer_value_norm TEXT,
  -- Immutable evidence.
  media_key TEXT,
  media_mime TEXT,
  transcript TEXT,
  transcript_language TEXT,
  transcript_en TEXT,
  -- Model-derived, schema-validated, always secondary to the transcript above.
  summary TEXT,
  insight TEXT,
  -- How the party was resolved, and how sure we are. An ambiguous match is never
  -- silently attached to the nearest-looking customer.
  match_status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK(match_status IN ('MATCHED','AMBIGUOUS','UNMATCHED','MANUAL')),
  processing_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(processing_status IN ('PENDING','PROCESSING','DONE','FAILED')),
  processing_error TEXT,
  source_system TEXT,
  -- The connector's own id for this item. Unique per source so a redelivered webhook or
  -- a re-scanned folder produces one interaction, not two.
  external_ref TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX interactions_org_party_date_idx ON interactions(org_id, party_id, occurred_at);
CREATE INDEX interactions_org_date_idx ON interactions(org_id, occurred_at);
CREATE INDEX interactions_peer_idx ON interactions(org_id, peer_value_norm);
CREATE INDEX interactions_match_idx ON interactions(org_id, match_status);
CREATE UNIQUE INDEX interactions_org_external_idx ON interactions(org_id, source_system, external_ref);

-- ── Linking a captured lead to the party it turned out to be ────────────────────
-- A separate table rather than a column on `leads`, so this migration stays additive and
-- the exhibition capture path is untouched.
CREATE TABLE leads_party_link (
  lead_id TEXT PRIMARY KEY NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  linked_by_id TEXT REFERENCES users(id),
  linked_at INTEGER NOT NULL
);
CREATE INDEX leads_party_link_party_idx ON leads_party_link(party_id);
