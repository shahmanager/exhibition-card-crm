# Architecture

## System shape

```text
Collector phone                              Manager laptop
  camera/gallery/mic                           Desk Mode CRM
          |                                         |
          +---------- HTTPS / session cookie -------+
                            |
                    Cloudflare Worker
                 Next.js via OpenNext
        +-----------+----------+-----------+
        |           |          |           |
       D1           KV       Gemini     provider adapters
  CRM + auth   photo/audio  extraction   future email/call/
                                      WhatsApp/research/inventory
```

Cloudflare is the current runtime boundary. The application does not require a
continuously running laptop or Node server.

## Modes

### Collect Mode

Route: `/capture`. Authorized collector or manager.

Device responsibilities:

- Acquire camera/gallery image and optional voice note.
- Downscale image and warn on likely unreadable input.
- Create UUIDv4 `clientLeadId` before network work.
- Commit blobs and metadata to IndexedDB.
- Drain with bounded timeout, retry backoff, online/focus/interval triggers, and one
  active drain mutex.
- Move to next visitor even when the hall network is poor.

### Desk Mode

Routes under the desk layout: dashboard, lead detail, review, Ask, reports, team,
settings. Manager authorization is checked on page data and manager-only API routes.

Desk Mode owns verification, correction, duplicate merge, stage, deletion, follow-up
drafts, reporting, and eventual integrations.

## Capture persistence sequence

```text
1. Device creates clientLeadId
2. Device writes capture + blobs to IndexedDB
3. POST /api/uploads/sign for each asset
4. PUT signed upload URL -> private KV object
5. POST /api/leads with asset metadata/storage keys
6. D1 atomic batch creates lead + assets and updates collector lastSyncAt
7. HTTP returns lead id
8. Next after() runs AI pipeline within Worker lifecycle
9. IndexedDB record is deleted only after successful server response
```

Idempotency:

- `clientLeadId` is unique in D1.
- Storage keys are deterministic: `{orgId}/{clientLeadId}/{assetKindLowercase}`.
- Upload retry overwrites the same KV key.
- Repeated lead POST returns the existing lead within the same organization.

Do not reorder local enqueue after network upload. The queue is the data-loss barrier.

## AI sequence

```text
lead PENDING
    |
    v
PROCESSING + attempts increment
    |
    +-- read card image from KV -- Gemini structured card extraction
    |
    +-- read voice from KV ------ Gemini transcription/translation
    |             (concurrent)
    v
combine voice/collector text + written-photo notes with source labels
    |
    v
Gemini structured commercial analysis
    |
    +-- deterministic duplicate match by normalized phone/email
    v
D1 update: raw transcripts + extraction + insight + denormalized list fields
    |
    +-- DONE: at least extraction or insight usable
    +-- FAILED: neither usable; maximum three failed attempts
```

Raw evidence and derived output are separate. AI may populate `extraction` and
`insight`; it must not replace photo/audio or original transcript.

## Data ownership

### D1 tables

| Table | Purpose | Ownership boundary |
|---|---|---|
| `orgs` | Tenant | root |
| `users` | manager/collector identity | `org_id` |
| `sessions` | hashed opaque session token | through user |
| `events` | active exhibition context | `org_id` |
| `leads` | capture, extracted CRM, status | `org_id` |
| `lead_assets` | private media metadata/key | through lead |
| `lead_activities` | human/system CRM timeline | through lead |

`src/lib/db/schema.ts` is code truth. `migrations/` is deployment history. When they
differ, stop and resolve before migration.

Important lead storage:

- Raw: `noteTranscript`, `noteLanguage`, `noteTranscriptEn`, media assets.
- Derived JSON: `extraction`, `insight`.
- Denormalized list/search fields: name, company, city, primary phone/email,
  temperature, score.
- Lifecycle: `processingStatus`, attempts/error/timestamps, stage, verified, review,
  duplicate pointer.

### KV media

Binding: `CARD_MEDIA`.

- Objects are private and accessed through HMAC-signed application routes.
- Upload/read tokens expire; objects currently do not.
- Object metadata stores MIME type.
- Per-object application limit is 12 MB.
- Deleting a lead attempts deletion of every referenced KV object.

The source filename `src/lib/storage/r2.ts` is historical; implementation currently
uses KV, not R2. Do not infer platform from filename.

## Authentication and authorization

- Session cookie: `carddesk_session`, HTTP-only, SameSite=Lax, Secure in production.
- Client receives an opaque token; D1 stores only SHA-256 hash.
- Session lifetime: inspect `src/lib/auth/session.ts` before changing.
- `requireUser()` permits collector/manager.
- `requireManager()` permits manager only.
- Internal process endpoint additionally supports `INTERNAL_TOKEN` authorization.
- Middleware performs early navigation checks; server guards are authoritative.
- Rate limiting combines Cloudflare edge bindings with application auth-attempt state.

Every organization-owned query must include `orgId` from the authenticated session.
Client-provided organization IDs are never authority.

## Failure semantics

| Failure | Intended behavior |
|---|---|
| Offline/stalled capture network | remain in IndexedDB, retry later, next visitor unblocked |
| Upload retry | same deterministic KV key, no new permanent object |
| Duplicate lead POST | return existing lead id |
| Card extraction fails, note insight works | DONE + needs review |
| Voice fails, card works | DONE; extraction preserved |
| Both AI outputs unusable | FAILED with manager-visible error/retry |
| Rate-limit binding unavailable | fail open to application fallback; exhibition stays available |
| Signed media token invalid/expired | deny |
| Unauthorized/cross-org lead | deny/not found without leaking record |
| Delete D1 succeeds, KV delete fails | lead deleted; log media cleanup pending |

## Deployment topology

- `next build` validates application production build.
- `opennextjs-cloudflare build` produces `.open-next/worker.js` and assets.
- Wrangler binds D1, KV, static assets, observability, and rate limiters.
- Secrets live in Cloudflare secret storage, never `wrangler.jsonc`.
- OpenNext warns about Windows compatibility. Build proof on Windows is useful; runtime
  verification against Cloudflare remains required after deploy.

## Extension architecture for Goals 2–5

Add stable core types first:

- account/contact normalization;
- interactions for call/WhatsApp/email;
- product/SKU catalog;
- approval/outbox/delivery audit;
- order/inventory snapshots;
- recommendation evidence and feedback.

Provider-specific code belongs behind adapters. Client-specific capability and policy
belongs in Vantage module configuration. Core CRM must not import one recorder or
WhatsApp vendor throughout the codebase.
