> **UNRECONCILED DRAFT — read `PLATFORM_REVIEW.md` first.**
> This document was drafted in parallel with the other three platform documents and has
> not been reconciled with them. They disagree on Week 1 decisions (`leads.event_id`,
> the name of the central entity, channel uniqueness, the role vocabulary, and whether
> Cloudflare Queues is used). Do not implement from this document alone.

# PLATFORM_ARCHITECTURE.md

CardDesk platform architecture and data model.

**Status of this document:** normative. Where it conflicts with `docs/DECISIONS.md`, this document wins for anything built after 2026-08-27; D1–D8 in that file describe a Vercel/Neon deployment that no longer exists (the live system is Cloudflare Workers + D1 + KV per `app/wrangler.jsonc`). `docs/PROGRESS.md` is stale on the same point.

**Audience:** an engineer or agent implementing without further conversation. Every judgement call carries a one-line reason so a later reader can overturn it deliberately.

---

## 0. Ground truth as of writing

Verified by reading the repository, not by report:

| Fact | Evidence |
|---|---|
| 7 tables exist: `orgs`, `users`, `sessions`, `events`, `leads`, `lead_assets`, `lead_activities` | `app/src/lib/db/schema.ts`, `app/migrations/0001_initial.sql` |
| Migrations are hand-written SQL applied by `wrangler d1 migrations apply`; `migrations_dir: "migrations"` | `app/wrangler.jsonc` |
| `app/drizzle.config.ts` still says `dialect: 'postgresql'` and points at `./drizzle` — it is dead config and does not generate the live migrations | `app/drizzle.config.ts` vs `app/migrations/` |
| Media is in **KV**, not R2. `src/lib/storage/r2.ts` reads `env.CARD_MEDIA`, which `wrangler.jsonc` declares under `kv_namespaces`. The filename is a lie. | `app/src/lib/storage/r2.ts:13`, `app/src/lib/db/index.ts:16` |
| `leads.event_id` is `NOT NULL REFERENCES events(id)` — the table structurally cannot hold a non-exhibition lead | `migrations/0001_initial.sql` |
| `leads_client_id_idx` is `UNIQUE(client_lead_id)` — **not** scoped to org | same |
| Auth is deny-by-default with no open mode; `requireInternalToken` uses `timingSafeEqual` | `app/src/lib/api/guard.ts` |
| `/api/ask` already implements model-emits-filter → SQL-executes. That is the grounding precedent this document generalises. | `app/src/app/api/ask/route.ts` |
| No `queues`, no `r2_buckets`, no `triggers.crons` bindings exist yet | `app/wrangler.jsonc` |

Two latent defects to fix during migration, called out again in §4:
- The global uniqueness of `client_lead_id` is a multi-tenant leak waiting to happen (a device UUID collision or a replayed payload from another org silently 409s). It is currently harmless because there is one tenant.
- `src/lib/storage/r2.ts` must be renamed or genuinely backed by R2 before any audio corpus lands, because KV caps a value at 25 MB and has no lifecycle/expiry model suitable for a retention clock.

---

## 1. Layering

Four layers, one dependency direction. The arrows are the whole point: each boundary exists to make a specific class of failure impossible rather than merely discouraged.

```
  connectors  ──writes raw──▶  core  ◀──reads only──  analytics  ◀──reads only──  intelligence
   (call, WA,                (identity,               (deterministic              (explanation,
    email, ledger,            evidence,                metrics, cached             ranking, drafting
    inventory)                interactions,            summaries)                  over frozen facts)
                              outbox)
```

### 1.1 The four layers

| Layer | Owns | May import | May NOT import |
|---|---|---|---|
| **core** | tenancy, identity, parties, contacts, channels, interactions, immutable evidence, extraction proposals, activities, promises, outbox, approvals, consent, audit | db client, storage adapter | analytics, intelligence, any connector |
| **analytics** | every number a human sees; metric definitions, computation, materialised summary tables, sufficiency gates | core (read-only queries), db client | intelligence, connectors, any model client |
| **intelligence** | prompt assembly, schema validation, numeric/citation guards, recommendation envelopes | a `FactBundle` value and the model gateway | **the db client**, core tables, analytics query functions |
| **connectors** | vendor adapters, webhook verification, replay protection, normalisation, quarantine | core write API, storage adapter | analytics, intelligence |

### 1.2 Why each boundary exists

**core ↛ analytics/intelligence.** Capture must keep working when the analytics cron is broken, the model key is revoked, and every connector is down. An exhibition collector photographing a card at 11:40 in a dead hall must not depend on a code path that can reach a model. Enforced by: `src/lib/core/**` has no import of `src/lib/analytics/**` or `src/lib/intelligence/**`.

**analytics ↛ intelligence.** This is the mechanical enforcement of the hard constraint *every number a user sees must be reproducible without an LLM*. If the analytics layer cannot import the model gateway, a number cannot be model-derived. It is not a policy anyone has to remember; it is a compile-time property. Enforced by a dependency-cruiser rule (or a unit test that greps the module graph) failing CI on any edge from `analytics` to `intelligence` or to `src/lib/ai/`.

**intelligence ↛ db.** The intelligence layer receives a `FactBundle` — a frozen, serialised, hash-addressed JSON object — and nothing else. It has no query capability, so it cannot silently widen the evidence set, cannot re-read a value after the bundle was computed, and cannot produce a citation that does not exist in the bundle. This also means every model output is exactly reproducible from `(bundle_hash, prompt_version, model_id)`. Enforced by: the module exports only `run(task, bundle)` and its test double is a pure function.

**connectors ↛ core tables directly.** A connector writes to `connector_events_raw` and then calls a *normaliser* that owns the core write. Two reasons: a malformed or hostile payload never reaches a core table (quarantine, §5), and a vendor swap is a normaliser change rather than a schema change. Enforced by: connector adapters receive a `CoreWriter` interface, never the `db` handle.

**Where the existing code sits.** `src/lib/ai/pipeline.ts` today does connector-ish work (fetch evidence), core work (write denormalised columns), and intelligence work (call the model) in one function. It is the exhibition capture path and it works; leave it running. New work lands in the layered directories, and the pipeline is refactored last (§4, step M9) once `interactions` is the write target.

### 1.3 Directory layout

```
src/lib/
  core/        tenancy.ts identity.ts parties.ts channels.ts interactions.ts
               evidence.ts extractions.ts promises.ts outbox.ts approvals.ts
               consent.ts audit.ts
  analytics/   registry.ts        metric definitions, ids, formula text, versions
               compute/*.ts       one file per metric family, pure SQL + arithmetic
               cache.ts           materialised table read/write, freshness stamps
               sufficiency.ts     the gate types
               bundles/*.ts       FactBundle builders (the only analytics→intelligence hand-off)
  intelligence/ gateway.ts schemas/*.ts guards.ts tasks/*.ts
  connectors/  contracts.ts       vendor-neutral interfaces (§5)
               webhook.ts         verification, replay, quarantine
               adapters/<key>/    one directory per vendor, no vendor name outside it
               normalise/*.ts     canonical → CoreWriter
```

---

## 2. Core entity model

All DDL is D1/SQLite, written the way `migrations/0001_initial.sql` is written. `src/lib/db/schema.ts` must mirror each table; the SQL file is authoritative because it is what runs.

Conventions used throughout:

- `id TEXT PRIMARY KEY` = UUIDv4 from `crypto.randomUUID()`.
- Timestamps are `INTEGER` epoch-ms (`timestamp_ms` in Drizzle), matching existing tables. Calendar dates that must not shift with timezone (invoice date, due date, financial-year boundaries) are `TEXT` `YYYY-MM-DD`, matching `events.starts_on`. **Reason:** an invoice dated 31-Mar must not become 30-Mar for anyone; a captured-at instant must be a real instant.
- Money is `INTEGER` **paise**, never a float, with the column suffixed `_paise`. **Reason:** SQLite `REAL` cannot represent ₹0.05 exactly and GST arithmetic is checked against Tally to the rupee.
- Quantities are `REAL qty_base` **plus** `uqc TEXT` **plus** the verbatim `qty_raw TEXT`. A quantity without a unit is not a number (§2.6).
- Every table that a tenant can read carries `org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE`, including child tables that could reach it by join. **Reason:** §8's tenant guard is a mechanical `org_id = ?` predicate on every query; a table without the column cannot be checked by that rule.
- Enum columns use `CHECK(col IN (...))`, matching existing style. Adding a value later requires a table rebuild in SQLite, so enums are chosen wide at birth and unknown values route to a `*_OTHER` member rather than being added.

### 2.1 Tenancy, users, roles

`orgs`, `users`, `sessions` are unchanged. Two additions.

```sql
-- Role becomes scope-based. users.role stays as the coarse legacy discriminator so
-- existing guards keep working; user_scopes is the new authority for screen access.
CREATE TABLE user_scopes (
  id         TEXT PRIMARY KEY NOT NULL,
  org_id     TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope      TEXT NOT NULL CHECK(scope IN (
               'capture','desk','dispatch','accounts','service','purchase','owner','admin')),
  granted_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX user_scopes_uniq ON user_scopes(org_id, user_id, scope);
```

There is no licence, seat, entitlement or plan table anywhere in this schema, and none may be added. **Reason:** the moment adding a user has a modelled cost, the warehouse and service staff get excluded, and they hold the information the platform exists to capture. If a future reader needs to count users for billing, count rows in `users` in a report — do not create the abstraction.

`users.role` keeps `collector|manager` and gains no new values. New roles are scopes. **Reason:** `requireRole('manager')` is called across the live API surface; widening the enum forces a table rebuild and a sweep of every guard.

### 2.2 Parties, sites, relations

A **party** is a commercial counterparty: a firm or an individual we sell to, buy from, or service. It is the generalisation of today's `leads.company_name`.

```sql
CREATE TABLE parties (
  id            TEXT PRIMARY KEY NOT NULL,
  org_id        TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK(kind IN ('ORGANISATION','INDIVIDUAL')),
  display_name  TEXT NOT NULL,              -- what humans see; editable
  legal_name    TEXT,                       -- as printed on the invoice
  normalised_name TEXT NOT NULL,            -- upper, punctuation stripped, suffixes folded
  gstin         TEXT,                       -- validated 15-char or NULL. Never a guess.
  pan           TEXT,                       -- gstin[2..11] when gstin present, else manual
  udyam_no      TEXT,
  msme_class    TEXT CHECK(msme_class IN ('MICRO','SMALL','MEDIUM','NONE','UNKNOWN')),
  relation      TEXT NOT NULL CHECK(relation IN ('PROSPECT','CUSTOMER','SUPPLIER','BOTH','DEALER','OTHER')),
  channel_type  TEXT CHECK(channel_type IN ('DIRECT','DEALER','OEM','INSTITUTIONAL')),
  city          TEXT, state_code TEXT,      -- state_code is the 2-digit GST code
  credit_days   INTEGER,
  credit_terms_start TEXT CHECK(credit_terms_start IN ('INVOICE_DATE','GRN_DATE','BILL_BOOKING')),
  credit_limit_paise INTEGER,
  owner_user_id TEXT REFERENCES users(id),  -- the account owner, not a permission
  status        TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED','MERGED')),
  merged_into_party_id TEXT REFERENCES parties(id),
  source        TEXT NOT NULL CHECK(source IN ('EXHIBITION','WHATSAPP','CALL','EMAIL','LEDGER','MANUAL','IMPORT')),
  first_seen_at INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX parties_org_name_idx  ON parties(org_id, normalised_name);
CREATE INDEX parties_org_rel_idx   ON parties(org_id, relation, status);
CREATE UNIQUE INDEX parties_org_gstin_idx ON parties(org_id, gstin) WHERE gstin IS NOT NULL;
CREATE INDEX parties_org_pan_idx   ON parties(org_id, pan);
```

`credit_terms_start` is a real column and not a constant because customers routinely argue the clock runs from goods receipt or bill booking, and a single hard-coded assumption makes every receivables number wrong.

```sql
-- Branches of one legal entity; also group structures. Kept separate from parties so a
-- branch can be merged or re-parented without rewriting invoices that point at it.
CREATE TABLE party_relations (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  parent_party_id TEXT NOT NULL REFERENCES parties(id),
  child_party_id  TEXT NOT NULL REFERENCES parties(id),
  kind TEXT NOT NULL CHECK(kind IN ('BRANCH_OF','GROUP_OF','BILL_TO_FOR')),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX party_relations_uniq ON party_relations(org_id, parent_party_id, child_party_id, kind);

-- Physical places: plants, godowns, sites. Delivery addresses live here, not on the party.
CREATE TABLE party_sites (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  address_full TEXT, city TEXT, state_code TEXT, pincode TEXT,
  gstin TEXT, lat REAL, lng REAL,
  access_notes TEXT,                       -- gate pass, PPE, "ask for Sawant in stores"
  is_default_ship_to INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX party_sites_party_idx ON party_sites(org_id, party_id);
```

### 2.3 Contacts and channel normalisation

Three levels, many-to-one at each hop: **channel value → contact → party**. This is the foundation everything else stands on; build it before any ingestion.

```sql
CREATE TABLE contacts (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),     -- NULL until resolved
  full_name TEXT, job_title TEXT,
  role_hint TEXT CHECK(role_hint IN ('PROPRIETOR','PURCHASE','ACCOUNTS','STORES','QUALITY','PRODUCTION','DRIVER','OTHER','UNKNOWN')),
  language_pref TEXT,                        -- BCP-47-ish: hi, mr, gu, en
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED','MERGED')),
  merged_into_contact_id TEXT REFERENCES contacts(id),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX contacts_org_party_idx ON contacts(org_id, party_id);

CREATE TABLE contact_channels (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id),   -- NULL = known number, unknown person
  party_id   TEXT REFERENCES parties(id),    -- denormalised for the hot lookup; kept in sync
  channel TEXT NOT NULL CHECK(channel IN ('PHONE','WHATSAPP','EMAIL','LANDLINE')),
  value_raw   TEXT NOT NULL,                 -- exactly as it arrived. Immutable.
  value_norm  TEXT,                          -- E.164 for phones, lowercased for email. NULL if unparseable.
  digits10    TEXT,                          -- last 10 digits, phones only. Legacy-compatible match key.
  is_shared   INTEGER NOT NULL DEFAULT 0,    -- a company landline identifies the firm, not the person
  is_primary  INTEGER NOT NULL DEFAULT 0,
  first_seen_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
  confirmed_by_user_id TEXT REFERENCES users(id),
  confirmed_at INTEGER,
  source TEXT NOT NULL,                      -- connector key or 'MANUAL' or 'CARD_EXTRACTION'
  source_evidence_id TEXT,                   -- interaction_evidence.id this value was read from
  created_at INTEGER NOT NULL
);
CREATE INDEX cc_lookup_idx  ON contact_channels(org_id, channel, value_norm);
CREATE INDEX cc_digits_idx  ON contact_channels(org_id, digits10);
CREATE INDEX cc_contact_idx ON contact_channels(org_id, contact_id);
CREATE UNIQUE INDEX cc_uniq  ON contact_channels(org_id, channel, value_raw, contact_id);
```

There is deliberately **no** unique index on `(org_id, channel, value_norm)`. A shared landline legitimately belongs to several contacts, and a proprietor's mobile legitimately appears under two group companies. Resolution is a ranked lookup, not a constraint.

**Normalisation function** — `core/channels.ts`, pure, unit-tested, no I/O:

```
normalisePhone(raw) -> { e164: string|null, digits10: string|null, reason?: string }
  1. strip everything except digits and a single leading '+'
  2. leading '+'                          -> accept as E.164 if 8..15 digits
  3. 10 digits, first digit in 6..9       -> '+91' + digits          (Indian mobile)
  4. 11 digits, leading '0', then 6..9    -> '+91' + last 10
  5. 12 digits, leading '91'              -> '+' + digits
  6. 11 digits leading '91' or 8..9 digits-> LANDLINE candidate: e164 = null,
                                             digits10 = last 10, reason='LANDLINE_OR_SHORT'
  7. anything else                        -> e164 = null, digits10 = null, reason='UNPARSEABLE'
```

Never guess a country code for a non-Indian-looking number. An unparseable value is stored with `value_norm = NULL` and routed to the unresolved queue — a wrong resolution is far more expensive than an unresolved one, because it attaches a stranger's conversation to a real customer.

```sql
-- Everything that arrived and could not be attached. A first-class screen, not an error log.
CREATE TABLE identity_queue (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('UNRESOLVED_CHANNEL','MERGE_CANDIDATE','SPEC_CONFLICT','UNMAPPED_PRODUCT')),
  subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
  candidate_json TEXT,             -- ranked suggestions [{partyId, score, why}]
  proposed_by TEXT NOT NULL CHECK(proposed_by IN ('RULE','MODEL')),
  evidence_ref TEXT,
  state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','RESOLVED','DISMISSED')),
  resolved_by_user_id TEXT REFERENCES users(id), resolved_at INTEGER,
  resolution_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX identity_queue_open_idx ON identity_queue(org_id, kind, state, created_at);
```

**Resolution order** (deterministic, in `core/identity.ts`; the model never resolves an identity, it only proposes into `identity_queue`):

1. exact `gstin` match on `parties`
2. exact `contact_channels.value_norm` match, confirmed rows first
3. `digits10` match (compatible with today's `detectDuplicateLead`)
4. exact lowercased email match
5. `pan` prefix match → same legal entity, different branch
6. `normalised_name` exact + same `city` → **queue as MERGE_CANDIDATE, do not auto-link**

### 2.4 Interactions — the unified conversation record

One table for call, WhatsApp, email, meeting, exhibition capture, field visit, service visit. **Reason:** the promise ledger, the decay radar, the dispute pack, and the pre-call brief all need "everything that happened with this party, in order". Splitting by channel forces a five-way UNION into every one of those queries and guarantees a channel gets forgotten when the sixth is added.

```sql
CREATE TABLE interactions (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN (
    'CALL','WHATSAPP','EMAIL','MEETING','EXHIBITION_CAPTURE','FIELD_VISIT',
    'SERVICE_VISIT','VOICE_MEMO','SMS','OTHER')),
  direction TEXT NOT NULL CHECK(direction IN ('INBOUND','OUTBOUND','INTERNAL')),
  occurred_at INTEGER NOT NULL,               -- when it happened, not when we learned of it
  ingested_at INTEGER NOT NULL,
  duration_ms INTEGER,

  party_id   TEXT REFERENCES parties(id),     -- NULL = unresolved, see identity_queue
  contact_id TEXT REFERENCES contacts(id),
  channel_value_norm TEXT,                    -- the number/address it came from
  site_id    TEXT REFERENCES party_sites(id),

  actor_user_id TEXT REFERENCES users(id),    -- our person, when known
  actor_name TEXT,

  thread_key TEXT,                            -- WA chat id / email thread / call-leg group
  subject TEXT,
  body_verbatim TEXT,                         -- original language, immutable, never edited
  body_language TEXT,
  body_en TEXT,                               -- translation. A SEPARATE column, additive only.

  source_connector TEXT NOT NULL,             -- connector key, or 'APP' for in-app capture
  external_id TEXT,                           -- vendor's id. Idempotency key.
  event_id TEXT REFERENCES events(id),        -- exhibition attribution, nullable

  consent_id TEXT REFERENCES consents(id),
  retention_class TEXT NOT NULL DEFAULT 'TRANSCRIPT'
    CHECK(retention_class IN ('AUDIO','TRANSCRIPT','DERIVED')),
  processing_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(processing_status IN ('PENDING','PROCESSING','DONE','FAILED','SKIPPED_NO_CONSENT')),
  processing_error TEXT, processing_attempts INTEGER NOT NULL DEFAULT 0,

  legacy_lead_id TEXT REFERENCES leads(id),   -- migration bridge, §4
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX interactions_ext_idx  ON interactions(org_id, source_connector, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX interactions_party_time_idx  ON interactions(org_id, party_id, occurred_at DESC);
CREATE INDEX interactions_kind_time_idx   ON interactions(org_id, kind, occurred_at DESC);
CREATE INDEX interactions_thread_idx      ON interactions(org_id, thread_key, occurred_at);
CREATE INDEX interactions_unresolved_idx  ON interactions(org_id, occurred_at) WHERE party_id IS NULL;
CREATE INDEX interactions_status_idx      ON interactions(org_id, processing_status);
```

Full-text search over `body_verbatim` and `body_en` uses an FTS5 external-content table, created in its own migration:

```sql
CREATE VIRTUAL TABLE interactions_fts USING fts5(
  body_verbatim, body_en, subject,
  content='interactions', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
```

**D1 caveat that must be in the runbook:** D1 cannot export a database containing virtual tables. The backup procedure is `DROP TABLE interactions_fts; <export>; <recreate + rebuild>`. Write this into the ops script the day the FTS table is created, not the day the first backup fails.

#### Evidence — immutable, addressed, retained

```sql
CREATE TABLE interaction_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  interaction_id TEXT NOT NULL REFERENCES interactions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('PHOTO','AUDIO','DOCUMENT','TRANSCRIPT','MESSAGE_MEDIA','SCREENSHOT')),
  store TEXT NOT NULL CHECK(store IN ('KV','R2')),
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL, bytes INTEGER NOT NULL,
  sha256 TEXT,                                -- content address; dedupes re-forwarded media
  duration_ms INTEGER, width INTEGER, height INTEGER,
  retention_class TEXT NOT NULL CHECK(retention_class IN ('AUDIO','TRANSCRIPT','DERIVED')),
  expires_at INTEGER,                         -- computed at write from the org policy
  pinned INTEGER NOT NULL DEFAULT 0,          -- attached to a live order/dispute: exempt from expiry
  deleted_at INTEGER, deleted_reason TEXT,    -- tombstone survives; the bytes do not
  created_at INTEGER NOT NULL
);
CREATE INDEX ie_interaction_idx ON interaction_evidence(org_id, interaction_id);
CREATE INDEX ie_expiry_idx      ON interaction_evidence(expires_at) WHERE pinned = 0 AND deleted_at IS NULL;
CREATE INDEX ie_sha_idx         ON interaction_evidence(org_id, sha256);
```

Evidence rows are insert-only. There is no UPDATE path in `core/evidence.ts` other than setting `pinned`, `expires_at`, `deleted_at`. **Reason:** the said-vs-stage advantage, the dispute pack, and the whole trust argument collapse the moment a model can amend a transcript.

#### Extraction — versioned, additive, never overwriting

```sql
-- One row per (interaction, extractor, version) run. Full model output, verbatim.
CREATE TABLE interaction_extractions (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  interaction_id TEXT NOT NULL REFERENCES interactions(id) ON DELETE CASCADE,
  extractor TEXT NOT NULL,                    -- 'card_v1','conversation_v2','order_lines_v1'
  extractor_version INTEGER NOT NULL,
  schema_id TEXT NOT NULL, model_id TEXT NOT NULL,
  payload TEXT NOT NULL,                      -- JSON exactly as validated
  latency_ms INTEGER, ok INTEGER NOT NULL DEFAULT 1, error TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX ix_extraction_uniq ON interaction_extractions(interaction_id, extractor, extractor_version);

-- The proposal layer. Every AI-derived value that could become a fact lives here first.
-- This table is what the UI's provenance edge and confidence hatch render from.
CREATE TABLE extracted_fields (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK(subject_type IN ('PARTY','CONTACT','INTERACTION','ORDER','QUOTATION','PRODUCT','PROMISE')),
  subject_id TEXT NOT NULL,
  field TEXT NOT NULL,                        -- 'gstin','delivery_date','qty','unit_price_paise'
  value_text TEXT, value_num REAL, value_unit TEXT,
  confidence TEXT CHECK(confidence IN ('HIGH','MEDIUM','LOW')),
  source_extraction_id TEXT REFERENCES interaction_extractions(id),
  evidence_id TEXT REFERENCES interaction_evidence(id),
  evidence_span TEXT,                         -- JSON {startMs,endMs} | {bbox:[x,y,w,h]} | {charStart,charEnd}
  evidence_quote TEXT,                        -- verbatim span. Required. No quote, no proposal.
  state TEXT NOT NULL DEFAULT 'PROPOSED'
    CHECK(state IN ('PROPOSED','CONFIRMED','REJECTED','SUPERSEDED')),
  confirmed_by_user_id TEXT REFERENCES users(id), confirmed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX ef_subject_idx ON extracted_fields(org_id, subject_type, subject_id, field, state);
CREATE INDEX ef_open_idx    ON extracted_fields(org_id, state, created_at) WHERE state = 'PROPOSED';
```

**Invariant, enforced in code and by test:** a row with `state='PROPOSED'` for a numeric field (`qty`, any `*_paise`, any `*_date`) must have a non-null `evidence_id` **and** a non-null `evidence_quote`. Insert refuses otherwise. This is the mechanical form of "no model-written quantity without a playable span".

Confirming a proposal is what writes the value onto the core row, in a single D1 batch: `UPDATE extracted_fields SET state='CONFIRMED' ...` plus the target `UPDATE` plus an `audit_log` insert.

```sql
-- The learning loop. Read by prompt assembly as few-shot; rendered as "Learned from you".
CREATE TABLE corrections (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL, field TEXT NOT NULL,
  ai_value TEXT, human_value TEXT,
  extracted_field_id TEXT REFERENCES extracted_fields(id),
  evidence_id TEXT REFERENCES interaction_evidence(id),
  corrected_by_user_id TEXT REFERENCES users(id),
  active INTEGER NOT NULL DEFAULT 1,           -- user can remove a standing correction
  created_at INTEGER NOT NULL
);
CREATE INDEX corrections_field_idx ON corrections(org_id, field, active, created_at DESC);
```

### 2.5 Activities, promises, outbox, approvals

```sql
-- Human-visible timeline entry. Generalises lead_activities to any subject.
CREATE TABLE activities (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK(subject_type IN ('PARTY','LEAD','INTERACTION','ORDER','QUOTATION','PROMISE','PRODUCT')),
  subject_id TEXT NOT NULL,
  party_id TEXT REFERENCES parties(id),
  kind TEXT NOT NULL CHECK(kind IN ('NOTE','SYSTEM','STAGE_CHANGE','MERGE','APPROVAL','CORRECTION','OUTBOX')),
  body TEXT NOT NULL,
  author_id TEXT REFERENCES users(id), author_name TEXT NOT NULL,
  interaction_id TEXT REFERENCES interactions(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX activities_subject_idx ON activities(org_id, subject_type, subject_id, created_at DESC);
CREATE INDEX activities_party_idx   ON activities(org_id, party_id, created_at DESC);

-- Commitments in either direction, with the sentence that created them.
CREATE TABLE promises (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),
  contact_id TEXT REFERENCES contacts(id),
  direction TEXT NOT NULL CHECK(direction IN ('WE_OWE','THEY_OWE')),
  kind TEXT NOT NULL CHECK(kind IN (
    'DELIVERY_DATE','PRICE','DISCOUNT','CREDIT_PERIOD','PAYMENT_DATE','CALLBACK',
    'SAMPLE','DOCUMENT','QUANTITY','VISIT','OTHER')),
  obligation_text TEXT NOT NULL,
  due_on TEXT,                                 -- YYYY-MM-DD, resolved from relative speech
  value_num REAL, value_unit TEXT, value_paise INTEGER,
  source_interaction_id TEXT NOT NULL REFERENCES interactions(id),
  evidence_id TEXT REFERENCES interaction_evidence(id),
  evidence_quote TEXT NOT NULL,                -- no quote, no promise
  author_user_id TEXT REFERENCES users(id),
  state TEXT NOT NULL DEFAULT 'PROPOSED'
    CHECK(state IN ('PROPOSED','OPEN','KEPT','BROKEN','CANCELLED')),
  confirmed_by_user_id TEXT REFERENCES users(id), confirmed_at INTEGER,
  settled_ref_type TEXT, settled_ref_id TEXT,  -- the dispatch/receipt/call that resolved it
  settled_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX promises_open_idx  ON promises(org_id, state, due_on);
CREATE INDEX promises_party_idx ON promises(org_id, party_id, state);
```

A promise starts `PROPOSED`. Only a human tap moves it to `OPEN`, at which point a clock starts. `KEPT`/`BROKEN` are **computed deterministically** by comparing `due_on` against the settling record — never asserted by a model.

```sql
-- Nothing leaves the building except from here, and only with an approval row.
CREATE TABLE outbox_messages (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK(channel IN ('WHATSAPP','EMAIL','SMS')),
  connector_key TEXT NOT NULL,
  to_channel_value TEXT NOT NULL, party_id TEXT REFERENCES parties(id),
  reply_to_interaction_id TEXT REFERENCES interactions(id),
  template_key TEXT, template_category TEXT
    CHECK(template_category IN ('UTILITY','AUTHENTICATION','SERVICE','MARKETING')),
  body_draft TEXT NOT NULL,                    -- model output
  body_final TEXT,                             -- what a human approved. Sent verbatim.
  language TEXT,
  state TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK(state IN ('DRAFT','APPROVED','SENDING','SENT','FAILED','CANCELLED')),
  approval_id TEXT REFERENCES approvals(id),
  idempotency_key TEXT NOT NULL,
  provider_message_id TEXT, cost_paise INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  scheduled_for INTEGER, sent_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX outbox_idem_idx  ON outbox_messages(org_id, idempotency_key);
CREATE INDEX outbox_state_idx        ON outbox_messages(org_id, state, scheduled_for);

CREATE TABLE approvals (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
  action TEXT NOT NULL,                        -- 'SEND_MESSAGE','POST_VOUCHER','RELEASE_DISPATCH'
  payload_hash TEXT NOT NULL,                  -- sha256 of exactly what was shown to the approver
  approved_by_user_id TEXT NOT NULL REFERENCES users(id),
  approved_at INTEGER NOT NULL,
  revoked_at INTEGER, revoked_reason TEXT
);
CREATE UNIQUE INDEX approvals_subject_idx ON approvals(org_id, subject_type, subject_id, action)
  WHERE revoked_at IS NULL;
```

`payload_hash` exists so the sender can refuse a message whose body changed after approval. The send path recomputes `sha256(body_final)` and aborts on mismatch. **Reason:** without it, "approve" is a rubber stamp on a mutable object, and a bulk-approve button silently becomes an auto-sender.

`template_category` is stored because marketing templates cost roughly 7.5× a utility template in India and degrade the number's quality rating. The send path **refuses** `MARKETING` unless an org flag is explicitly on; the default is off, forever.

### 2.6 Products, aliases, units

```sql
CREATE TABLE product_families (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL, parent_family_id TEXT REFERENCES product_families(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  canonical_name TEXT NOT NULL,
  normalised_key TEXT NOT NULL,               -- see canonicalisation pipeline below
  family_id TEXT REFERENCES product_families(id),
  brand TEXT, mpn TEXT, hsn_code TEXT,
  base_uqc TEXT NOT NULL,                     -- GST Unique Quantity Code: NOS, KGS, MTR, BOX...
  spec_json TEXT,                             -- {grade:'SS316L', size:'M8x40', rating:'PN16'}
  shelf_life_days INTEGER,
  list_price_paise INTEGER, floor_price_paise INTEGER,
  external_ref TEXT,                          -- ledger stock-item name
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX products_norm_idx ON products(org_id, normalised_key);
CREATE INDEX products_family_idx      ON products(org_id, family_id);
CREATE UNIQUE INDEX products_ext_idx  ON products(org_id, external_ref) WHERE external_ref IS NOT NULL;

CREATE TABLE product_aliases (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  alias_raw TEXT NOT NULL, alias_normalised TEXT NOT NULL,
  party_id TEXT REFERENCES parties(id),       -- customer part numbers are party-specific
  source TEXT NOT NULL CHECK(source IN ('CUSTOMER','LEDGER','VOICE','SUPPLIER','QUOTE','MANUAL')),
  locale TEXT, confidence REAL,
  confirmed_by_user_id TEXT REFERENCES users(id), confirmed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX product_alias_uniq ON product_aliases(org_id, alias_normalised, COALESCE(party_id,''));

CREATE TABLE product_uoms (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  uqc TEXT NOT NULL, conversion_to_base REAL NOT NULL, is_base INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX product_uoms_uniq ON product_uoms(org_id, product_id, uqc);
```

**The normalisation problem, and the pipeline that solves it.** The same part arrives as `Hex Bolt M8x40 ZP`, `M8 x 40 mm Hex Head Bolt, Zinc Plated`, `441-2208`, and `aath ka bolt, chalees lamba`. Fuzzy matching alone fails because `6204-2RS` and `6204 2RS Ball Bearing` score far apart until separators are canonicalised.

```
1. canonicalise   uppercase; strip punctuation; collapse whitespace; expand unit tokens
                  (MM→MM, " → INCH); extract numeric-with-unit signature
                  {thread:'M8', length_mm:40} → normalised_key
2. block          candidates sharing the numeric signature OR the first alphanumeric token
3. score          trigram + Jaro-Winkler over canonical strings; ≥0.92 auto, ≤0.60 reject
4. adjudicate     the 0.60–0.92 band ONLY goes to the model; it returns candidate + evidence
                  phrase; it may not create a product
5. confirm        one human tap in identity_queue (kind='UNMAPPED_PRODUCT')
6. persist        write product_aliases; every future occurrence resolves with zero model calls
```

Steps 1–3 and 6 are deterministic and are the whole system after the first few weeks. **Never auto-create a product from a voice mention** — one unconfirmed alias splits a demand history in half, which understates every reorder point and is undetectable afterwards.

**Units.** `base_uqc` uses the GST Unique Quantity Code list because the ledger already carries one on every invoice line, so the mapping is free and reconciliation is trivial. Every quantity anywhere in the schema is three columns — `qty_raw TEXT` (verbatim, immutable), `qty_base REAL` (nullable), `uqc TEXT` (nullable). A null `uqc` is **never** coerced to base; it goes to the queue. Reading "fifty" as 50 NOS when the customer meant 50 boxes is a 50× demand error that surfaces as an absurd purchase recommendation.

### 2.7 Commercial documents

```sql
-- Products discussed in a conversation. The bridge from CRM evidence to demand data.
CREATE TABLE enquiry_lines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  interaction_id TEXT NOT NULL REFERENCES interactions(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),
  product_id TEXT REFERENCES products(id),
  raw_mention TEXT NOT NULL,
  qty_raw TEXT, qty_base REAL, uqc TEXT,
  resolution_status TEXT NOT NULL DEFAULT 'UNRESOLVED'
    CHECK(resolution_status IN ('UNRESOLVED','AUTO','CONFIRMED','NO_MATCH')),
  evidence_quote TEXT,
  event_id TEXT REFERENCES events(id),         -- denormalised: exhibition pulses must be excludable
  created_at INTEGER NOT NULL
);
CREATE INDEX enquiry_lines_product_idx ON enquiry_lines(org_id, product_id, created_at);
CREATE INDEX enquiry_lines_open_idx    ON enquiry_lines(org_id, resolution_status);

CREATE TABLE quotations (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id),
  contact_id TEXT REFERENCES contacts(id),
  doc_no TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
  issued_on TEXT NOT NULL, valid_till TEXT,
  total_ex_tax_paise INTEGER, currency TEXT NOT NULL DEFAULT 'INR',
  payment_terms TEXT, delivery_terms TEXT, lead_time_days INTEGER,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK(status IN ('DRAFT','SENT','ACCEPTED','LOST','EXPIRED','SUPERSEDED')),
  supersedes_quotation_id TEXT REFERENCES quotations(id),
  source_interaction_id TEXT REFERENCES interactions(id),
  created_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX quotations_doc_idx ON quotations(org_id, doc_no, revision);
CREATE INDEX quotations_party_idx      ON quotations(org_id, party_id, issued_on DESC);
CREATE INDEX quotations_open_idx       ON quotations(org_id, status, valid_till);

CREATE TABLE quotation_lines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  quotation_id TEXT NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  product_id TEXT REFERENCES products(id), description TEXT NOT NULL,
  spec_json TEXT,
  qty_base REAL, uqc TEXT, qty_raw TEXT,
  unit_price_paise INTEGER, discount_pct REAL, amount_paise INTEGER,
  lost_reason TEXT CHECK(lost_reason IN (
    'PRICE_TOO_HIGH','NOT_IN_STOCK','LEAD_TIME_TOO_LONG','SPEC_MISMATCH',
    'COMPETITOR_INCUMBENT','BUDGET_DEFERRED','CREDIT_TERMS','NO_RESPONSE','OTHER'))
);
CREATE UNIQUE INDEX quotation_lines_uniq ON quotation_lines(quotation_id, line_no);

CREATE TABLE lost_reasons (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK(scope IN ('LEAD','QUOTATION','QUOTATION_LINE')),
  ref_id TEXT NOT NULL,
  reason TEXT NOT NULL,                        -- same enum as quotation_lines.lost_reason
  competitor_name TEXT, note TEXT,
  recorded_by_user_id TEXT REFERENCES users(id), recorded_at INTEGER NOT NULL
);
CREATE INDEX lost_reasons_ref_idx ON lost_reasons(org_id, scope, ref_id);
```

`lost_reason` is a closed list captured with one tap on the transition to LOST. It is the only direct measurement of stockout cost that will ever exist in this business, and it feeds the shortage cost `Cu` in the reorder critical ratio. If it is an optional free-text box it stays empty and the entire chain is worthless — but it is **not** a required field on a capture screen, only on a deliberate stage transition a manager performs at a desk.

```sql
CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id),
  doc_no TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('SALES_ORDER','ORDER_ACK','PROFORMA')),
  ordered_on TEXT NOT NULL, promised_on TEXT,
  customer_po_ref TEXT, source_quotation_id TEXT REFERENCES quotations(id),
  source_interaction_id TEXT REFERENCES interactions(id),
  ship_to_site_id TEXT REFERENCES party_sites(id),
  part_shipment_allowed INTEGER,
  packing_instructions TEXT, packing_evidence_id TEXT REFERENCES interaction_evidence(id),
  total_ex_tax_paise INTEGER,
  state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN (
    'DRAFT','AWAITING_PO','AWAITING_ADVANCE','IN_PRODUCTION','READY','DISPATCHED',
    'DELIVERED','INVOICED','CLOSED','CANCELLED','OPEN')),
  state_changed_at INTEGER NOT NULL,
  external_ref TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX orders_doc_idx  ON orders(org_id, doc_no);
CREATE INDEX orders_party_idx       ON orders(org_id, party_id, ordered_on DESC);
CREATE INDEX orders_state_idx       ON orders(org_id, state, state_changed_at);

CREATE TABLE order_lines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  product_id TEXT REFERENCES products(id), description TEXT NOT NULL, spec_json TEXT,
  qty_base REAL NOT NULL, uqc TEXT NOT NULL,
  unit_price_paise INTEGER, amount_paise INTEGER,
  qty_dispatched REAL NOT NULL DEFAULT 0,
  source_quotation_line_id TEXT REFERENCES quotation_lines(id)
);
CREATE UNIQUE INDEX order_lines_uniq ON order_lines(order_id, line_no);

-- Read-only ledger mirror. CardDesk never becomes the accounting system.
CREATE TABLE invoices (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),
  invoice_no TEXT NOT NULL, invoice_date TEXT NOT NULL, due_on TEXT,
  irn TEXT, eway_bill_no TEXT,
  taxable_paise INTEGER, tax_paise INTEGER, total_paise INTEGER,
  outstanding_paise INTEGER,
  order_id TEXT REFERENCES orders(id),
  source_system TEXT NOT NULL, external_id TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,                 -- freshness stamp; rendered with every figure
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX invoices_ext_idx  ON invoices(org_id, source_system, external_id);
CREATE INDEX invoices_party_date_idx  ON invoices(org_id, party_id, invoice_date DESC);
CREATE INDEX invoices_open_idx        ON invoices(org_id, due_on) WHERE outstanding_paise > 0;

CREATE TABLE invoice_lines (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  product_id TEXT REFERENCES products(id),
  raw_item_name TEXT NOT NULL,                 -- as it appears in the ledger, never rewritten
  qty_base REAL, uqc TEXT,
  rate_paise INTEGER, discount_paise INTEGER, amount_paise INTEGER,
  hsn_code TEXT
);
CREATE UNIQUE INDEX invoice_lines_uniq ON invoice_lines(invoice_id, line_no);
CREATE INDEX invoice_lines_product_idx ON invoice_lines(org_id, product_id, invoice_id);

CREATE TABLE credit_notes (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),
  doc_no TEXT NOT NULL, doc_date TEXT NOT NULL,
  against_invoice_id TEXT REFERENCES invoices(id),
  total_paise INTEGER,
  goods_returned INTEGER,                      -- 0 = a retrospective discount, not a return
  reason_class TEXT CHECK(reason_class IN ('QUALITY','SHORT_SUPPLY','WRONG_SPEC','COMMERCIAL_ADJUSTMENT','UNKNOWN')),
  narration TEXT,                              -- ledger text, verbatim
  source_system TEXT NOT NULL, external_id TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX credit_notes_ext_idx ON credit_notes(org_id, source_system, external_id);

-- Payment→bill linkage. This is what makes median days-to-pay computable.
CREATE TABLE receipts (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT REFERENCES parties(id),
  doc_no TEXT NOT NULL, doc_date TEXT NOT NULL, amount_paise INTEGER NOT NULL,
  instrument TEXT, utr TEXT,
  source_system TEXT NOT NULL, external_id TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX receipts_ext_idx ON receipts(org_id, source_system, external_id);

CREATE TABLE bill_allocations (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  invoice_id TEXT REFERENCES invoices(id),
  invoice_ref TEXT,                            -- ledger's own bill reference when unmatched
  amount_paise INTEGER NOT NULL
);
CREATE INDEX bill_alloc_invoice_idx ON bill_allocations(org_id, invoice_id);
```

A "won" order is one with an invoice. `orders.state='INVOICED'` is set by the reconciliation job when an invoice links to it — never by a dropdown.

### 2.8 Inventory

```sql
CREATE TABLE stock_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  snapshot_run_id TEXT NOT NULL,
  product_id TEXT REFERENCES products(id),
  raw_item_name TEXT NOT NULL,
  godown TEXT, batch_no TEXT, expiry_on TEXT,   -- nullable from day one; see note
  qty_base REAL NOT NULL, uqc TEXT NOT NULL,
  value_at_cost_paise INTEGER,
  as_of INTEGER NOT NULL, source_system TEXT NOT NULL
);
CREATE INDEX stock_snap_latest_idx ON stock_snapshots(org_id, product_id, as_of DESC);
CREATE INDEX stock_snap_run_idx    ON stock_snapshots(org_id, snapshot_run_id);

CREATE TABLE inventory_movements (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id), raw_item_name TEXT NOT NULL,
  doc_type TEXT NOT NULL CHECK(doc_type IN ('SALES','PURCHASE','RECEIPT_NOTE','DELIVERY_NOTE','RETURN_IN','RETURN_OUT','ADJUSTMENT','TRANSFER')),
  doc_no TEXT, doc_date TEXT NOT NULL,
  qty_base REAL NOT NULL, uqc TEXT NOT NULL,
  rate_paise INTEGER, value_paise INTEGER,
  party_id TEXT REFERENCES parties(id), godown TEXT,
  source_system TEXT NOT NULL, external_id TEXT NOT NULL, line_idx INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX inv_mov_ext_idx  ON inventory_movements(org_id, source_system, external_id, line_idx);
CREATE INDEX inv_mov_product_idx     ON inventory_movements(org_id, product_id, doc_date);

CREATE TABLE stock_assertions (              -- a human physically counted something
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  godown TEXT, counted_qty REAL NOT NULL, uqc TEXT NOT NULL,
  snapshot_qty_at_count REAL, variance_qty REAL, variance_value_paise INTEGER,
  counted_by_user_id TEXT NOT NULL REFERENCES users(id), counted_at INTEGER NOT NULL,
  note TEXT, photo_evidence_id TEXT REFERENCES interaction_evidence(id)
);
CREATE INDEX stock_assert_idx ON stock_assertions(org_id, product_id, counted_at DESC);

CREATE TABLE supplier_lead_times (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  supplier_party_id TEXT NOT NULL REFERENCES parties(id),
  po_date TEXT, receipt_date TEXT, lead_time_days INTEGER,
  qty_ordered REAL,
  basis TEXT NOT NULL CHECK(basis IN ('MEASURED','ASSERTED')),
  created_at INTEGER NOT NULL
);
CREATE INDEX slt_pair_idx ON supplier_lead_times(org_id, product_id, supplier_party_id, receipt_date DESC);
```

`batch_no` and `expiry_on` are nullable columns from the first migration even though most of the catalogue does not need batch tracking. **Reason:** enabling them later would be a table rebuild on live tenant data; two nullable columns now cost nothing. Lead time variance is stored per `(product, supplier)` pair and must never be pooled across suppliers — that variance term dominates the safety-stock calculation.

### 2.9 Analytics and intelligence tables

```sql
-- Registry of every metric, so a screen can print the formula that produced a number.
CREATE TABLE metric_definitions (
  id TEXT PRIMARY KEY NOT NULL,               -- 'party.overdue_ratio' — stable, code-referenced
  version INTEGER NOT NULL,
  title TEXT NOT NULL, formula_text TEXT NOT NULL,
  inputs_json TEXT NOT NULL,                  -- ['invoices.invoice_date','parties.id']
  sufficiency_json TEXT NOT NULL,             -- {minOrders:4, minHistoryDays:90}
  provenance_class TEXT NOT NULL CHECK(provenance_class IN ('MEASURED','DERIVED','ESTIMATED','ASSUMED')),
  created_at INTEGER NOT NULL
);

CREATE TABLE metric_runs (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  metric_id TEXT NOT NULL, metric_version INTEGER NOT NULL,
  started_at INTEGER NOT NULL, finished_at INTEGER,
  watermark TEXT,                              -- last processed doc_date / cursor
  rows_read INTEGER, rows_written INTEGER,
  status TEXT NOT NULL CHECK(status IN ('RUNNING','OK','FAILED','PARTIAL')), error TEXT
);
CREATE INDEX metric_runs_idx ON metric_runs(org_id, metric_id, started_at DESC);

-- Materialised per-party facts. One row per party, rewritten by cron.
CREATE TABLE party_metrics (
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  computed_at INTEGER NOT NULL,
  orders_12m INTEGER, revenue_12m_paise INTEGER, revenue_prev_12m_paise INTEGER,
  gm_12m_paise INTEGER,
  first_order_on TEXT, last_order_on TEXT,
  median_interval_days REAL, mad_interval_days REAL, n_intervals INTEGER,
  days_since_last_order INTEGER, overdue_ratio REAL,
  last_interaction_at INTEGER, days_since_contact INTEGER,
  outstanding_paise INTEGER, oldest_bill_days INTEGER,
  median_days_to_pay REAL, n_settled_bills INTEGER,
  open_promises INTEGER, broken_promises_12m INTEGER,
  open_complaints INTEGER,
  sufficiency_json TEXT NOT NULL,              -- per-field OK / INSUFFICIENT + reason
  PRIMARY KEY (org_id, party_id)
);

CREATE TABLE product_metrics (
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  computed_at INTEGER NOT NULL,
  avg_daily_demand REAL, sigma_demand REAL, adi REAL, cv2 REAL,
  demand_pattern TEXT CHECK(demand_pattern IN ('SMOOTH','ERRATIC','INTERMITTENT','LUMPY')),
  abc_class TEXT, xyz_class TEXT,
  annual_gm_paise INTEGER, turns REAL, gmroi REAL,
  days_of_cover REAL, months_of_supply REAL, last_movement_on TEXT,
  lead_time_mean_days REAL, lead_time_sigma_days REAL, lead_time_n INTEGER,
  reorder_point REAL, order_qty REAL, service_level REAL, critical_ratio REAL,
  bootstrap_quantiles_json TEXT,               -- {p10,p50,p90} of lead-time demand
  price_p10_paise INTEGER, price_p50_paise INTEGER, price_p90_paise INTEGER, price_n INTEGER,
  quotes_sent INTEGER, quotes_won INTEGER, conversion_rate REAL,
  sufficiency_json TEXT NOT NULL,
  PRIMARY KEY (org_id, product_id)
);

-- Frozen inputs handed to the model. Hash-addressed so an answer is replayable.
CREATE TABLE fact_bundles (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  builder TEXT NOT NULL, builder_version INTEGER NOT NULL,
  subject_type TEXT NOT NULL, subject_id TEXT,
  bundle_json TEXT NOT NULL, bundle_hash TEXT NOT NULL,
  computed_at INTEGER NOT NULL, expires_at INTEGER
);
CREATE INDEX fact_bundles_subject_idx ON fact_bundles(org_id, builder, subject_id, computed_at DESC);

CREATE TABLE recommendations (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                          -- 'REORDER','ACCOUNT_DECAY','SILENT_QUOTE','PRICE_BAND','DEADSTOCK','ATTACH_GAP'
  subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
  fact_bundle_id TEXT NOT NULL REFERENCES fact_bundles(id),
  headline TEXT NOT NULL, body TEXT NOT NULL,
  value_paise INTEGER, value_label TEXT,       -- e.g. 'upper bound if all repriced to median'
  evidence_json TEXT NOT NULL,                 -- [{type,id,quote?}] every id must exist in the bundle
  assumptions_json TEXT NOT NULL,              -- [{key,value,editable:true}]
  downside_json TEXT,                          -- {ifWrongLow:..., ifIgnoredHigh:...}
  confidence TEXT CHECK(confidence IN ('HIGH','MEDIUM','LOW')),
  freshness_at INTEGER NOT NULL,               -- oldest as_of among the facts used
  generated_at INTEGER NOT NULL, expires_at INTEGER,
  holdback INTEGER NOT NULL DEFAULT 0,         -- 1 = computed but deliberately not shown
  shown_at INTEGER,
  action TEXT CHECK(action IN ('ACTED','DISMISSED','SNOOZED','WRONG_DATA')),
  action_reason TEXT, action_by_user_id TEXT REFERENCES users(id), action_at INTEGER,
  outcome_json TEXT, outcome_checked_at INTEGER
);
CREATE INDEX recs_open_idx    ON recommendations(org_id, kind, generated_at DESC) WHERE action IS NULL;
CREATE INDEX recs_subject_idx ON recommendations(org_id, subject_type, subject_id);

CREATE TABLE model_calls (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  task TEXT NOT NULL, prompt_version INTEGER NOT NULL, schema_id TEXT NOT NULL,
  model_id TEXT NOT NULL,
  fact_bundle_id TEXT REFERENCES fact_bundles(id), bundle_hash TEXT,
  input_tokens INTEGER, output_tokens INTEGER, latency_ms INTEGER,
  schema_valid INTEGER NOT NULL, numeric_guard_passed INTEGER NOT NULL,
  citation_guard_passed INTEGER NOT NULL,
  blocked_numerals_json TEXT, blocked_citations_json TEXT,
  fell_back INTEGER NOT NULL DEFAULT 0,        -- rendered the deterministic template instead
  created_at INTEGER NOT NULL
);
CREATE INDEX model_calls_idx ON model_calls(org_id, task, created_at DESC);
```

### 2.10 Connector, consent, retention, audit

```sql
CREATE TABLE connectors (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('CALL','MESSAGING','EMAIL','LEDGER','INVENTORY')),
  adapter_key TEXT NOT NULL,                   -- the ONLY place a vendor is named in the DB
  display_name TEXT NOT NULL,
  config_json TEXT NOT NULL,                   -- non-secret only
  secret_ref TEXT,                             -- name of the Worker secret. Never the value.
  mode TEXT NOT NULL CHECK(mode IN ('WEBHOOK','PULL','RELAY')),
  status TEXT NOT NULL DEFAULT 'DISABLED' CHECK(status IN ('DISABLED','ENABLED','ERROR')),
  last_seen_at INTEGER, last_error TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX connectors_uniq ON connectors(org_id, adapter_key);

CREATE TABLE connector_events_raw (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  received_at INTEGER NOT NULL, event_ts INTEGER,
  signature_ok INTEGER NOT NULL,
  payload TEXT NOT NULL, payload_sha256 TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'RECEIVED'
    CHECK(state IN ('RECEIVED','PROCESSED','QUARANTINED','FAILED','IGNORED')),
  quarantine_reason TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  produced_interaction_id TEXT REFERENCES interactions(id)
);
CREATE UNIQUE INDEX cer_ext_idx   ON connector_events_raw(org_id, connector_id, external_id);
CREATE INDEX cer_state_idx        ON connector_events_raw(org_id, state, received_at);

CREATE TABLE connector_cursors (
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL REFERENCES connectors(id) ON DELETE CASCADE,
  stream TEXT NOT NULL,                        -- 'sales_vouchers','stock_summary','messages'
  cursor TEXT, last_run_at INTEGER, last_ok_at INTEGER,
  PRIMARY KEY (org_id, connector_id, stream)
);

CREATE TABLE webhook_nonces (                  -- replay protection, TTL-swept by cron
  org_id TEXT NOT NULL, connector_id TEXT NOT NULL,
  nonce TEXT NOT NULL, seen_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, connector_id, nonce)
);
CREATE INDEX webhook_nonces_sweep_idx ON webhook_nonces(seen_at);

CREATE TABLE consents (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK(subject_type IN ('CONTACT','PARTY','CHANNEL_VALUE','USER')),
  subject_id TEXT NOT NULL,                    -- contact id, party id, E.164, or user id
  purpose TEXT NOT NULL CHECK(purpose IN ('CALL_RECORDING','MESSAGE_STORAGE','EMAIL_STORAGE','MARKETING')),
  state TEXT NOT NULL CHECK(state IN ('GRANTED','REFUSED','WITHDRAWN','UNKNOWN')),
  method TEXT,                                 -- 'PRE_CALL_ANNOUNCEMENT','WRITTEN','IN_APP'
  announcement_version TEXT, language TEXT,
  evidence_id TEXT REFERENCES interaction_evidence(id),
  granted_at INTEGER, withdrawn_at INTEGER,
  recorded_by_user_id TEXT REFERENCES users(id), created_at INTEGER NOT NULL
);
CREATE INDEX consents_subject_idx ON consents(org_id, subject_type, subject_id, purpose, created_at DESC);

CREATE TABLE retention_policies (
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  retention_class TEXT NOT NULL CHECK(retention_class IN ('AUDIO','TRANSCRIPT','DERIVED')),
  retain_days INTEGER,                         -- NULL = indefinite (DERIVED only)
  updated_by_user_id TEXT REFERENCES users(id), updated_at INTEGER NOT NULL,
  PRIMARY KEY (org_id, retention_class)
);

CREATE TABLE erasure_requests (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
  requested_at INTEGER NOT NULL, requested_via TEXT,
  state TEXT NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','EXECUTING','DONE','REFUSED')),
  executed_at INTEGER, rows_affected_json TEXT, refusal_reason TEXT
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id), actor_kind TEXT NOT NULL CHECK(actor_kind IN ('USER','SYSTEM','CONNECTOR')),
  action TEXT NOT NULL, subject_type TEXT NOT NULL, subject_id TEXT NOT NULL,
  before_json TEXT, after_json TEXT, request_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_subject_idx ON audit_log(org_id, subject_type, subject_id, created_at DESC);
CREATE INDEX audit_actor_idx   ON audit_log(org_id, actor_user_id, created_at DESC);
```

---

## 3. Storage placement

| Artefact | Store | Why |
|---|---|---|
| Card photos, WhatsApp media ≤ 5 MB | KV `CARD_MEDIA` (existing) | already working; do not migrate what is not broken |
| **Call audio, any audio corpus, PDFs** | **R2 (new binding `EVIDENCE`)** | KV caps a value at 25 MB, has no lifecycle rules, and its cost model is wrong for a growing corpus. A 7-min Opus call is ~840 KB; 15,000 calls/yr is ~13 GB — trivial in R2, wrong in KV. |
| Transcripts, extraction payloads | D1 | ~6 KB per call transcript; 15k/yr ≈ 90 MB plus FTS index, against a 5–10 GB ceiling |
| Fact bundles | D1 `fact_bundles`, gzipped if > 32 KB | must be replayable; hash-addressed |

`interaction_evidence.store` records which. Add the R2 binding before ingesting any call audio; renaming `src/lib/storage/r2.ts` → `src/lib/storage/media-kv.ts` and introducing a real `r2.ts` is part of that step.

---

## 4. Migration path

The product is live with client data. Every step below is additive or reversible; the one irreversible step is fenced.

**Mechanism.** Numbered SQL files in `app/migrations/`, applied by `wrangler d1 migrations apply carddesk-exhibition-db --remote`. **Before every step:** take a D1 export (`wrangler d1 export`) to R2 and record the timestamp — D1 Time Travel gives 30-day point-in-time restore and is the real rollback for anything a `DROP` cannot undo. `app/drizzle.config.ts` should be deleted or rewritten for `dialect: 'sqlite'`; today it is dead Postgres config that will mislead the next reader.

**What is never safe, in any step:**
- rewriting `leads` rows other than to set newly added nullable columns
- dropping or altering `leads.event_id`, `leads.client_lead_id`, `lead_assets`, `lead_activities`
- changing an existing `CHECK` enum (SQLite requires a full table rebuild; on a live D1 that is a 12-step dance and a real outage risk)
- deleting any bytes from KV or R2

### M1 — Preflight (no schema change)

Fix the dead Drizzle config; add a CI check that `schema.ts` and `migrations/*.sql` agree (a test that runs the migrations into an in-memory SQLite and diffs `sqlite_master` against Drizzle's generated DDL). Add the layer-dependency test from §1.2. Add `triggers.crons` and the R2 binding to `wrangler.jsonc` with no consumers yet.
*Rollback:* revert the commit.

### M2 — Identity spine (additive)

Create `parties`, `party_relations`, `party_sites`, `contacts`, `contact_channels`, `identity_queue`, `audit_log`, `user_scopes`. Add nullable `party_id`, `contact_id` to `leads`.
No existing code reads the new tables. Live behaviour unchanged.
*Rollback:* `DROP TABLE` the new tables; the two `leads` columns are nullable and harmless if left.

### M3 — Backfill identity (data only, idempotent)

A Worker route `POST /api/admin/backfill/identity` (manager + internal token), processing 200 leads per invocation, ordered by `created_at`, resumable via a cursor in `connector_cursors`:

1. For each lead, normalise `primary_phone` / `primary_email` into candidate channel values.
2. Resolve using §2.3's order. If a party is found, link. If not, create a party from `company_name` (or from `full_name` when `company_name` is null, `kind='INDIVIDUAL'`), a contact from `full_name`, and channels from every value in `extraction.phones` / `extraction.emails`, marking `source='CARD_EXTRACTION'` and `source_evidence_id` where the asset is known.
3. Name-only matches go to `identity_queue` as `MERGE_CANDIDATE`. **Do not auto-merge on name.**
4. Set `leads.party_id`, `leads.contact_id`.

Verification before proceeding: `SELECT count(*) FROM leads WHERE party_id IS NULL` equals the count of leads with no phone, no email and no company name, and that number is explainable row by row.
*Rollback:* `UPDATE leads SET party_id=NULL, contact_id=NULL`; truncate the new tables. Nothing else touched.

### M4 — Interactions and evidence (additive)

Create `interactions`, `interaction_evidence`, `interaction_extractions`, `extracted_fields`, `corrections`, `activities`, `promises`, `consents`, `retention_policies`, `interactions_fts`. Backfill one `interactions` row per lead (`kind='EXHIBITION_CAPTURE'`, `source_connector='APP'`, `external_id = leads.client_lead_id`, `legacy_lead_id = leads.id`) and one `interaction_evidence` row per `lead_assets` row (`store='KV'`, `retention_class='TRANSCRIPT'` for text, `'AUDIO'` for voice). Copy `leads.extraction` / `leads.insight` into `interaction_extractions` as `card_v1` / `conversation_v1`. Copy `lead_activities` into `activities`.

`lead_assets` and `lead_activities` are **not** dropped. They remain the source of truth for the live UI until M7.
*Rollback:* drop the new tables. Live reads never touched them.

### M5 — Dual write (code only, feature-flagged)

`POST /api/leads` writes the lead exactly as today **and**, in the same D1 batch, the party/contact/channel/interaction/evidence rows. `src/lib/ai/pipeline.ts` additionally writes `interaction_extractions` and `extracted_fields`. Behind `ORG_FLAG_DUAL_WRITE`; if the second half throws, the batch fails and the whole capture fails — so it must be tested against a real capture before the flag goes on. Run the M3/M4 backfill again afterwards to catch anything written between backfill and flag.
*Rollback:* flag off. Legacy path is untouched code.

### M6 — Non-exhibition capture

`leads.event_id` is `NOT NULL` and must not be altered. Instead, seed one sentinel event per org (`name='Direct — not an exhibition'`, `is_active=0`) and use its id for any lead not captured at a show. **Reason:** removing a NOT NULL in SQLite is a full table rebuild on live data; a sentinel row costs one insert and one line of code, and all exhibition-attribution queries already filter on a specific `event_id`. Analytics must therefore exclude the sentinel explicitly when computing show pulses — assert that in the metric's test.

Also in this step, replace `leads_client_id_idx` with `UNIQUE(org_id, client_lead_id)`:
```sql
DROP INDEX leads_client_id_idx;
CREATE UNIQUE INDEX leads_org_client_id_idx ON leads(org_id, client_lead_id);
```
Safe because device-generated UUIDv4s do not collide; this closes the cross-tenant idempotency leak.
*Rollback:* recreate the old index (will succeed while there is one tenant).

### M7 — Read switch (code only, per-route flag)

Desk list, lead detail, review queue and Ask read from `interactions` + `parties` + `extracted_fields`, joining `leads` only for `stage`, `verified`, `needs_review`. One route at a time, each behind its own flag, each verified against the legacy view by a diff script that renders both and compares.
*Rollback:* flip the route's flag.

### M8 — Commercial and product spine (additive)

Create `product_families`, `products`, `product_aliases`, `product_uoms`, `enquiry_lines`, `quotations`, `quotation_lines`, `lost_reasons`, `orders`, `order_lines`, `invoices`, `invoice_lines`, `credit_notes`, `receipts`, `bill_allocations`. No backfill possible — these fill from connectors (§5) and from the desk.
*Rollback:* drop.

### M9 — Inventory, analytics, intelligence (additive)

Create the §2.8 and §2.9 tables plus `connectors`, `connector_events_raw`, `connector_cursors`, `webhook_nonces`, `erasure_requests`. Wire the cron. Refactor `src/lib/ai/pipeline.ts` to write only through `core/extractions.ts`.
*Rollback:* drop; disable cron trigger.

### M10 — Retire the legacy projection (the one irreversible step)

Only after ≥ 6 weeks with every route on the new read path and zero reads of `leads` in the request logs. Move `stage`/`verified` onto a `party_pipeline` table, then keep `leads` as a **read-only archive** — do not drop it. **Reason:** it costs a few MB and it is the only remaining evidence of exactly what the original capture wrote.

---

## 5. Connector contracts

No vendor name appears outside `src/lib/connectors/adapters/<key>/`. The interfaces below are the entire contract; a new vendor is a new directory.

```ts
// src/lib/connectors/contracts.ts

export type ConnectorKind = 'CALL' | 'MESSAGING' | 'EMAIL' | 'LEDGER' | 'INVENTORY';

/** What a webhook adapter must be able to prove about an inbound request. */
export interface VerifiedEnvelope {
  externalId: string;          // vendor's stable event id. REQUIRED. No id ⇒ quarantine.
  eventTs: number;             // epoch ms from the payload, not from our clock
  nonce?: string;              // for replay protection when the vendor supplies one
  raw: string;                 // exact body bytes as text, for the payload hash
  parsed: unknown;
}

export interface WebhookAdapter {
  readonly key: string;
  readonly kind: ConnectorKind;
  /**
   * MUST: constant-time HMAC over the RAW body (never a re-serialised object);
   * MUST: reject |now - eventTs| > 300_000 ms;
   * MUST throw VerificationError — the caller then returns 401 and stores NOTHING.
   */
  verify(req: Request, secret: string): Promise<VerifiedEnvelope>;
  /** Pure. No I/O. Returns [] for events we deliberately ignore. */
  normalise(env: VerifiedEnvelope, ctx: NormaliseCtx): CanonicalInteraction[];
}

/** Pull adapters (ledger, inventory, mailbox) that we poll or that a relay pushes. */
export interface PullAdapter<TStream extends string> {
  readonly key: string;
  readonly kind: ConnectorKind;
  readonly streams: readonly TStream[];
  pull(stream: TStream, cursor: string | null, ctx: PullCtx):
    Promise<{ items: unknown[]; nextCursor: string | null; asOf: number }>;
  normalise(stream: TStream, item: unknown, ctx: NormaliseCtx):
    CanonicalInteraction[] | CanonicalDocument[];
}

/** Outbound. Every send has already passed an approval check before reaching here. */
export interface SendAdapter {
  readonly key: string;
  readonly kind: 'MESSAGING' | 'EMAIL';
  /** MUST pass idempotencyKey to the vendor where supported; MUST be safe to retry. */
  send(msg: OutboundMessage): Promise<{ providerMessageId: string; costPaise?: number }>;
  /** Free-reply window state, for cost control. Return null when the concept does not apply. */
  windowState?(to: string): Promise<{ freeUntil: number } | null>;
}

export interface CanonicalInteraction {
  externalId: string;
  kind: 'CALL'|'WHATSAPP'|'EMAIL'|'MEETING'|'SMS'|'OTHER';
  direction: 'INBOUND'|'OUTBOUND'|'INTERNAL';
  occurredAt: number; durationMs?: number;
  fromChannel: { channel: 'PHONE'|'WHATSAPP'|'EMAIL'|'LANDLINE'; valueRaw: string };
  toChannel?:  { channel: 'PHONE'|'WHATSAPP'|'EMAIL'|'LANDLINE'; valueRaw: string };
  threadKey?: string; subject?: string;
  bodyVerbatim?: string; bodyLanguage?: string;
  media?: Array<{ kind: 'PHOTO'|'AUDIO'|'DOCUMENT'|'MESSAGE_MEDIA';
                  fetch: () => Promise<{ bytes: ArrayBuffer; mime: string }>; }>;
  consentHint?: { purpose: 'CALL_RECORDING'; announcementVersion?: string; language?: string };
}

export type CanonicalDocument =
  | { doc: 'INVOICE';    externalId: string; /* header + lines, paise + UQC */ }
  | { doc: 'CREDIT_NOTE';externalId: string; }
  | { doc: 'RECEIPT';    externalId: string; allocations: Array<{ invoiceRef: string; amountPaise: number }> }
  | { doc: 'PARTY';      externalId: string; }
  | { doc: 'PRODUCT';    externalId: string; }
  | { doc: 'STOCK_SNAPSHOT'; runId: string; asOf: number; }
  | { doc: 'MOVEMENT';   externalId: string; lineIdx: number; };
```

### 5.1 Rules that apply to every connector

| Rule | Concretely |
|---|---|
| **Idempotency** | Every event carries `externalId`. `connector_events_raw` has `UNIQUE(org_id, connector_id, external_id)`; a duplicate INSERT is caught and returns 200 with no side effect. Downstream, `interactions` has the same unique key. A ledger document is keyed `(org_id, source_system, external_id[, line_idx])`. **A payload with no stable vendor id is quarantined, never synthesised** — a hash of the body looks stable and is not, because vendors re-send with changed metadata. |
| **Webhook verification** | HMAC-SHA256 over the raw request body, compared with `timingSafeEqual` (the pattern already in `requireInternalToken`). Secret from a Worker secret named in `connectors.secret_ref`; never from D1. Failure ⇒ `401`, log the connector id and nothing else, **store nothing**. |
| **Replay protection** | Reject `|now − eventTs| > 300 s`. Insert the vendor nonce (or `externalId`) into `webhook_nonces`; a PK conflict means replay ⇒ 200, no side effect. A cron sweeps rows older than 24 h. |
| **Quarantine** | Verified but unusable (unknown schema version, unresolvable party, missing required field, media fetch 404) ⇒ `state='QUARANTINED'` with a reason. Quarantined events are **never dropped** and are re-drainable after a fix. A quarantine screen is a real screen. |
| **Ordering** | Never assume it. Everything keys on `occurredAt` from the payload, not arrival order. Late-arriving history (a 6-month backfill) must produce identical analytics to live arrival — assert this with a test that shuffles a fixture set. |
| **Backpressure** | The webhook handler does: verify → insert raw → return 200. Nothing else. Processing happens in a drain job (§6). **Reason:** vendors do not replay forever, and a slow handler loses messages irrecoverably. |
| **Rate/cost** | `SendAdapter` refuses `template_category='MARKETING'` unless an explicit org flag is on. Where a free reply window exists, the sender prefers it. |
| **Secrets** | Only in the Worker environment, never in D1 or KV, never logged. A `redact()` helper wraps every connector log line. |

### 5.2 Per-kind notes

**CALL.** Handset-side recording is not implementable (Android removed the audio path and blocks the Accessibility route; iOS is closed), so the adapter is always a server-side telephony leg. The adapter must surface: direction, both numbers, duration, ring-no-answer, recording URL, and the announcement that played. **Consent gate lives in the core writer, not the adapter:** if there is no `consents` row with `state='GRANTED'` for `purpose='CALL_RECORDING'` on that channel value, the interaction is stored with `processing_status='SKIPPED_NO_CONSENT'` and the audio is **not fetched**. An opt-out routes on a non-recording trunk at the vendor — do not record-then-delete.

**MESSAGING.** Two ingestion shapes must both be supported by the same interface: live webhook events, and a bulk historical import (`PullAdapter` with a one-shot stream). Personal-number conversations are not reachable by any business API; the supported path is forwarding into a company number, which arrives as an ordinary inbound message whose `fromChannel` is our own staff — the normaliser must detect that and mark `direction='INTERNAL'` with a `forwarded_from` hint in the body, then queue it for party attribution.

**EMAIL.** `threadKey` from `References`/`In-Reply-To`, falling back to normalised subject + party. Attachments become evidence.

**LEDGER / INVENTORY.** The accounting host is a Windows process on the client LAN with no public endpoint; a Worker cannot dial in. The only shape is a **relay**: a small service on that machine authenticates outbound with an org-scoped token, long-polls `GET /api/relay/work`, executes the query locally, and `POST`s results to `/api/relay/results` with a run id. No inbound connection, no port forwarding, no static IP. Contract additions:

- `POST /api/relay/results` is idempotent on `(org_id, connector_id, run_id, chunk_seq)`.
- Every ledger-derived row carries `fetched_at`; **every UI that renders one shows the as-of** ("Ledger: ₹4,12,300 · as of 06:10 today"). A figure without an as-of is a bug.
- If the relay has not reported inside its expected interval, dependent screens say so instead of showing yesterday's number as today's.
- **Read-only in v1.** No voucher writing. Reason: the moment CardDesk can create a voucher it becomes accountable for the client's books and the accountant becomes an adversary — for a capability nobody asked for.

---

## 6. Analytics layer

### 6.1 Shape

Every metric is a module exporting:

```ts
export interface MetricModule<TRow> {
  id: string;                 // 'party.overdue_ratio'
  version: number;
  provenance: 'MEASURED'|'DERIVED'|'ESTIMATED'|'ASSUMED';
  formulaText: string;        // printed in the UI next to the number
  sufficiency: SufficiencySpec;
  /** Pure SQL + arithmetic. No model client is importable from this file. */
  compute(db: D1, orgId: string, since: string | null): Promise<{ rows: TRow[]; watermark: string }>;
}
```

`compute` must be re-runnable over the whole history and produce byte-identical output. Test every metric by running it twice and diffing.

### 6.2 On-read vs on-write vs on-schedule

| Class | Where | Examples | Why |
|---|---|---|---|
| **On write** | inside the mutating D1 batch | `orders.state_changed_at`, `invoices.outstanding_paise` after an allocation, `promises.state`, `party.last_interaction_at` | cheap, must never lag the thing it describes |
| **On read** | the request | date arithmetic on ≤ a few hundred rows: days overdue, quote ageing, a single party's timeline | one indexed query; caching it would only add staleness |
| **On schedule** | cron Worker → materialised table | `party_metrics`, `product_metrics`, price bands, ABC/XYZ, bootstrap quantiles, affinity | full-table scans; must not be in a user's request |

Rule of thumb: if the query scans more than ~5,000 rows or needs more than one pass, it is scheduled.

### 6.3 Cron plan

```jsonc
// wrangler.jsonc
"triggers": { "crons": [
  "*/5 * * * *",   // drain: connector_events_raw + outbox + AI job queue
  "30 0 * * *",    // 06:00 IST — nightly metrics (party, product, price bands)
  "0 19 * * *",    // 00:30 IST — retention sweep, nonce sweep, erasure execution
  "45 1 * * 1"     // 07:15 IST Monday — weekly recommendation generation
]}
```

The 5-minute drain is the substitute for Cloudflare Queues, which is a paid product. It reads up to N rows in `state='RECEIVED'`, processes with a per-row try/catch, and marks `PROCESSED`/`FAILED` with attempt counts and exponential backoff (`received_at + 2^attempts minutes`). **Reason for the polling table over Queues:** it stays inside the free tier, it is inspectable in SQL, and a stuck item is visible rather than invisible in a dead-letter queue.

Nightly metrics are chunked: each cron invocation processes a slice (e.g. 200 products) and writes a cursor, re-arming itself by leaving the run `PARTIAL`. **Reason:** the free Workers plan allows ~10 ms CPU per invocation, which is nowhere near enough for a bootstrap over 2,000 SKUs; chunking keeps each invocation small and makes the paid-plan upgrade an optimisation rather than a prerequisite. If the client moves to the paid Workers plan, raise `limits.cpu_ms` and reduce the chunk count — no code change.

### 6.4 Staying inside quotas

The binding constraints are D1 **rows read/day** and **rows written/day**, which are far tighter than storage. Verify current numbers against Cloudflare's published limits before relying on them; the design assumes free-tier reads in the low millions/day and writes in the low hundreds of thousands/day.

| Technique | Effect |
|---|---|
| **Incremental watermarks.** Every scheduled metric takes `since = last watermark` and reads only new documents. | The nightly job reads yesterday's rows, not the corpus. |
| **Upsert only on change.** `party_metrics` rows are rewritten only when a field actually differs (compare a row hash). | Turns 800 writes/night into ~40. |
| **One materialised row per subject**, not per subject per day. History lives in `metric_runs`, not in a fact table. | Bounds the table at |parties| + |products|. |
| **Covering indexes** on every scheduled query's filter+sort. | Avoids scans that inflate rows-read. |
| **Cache read-path aggregates in KV** with a 60 s TTL keyed `agg:{orgId}:{metric}:{paramHash}`, for dashboard counters only. | Dashboard refreshes stop hitting D1. |
| **Never `SELECT *`** in a scheduled job. | Rows read is counted by rows, but column pruning keeps result sets small enough to hold in a 128 MB Worker. |

Every materialised row carries `computed_at`, and every screen renders it. A stale number that says it is stale is honest; an unlabelled one is a future argument.

### 6.5 Sufficiency gates

```ts
export type Sufficient<T> =
  | { ok: true; value: T; provenance: Provenance; asOf: number }
  | { ok: false; reason: 'INSUFFICIENT_DATA';
      missing: string;          // 'lead_time_receipts'
      have: number; need: number;
      remedy: string;           // 'one more goods receipt from this supplier'
      etaHint?: string };
```

Gates that must exist before the corresponding metric ships:

| Metric | Gate |
|---|---|
| reorder point | ≥ 6 non-zero demand periods, ≥ 3 measured receipts for that `(product, supplier)`, ≥ 90 days history |
| lead-time σ | ≥ 3 receipts, **same supplier, same product** — never pooled |
| demand pattern (XYZ) | ≥ 12 monthly observations |
| overdue ratio / decay | ≥ 4 orders for that party |
| quote conversion by SKU | ≥ 8 closed quotes |
| price band | ≥ 8 invoice lines in 12 months |
| basket affinity pair | ≥ 25 co-occurring invoices, lift ≥ 1.5, one-sided Fisher p < 0.05, computed at **family** level |
| any year-on-year seasonal claim | ≥ 2 prior same-window observations, and the observation count is printed |
| quantile at level *q* | requires `n_pos ≥ 1/(1−q) − 1`; asking for p95 on 8 observations returns INSUFFICIENT_DATA |

A failed gate renders a card naming the missing input and the remedy — never a blank, a zero, or a dash. Where possible, show sensitivity instead: "480 units, and between 390 and 610 across the plausible lead-time range."

---

## 7. Intelligence layer

### 7.1 The only input: a FactBundle

```ts
export interface FactBundle {
  bundleId: string; bundleHash: string;      // sha256 of the canonical JSON
  builder: string; builderVersion: number;
  orgId: string; subject: { type: string; id: string };
  computedAt: number;
  freshness: { oldestAsOf: number; sources: Array<{ system: string; asOf: number }> };
  facts: Fact[];                              // every number the model may use
  citations: Citation[];                      // every interaction it may quote
  assumptions: Array<{ key: string; value: string|number; editable: boolean }>;
  insufficient: Array<{ metricId: string; missing: string; have: number; need: number; remedy: string }>;
}

export interface Fact {
  id: string;                                  // 'f7' — cited by this id in the output
  metricId: string; label: string;
  value: number | string;
  display: string;                             // '₹12.46L' — the ONLY rendering allowed downstream
  unit?: string;
  provenance: 'MEASURED'|'DERIVED'|'ESTIMATED'|'ASSUMED';
  asOf: number;
  inputs?: string[];                           // fact ids or row refs, for the tap-through
}

export interface Citation {
  id: string;                                  // 'c3'
  interactionId: string; evidenceId?: string;
  occurredAt: number;
  quote: string;                               // verbatim span, in its original language
  span?: { startMs: number; endMs: number } | { charStart: number; charEnd: number };
}
```

Bundle builders live in `analytics/bundles/`. They are the only place the two layers touch. A builder never calls a model and never returns a raw table row — everything is a `Fact` with a `display` string already formatted (Indian grouping, lakh/crore, paise→rupees), so the model has no reason and no ability to format a number itself.

### 7.2 The pipeline

```
buildBundle() → persist fact_bundles → assemble prompt (version-pinned)
  → model call with responseSchema
  → 1. schema validation      (structure)
  → 2. citation guard         (every citation id exists in bundle.citations)
  → 3. numeric guard          (every numeral in the prose exists in bundle.facts)
  → 4. persist model_calls
  → pass ⇒ render; fail ⇒ deterministic template of the same facts, fell_back=1
```

**Schema validation.** One JSON schema per task in `intelligence/schemas/`, with a stable `schema_id`. Handed to the model as `responseSchema` (the repo already does this in `/api/ask`) *and* re-validated on our side, because a provider honouring a schema is not a guarantee. Reject, do not repair.

**Citation guard.** Every `factId` and `citationId` referenced in the output must exist in the bundle. A dangling reference is a hard fail — it is the signature of a fabricated quote.

**Numeric guard.** Extract every numeral from the generated prose and assert each appears in the bundle. Normalise before comparing, so all of `1840000`, `18,40,000`, `18.4L`, `18.4 lakh`, `₹18,40,000` match the same fact:

```ts
function numeralsIn(text: string): string[];      // digits with separators, L/Cr/lakh/crore suffixes
function canonicalise(n: string): string;         // → integer string in the fact's base unit
// pass = every canonicalise(numeral) ∈ { canonicalise(f.value), canonicalise(f.display) }
// Allowlist: ordinals in prose ("the first"), and dates already present as facts.
```

~80 lines, microseconds, and it turns a policy into a test. Log every block with the bundle hash — the audit table of blocked generations is itself a trust artefact worth showing the owner.

**Deterministic fallback.** Every task ships with a template renderer that produces an acceptable, unglamorous answer from the same bundle. A guard failure degrades the sentence, never the numbers. If a task cannot be written as a template, it is the wrong task for a model.

### 7.3 What the model is allowed to do

| Allowed | Forbidden |
|---|---|
| choose which fact matters most today | compute or restate any quantity not in the bundle |
| rank a list whose scores are given | change a rank's underlying score |
| write the "why now" sentence, citing fact ids | assert causality the facts do not support |
| translate and summarise, alongside the verbatim | edit, correct or replace a verbatim transcript |
| classify (intent, objection category, complaint type) | resolve an identity, create a product, confirm a promise |
| propose an extraction with an evidence span | write a value onto a core row |
| draft outbound copy | send anything |

### 7.4 Insufficient data propagates

`FactBundle.insufficient` is non-empty ⇒ the prompt states plainly which inputs are missing and instructs the model to say so. If a **required** fact for a task is insufficient, the task does not run at all: the UI renders the sufficiency card directly. Never spend a model call to say "I don't know" when arithmetic already knows why.

### 7.5 A recommendation's four blocks

Every recommendation renders identically, and the shape is enforced by the schema:

1. **RECOMMEND** — the action and quantity, already rounded to the binding real constraint (MOQ, pack multiple, price break, truckload), not the mathematical optimum.
2. **BECAUSE** — 3–5 evidence lines, each a `Fact` or `Citation` with tap-through to the invoice, voucher, photo or audio span.
3. **ASSUMING** — the `ASSUMED` inputs in play, editable in place so the reader can overrule one and watch the number move.
4. **IF THIS IS WRONG** — a two-sided computed downside, both sides from the same distribution that produced the quantity. No extra computation, and it is what makes an engineer-owner trust the first block.

Plus, on every card: `freshness_at` rendered as an as-of, and a one-tap `ACTED / DISMISSED / SNOOZED / WRONG_DATA`. Dismissal requires **no** justification and dismissal rates are **never** shown per person — a high rate may mean the rep is right and the model wrong, and making dismissal costly converts the evaluation signal into silent non-use.

**Holdback.** 1 in 5 eligible recommendations is generated with `holdback=1` and not shown. A +60-day job joins both arms back to invoices. Be honest about power: at ~300 recommendations/quarter with a 20% holdback you accumulate ~60 held-back subjects per quarter and cannot claim anything credible for two or three quarters. State that on the evaluation screen rather than shipping a confident number.

---

## 8. Platform-wide rules

### 8.1 Tenant isolation

- Every tenant-reachable table has `org_id`. A table without it cannot pass review.
- All reads go through `core/tenancy.ts` helpers that take a `SessionContext` and inject `org_id = ?`. Raw `db.select()` in a route handler is a CI failure (grep rule).
- A cross-org id in a path parameter returns **404, not 403** — 403 confirms the row exists.
- Storage keys are prefixed `{orgId}/{yyyy}/{mm}/{uuid}`; the media token signer already binds a key, and the verifier must additionally assert the key's org prefix matches the session.
- Connector secrets are per-connector Worker secrets referenced by name; two orgs never share one.
- Every scheduled job iterates orgs explicitly and passes `orgId` down. No job may run "for all rows".

### 8.2 Failure rules

| Situation | Behaviour |
|---|---|
| Model unavailable | capture still succeeds; interaction sits `PENDING`; UI shows the determinate stage checklist, not a spinner |
| Connector down | dependent screens print "ledger last synced 14:20 yesterday" and suppress figures that would be misleading. **Never show a stale number without its as-of.** |
| Guard failure in intelligence | fall back to the deterministic template; record `fell_back=1`; never surface unvalidated prose |
| Extraction produced a numeral with no evidence span | the proposal is rejected at insert; the interaction is flagged for review |
| Any error surfaced to a user | distinguish unreachable · unauthenticated · forbidden · not-found · invalid, and pass the server's own message through. Never replace "invalid credentials" with "session expired" — that exact masking has already cost this codebase a debugging session. |
| Drain job repeated failure | after 5 attempts, `state='FAILED'` with the full error; it appears on the quarantine screen. Nothing is silently dropped. |
| `bool` where a number is expected | rejected explicitly (`requireNumber` already exists) — `bool` is a subclass of `int` in the sibling codebase and has bitten twice |

### 8.3 Retention

Three clocks, three classes:

| Class | Default | Notes |
|---|---|---|
| `AUDIO` | 90 days | highest-risk artefact, value falls off after the dispute window |
| `TRANSCRIPT` | 3 years | matches the Limitation Act period for a contract claim |
| `DERIVED` | indefinite | ordinary business records: "this party ordered 200 on 14 Mar at ₹158" |

Pinning: any evidence attached to a live order, open complaint or flagged dispute has `pinned=1` and is exempt until the parent closes. The nightly sweep deletes bytes from KV/R2 and sets `deleted_at` + `deleted_reason` on the row — **the tombstone survives**, so a later query can say "the audio for this call was deleted on 12 Jan under the 90-day policy" rather than pretending it never existed.

Defaults are org-editable within a range; the erasure path is built in M9, not later. Retrofitting retention under a compliance deadline is a schema migration nobody wants to do in a hurry.

### 8.4 Consent

- No model ever sees audio lacking a `consents` row with `state='GRANTED'` for the purpose. **The gate is in `core/consent.ts`, in code — never in a prompt.**
- Consent records what was actually said: `announcement_version`, `language`, timestamp, and the evidence id of the announcement audio.
- A per-contact opt-out routes on a non-recording path at the vendor. Do not record-then-delete.
- Employee voice is personal data too: a recording notice to staff is a `consents` row with `subject_type='USER'`, and the rep-controlled "personal — do not process" switch writes `state='REFUSED'` for that call. Without that switch the sales team will conclude the tool is surveillance and sabotage the whole rollout long before any regulator looks.
- Erasure: `erasure_requests` → executor deletes bytes, nulls verbatim text, retains aggregate `DERIVED` counts, writes `rows_affected_json`. One action, auditable.

### 8.5 Things that must never be built

Carried forward as hard constraints, not preferences:

- No per-seat, licence or entitlement concept.
- No required fields on any capture surface. A required field is where someone types `asdf`.
- No activity leaderboards, call counts, CRM-hygiene scores, or GPS beat-tracking. Any metric a person can lift by working harder for an afternoon measures willingness, not effectiveness — and it is the mechanism by which the evidence corpus becomes fiction.
- No generic configuration layer, custom-object builder or form designer. In-app config is limited to named lists, weights and thresholds; everything else is a git commit.
- No auto-send, and no bulk-approve button that hides what will go out.
- No model-authored numeral anywhere on any screen.
- No hard delete of evidence outside the retention/erasure paths.
- No feature gating: no limits on users, pipelines, contacts or stored evidence. The only ceilings are real Cloudflare and model costs, managed by retention policy and model tier.
- **No backend module without the screen a human reaches it through.** The sibling codebase reached 10 modules to 2 screens and it was the single biggest problem in it. The inventory and customer analysts are exactly the kind of work that produces impressive, invisible modules.
