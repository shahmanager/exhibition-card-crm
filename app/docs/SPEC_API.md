# API specification

All responses are JSON unless noted. Successful endpoints generally return the value
directly. Failures use:

```json
{
  "code": "INVALID_INPUT",
  "message": "Human-readable explanation",
  "details": null
}
```

Supported error codes: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `INVALID_INPUT`,
`CONFLICT`, `UPSTREAM_FAILURE`, `RATE_LIMITED`, `INTERNAL`. Responses are `no-store`.

## Authorization classes

- **Public:** no prior session; endpoint must still validate/rate-limit input.
- **User:** active collector or manager session.
- **Manager:** active manager session.
- **Internal:** valid internal token; used only where explicitly supported.

Server session `orgId` is the tenant authority. Never accept tenant authority from body,
query, headers, card text, model output, or provider payload.

## Routes

| Method/path | Auth | Purpose and effects |
|---|---|---|
| `POST /api/auth/signin` | Public | configured manager/booth sign-in and bootstrap behavior |
| `POST /api/auth/login` | Public | manager email/password login |
| `POST /api/auth/pin-login` | Public | collector PIN login |
| `GET /api/auth/me` | User | current safe user record |
| `POST /api/auth/logout` | User/cookie | delete session and clear cookie |
| `POST /api/uploads/sign` | User | validate kind/MIME/bytes/UUID, rate-limit, issue signed KV PUT |
| `PUT /api/uploads/put?token=` | signed token | enforce signed metadata/body and write KV |
| `GET /api/assets?token=` | signed token | return private KV media with stored MIME |
| `POST /api/leads` | User | idempotent lead/assets D1 batch and asynchronous AI start |
| `GET /api/leads` | Manager | filtered cursor list summaries |
| `GET /api/leads/[id]` | Manager | full tenant-owned lead and signed media URLs |
| `PATCH /api/leads/[id]` | Manager | edit allowed extraction/insight/stage/verified/note fields + activity |
| `DELETE /api/leads/[id]` | Manager | delete activities/assets/lead, then associated KV objects |
| `POST /api/leads/[id]/retry` | Manager | reset/restart bounded processing |
| `POST /api/leads/[id]/bop360-retry` | Manager | resubmit a DONE lead to BOP360; replay-safe on `clientLeadId`, records SENT/LINKED/FAILED in `bop360_sync` (see `BOP360_BRIDGE.md`) |
| `POST /api/leads/[id]/merge` | Manager | merge duplicate according to route contract |
| `POST /api/leads/[id]/activities` | Manager | append human CRM note |
| `POST /api/leads/[id]/draft-followup` | Manager | return editable WhatsApp/email draft; never send |
| `POST /api/process/[leadId]` | Manager/Internal | invoke processing under retry rules |
| `GET /api/stats/today` | Manager | today’s operational stats |
| `GET /api/report/day` | Manager | daily hot list/interests/hour/call order |
| `POST /api/ask` | Manager | interpret question, query authorized leads, grounded answer |
| `GET /api/export?format=csv` | Manager | filtered CRM CSV download |
| `GET /api/team` | Manager | collector activity/status |
| `GET/POST /api/users` | Manager | user administration per current route validation |
| `POST /api/events` | Manager | create event |
| `PATCH /api/events/[id]` | Manager | update/activate event within tenant |

Inspect route source for exact current fields before writing a client. This spec records
intent and authorization; shared request/response types live in `src/types/index.ts`.

## Capture contract

### Sign upload

Request:

```json
{
  "clientLeadId": "UUIDv4",
  "kind": "CARD_IMAGE",
  "mimeType": "image/jpeg",
  "bytes": 123456
}
```

Allowed kinds: `CARD_IMAGE`, `VOICE_NOTE`. Allowed MIME types are explicitly listed in
the route/storage code. Maximum: 12 MB. Response contains `storageKey` and a short-lived
application-relative `uploadUrl`.

### Create lead

Request shape:

```json
{
  "clientLeadId": "UUIDv4",
  "capturedAt": "ISO-8601 timestamp",
  "noteTranscript": "optional browser/typed text",
  "noteLanguage": "optional language code",
  "assets": [
    {
      "kind": "CARD_IMAGE",
      "storageKey": "server-issued key",
      "mimeType": "image/jpeg",
      "bytes": 123456
    }
  ]
}
```

One or two assets are accepted. Each storage key must exactly match the authenticated
organization, client lead id, and kind. An active tenant event is required.

## Lead list filters

`GET /api/leads` supports current route/query implementation fields:

- `temperature=HOT|WARM|COLD`
- `stage=NEW|CONTACTED|QUALIFIED|WON|LOST`
- `capturedById=<id>`
- `needsReview=true|false`
- `q=<text>`
- `limit=1..200`
- `cursor=<opaque cursor>`

Response includes `items` and `nextCursor`. Dashboard summaries intentionally exclude
raw media and large raw-text fields.

## PATCH safety

Current allowlist: `extraction`, `insight`, `stage`, `verified`, `noteTranscript`.
Unknown fields are rejected. Extraction/insight replacement updates denormalized
columns. Future work should move toward field-level schemas and optimistic concurrency;
do not widen the allowlist without tests.

## Future integration API rules

Call/WhatsApp/email provider webhooks must add:

- cryptographic signature verification before parsing into CRM;
- raw event id + provider idempotency key;
- replay-window validation;
- organization resolution from server-owned connector configuration;
- payload size/type limits and quarantined invalid events;
- immutable raw-event reference and normalized interaction record;
- retry/reconciliation behavior and delivery/processing status;
- no direct model instruction execution from provider text.
