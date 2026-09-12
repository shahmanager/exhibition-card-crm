# BOP360 bridge — CardDesk capture → BOP360 CRM

Live link, not a second pipeline. CardDesk keeps capturing, extracting, and
retrying exactly as before; one thin server-side adapter submits each
processed lead to the existing BOP360 capture contract. No second
extraction, no second CRM record, no CardDesk-side Twenty calls.

## Contract

- Target: `POST {BOP360_API_BASE_URL}/vantage/v1/captures`
- Transport auth: `x-collector-session: {BOP360_COLLECTOR_SESSION_ID}` (the
  event-scoped BOP360 collector session, server env only). No Twenty token is
  involved; the browser never sees this value.
- Success: `201 { captureId, replayed: false }` new,
  `200 { captureId, replayed: true, row }` replay. The replay `row` carries
  `crm_sync_status` / `failure_reason`, which is how CardDesk learns LINKED
  without any extra read.
- BOP360 reads the workspace from the session row. `exhibitionId` must match
  the session's exhibition or the ingest is denied before any write.

## Configuration (server-only)

| Variable | Meaning |
|---|---|
| `BOP360_API_BASE_URL` | BOP360 origin, e.g. `https://bop.example.com` |
| `BOP360_EXHIBITION_ID` | BOP360 exhibition this deployment feeds |
| `BOP360_COLLECTOR_SESSION_ID` | Collector session a BOP manager issued for that exhibition |
| `BOP360_FORWARD_TIMEOUT_MS` | Outbound timeout, default `15000` |

Set them as plain environment variables locally (`.env.local`, never
committed) and as Cloudflare secrets/vars on deploy
(`wrangler secret put BOP360_COLLECTOR_SESSION_ID`, vars for the rest).
Unset means the bridge is disabled: leads process normally, no sync row is
written, lead detail shows "Not connected". None of these names may gain a
`NEXT_PUBLIC_` prefix — the session ID is a credential.

Operator setup, in order:

1. BOP manager creates the BOP360 exhibition and issues a collector session
   (`POST /vantage/v1/collector-sessions`, `exhibitions:manage`), expiring
   after the event.
2. Operator stores the three values server-side only and confirms the
   CardDesk active event is the same physical exhibition (a wrong
   `BOP360_EXHIBITION_ID` fails closed with a retryable sync error).
3. After the event the manager revokes the session
   (`POST /vantage/v1/collector-sessions/:sessionId/revoke`); queued
   CardDesk retries then fail as FAILED with a reason instead of landing
   anywhere unexpected.

## Field mapping (CardDesk → BOP360)

| CardDesk | BOP360 capture field |
|---|---|
| `clientLeadId` (device UUID, ADR-002) | `captureUuid` — the idempotency key on both sides |
| `capturedAt` | `capturedAt` (strict UTC `...​.sssZ`) |
| active-event exhibition (config) | `exhibitionId` |
| collector session (config) | `sessionId` + `x-collector-session` header |
| `extraction.*` (card fields) | `cardFields` incl. linker keys `company`/`name`/`email` plus phones, website, addresses, GSTIN, `rawText`, `capturedByName` |
| `assets[]` (CARD_IMAGE/VOICE_NOTE) | `assetSet[]` — storage keys as opaque references; bytes stay in CardDesk KV |
| card photo + `extraction.rawText` | evidence `CARD` |
| `extraction.writtenNotes[]` | evidence `NOTE` (transcript; photo is the reference) |
| voice asset + `noteTranscriptEn ?? noteTranscript` | evidence `VOICE` |
| `insight.requirements[]` | proposal `NEEDS { needs }` |
| `insight.interestedIn` + quantities + commercial signals | proposal `PRODUCTS { products }` |
| intent `CONFIRMED_ORDER`/`SOFT_ORDER` | proposal `SOFT_ORDER { products, commitments }` |
| intent `HOT_ENQUIRY`/`ENQUIRY` + summary | proposal `ENQUIRY { needs }` |

Implementation: `src/lib/bop360/mapping.ts` (pure, unit-tested).

## Sync states (both systems)

CardDesk `bop360_sync` per lead: `PENDING` (never attempted / bridge off) →
`SENT` (accepted, CRM link pending) → `LINKED` (BOP360 row confirms) or
`FAILED` + `lastError` (retryable via lead detail or
`POST /api/leads/[id]/bop360-retry`, manager only). Attempts are counted;
processing status is never rewritten by the bridge.

BOP360 exhibition captures show `PENDING`/`LINKED`/`FAILED` + reason per
capture under the correct exhibition; `retry-crm-link` stays a Twenty
manager path.

## Security boundary

- CardDesk browser holds no BOP360 credential. Only the Worker/server reads
  the session ID, and only to call this one endpoint.
- The session authorizes exactly one exhibition's ingest. It cannot read,
  link, correct, manage, or touch Twenty — BOP360 derives an identity with
  only `capture:submit`, and every other route still demands a Twenty
  session.
- CRM linking happens inside BOP360 (Twenty API with the manager's session
  or a server-side client), guarded by capture claim + idempotency key +
  LINKED short-circuit: one capture, one Company/Person, even on retry.
- Denial messages carry reasons, never the credential. Media bytes never
  cross: BOP360 stores CardDesk storage-key references.
