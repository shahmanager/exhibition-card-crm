# SPEC_API — frozen HTTP contract

All routes live under `/api`. All request and response bodies use the types in
`src/types/index.ts`. **Do not add, rename or reshape a route without the integrator.**

## Ground rules

- Every failure returns the `ApiError` envelope with an accurate status code:
  401 `UNAUTHENTICATED` · 403 `FORBIDDEN` · 404 `NOT_FOUND` · 400 `INVALID_INPUT` ·
  409 `CONFLICT` · 502 `UPSTREAM_FAILURE` · 500 `INTERNAL`.
  A wrong password returns 401 `INVALID_INPUT`-style message "Incorrect PIN", **not**
  a session-expired message. Masking this is the bug we have already paid for.
- Auth is a `session` httpOnly cookie. **Every handler authenticates.** There is no
  open mode, no dev bypass, no `?debug=1`. Deny by default.
- Role is enforced server-side in every handler. A collector token calling any desk
  route gets 403 — never rely on the UI hiding it.
- Every response is scoped to the caller's `orgId`. Never trust an `orgId` in a body.
- `bool` inputs must be validated as booleans; numeric inputs rejected if boolean.

## Auth

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/auth/pin-login` | public | `{ orgSlug, pin }` → sets cookie, returns `User`. Rate-limit 5 attempts / 15 min per org+IP; lock and say so plainly. |
| POST | `/api/auth/login` | public | `{ email, password }` for managers. Same rate limit. |
| POST | `/api/auth/logout` | any | Clears cookie, deletes session row. |
| GET | `/api/auth/me` | any | Returns `User`. The client uses this to decide Collect vs Desk. |

## Capture (collector + manager)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/uploads/sign` | `{ kind, mimeType, bytes }` → `{ storageKey, uploadUrl }`. Presigned R2 PUT, 15-minute expiry. Reject any mime outside the allowlist and any size over 12MB. |
| POST | `/api/leads` | Body `CreateLeadRequest`. **Upsert on `clientLeadId`** — a repeat call with the same id returns 200 and the existing lead, never a duplicate and never a 409 (D6). Writes the lead with `processingStatus: PENDING`, attaches assets, stamps `capturedBy` from the session and `eventId` from the org's active event, updates the user's `lastSyncAt`, then fires `/api/process/{id}` without awaiting it. |

Returns within ~200ms. **Never awaits a model call** (D5).

## Processing (internal)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/process/[leadId]` | Requires `x-internal-token` matching `INTERNAL_TOKEN`. Sets PROCESSING, runs the pipeline in SPEC_AI_PIPELINE.md, writes `extraction`/`insight` plus the denormalised columns, runs duplicate detection, sets `needsReview`, sets DONE or FAILED with the full error text. Increments `processingAttempts`; refuses past 3. |

## Desk — leads (manager only)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/leads` | Query params per `LeadFilters` → `{ items: LeadSummary[], nextCursor }`. Default sort `capturedAt` desc. `q` searches name, company, note, tags. |
| GET | `/api/leads/[id]` | Full `Lead` including assets (with signed URLs) and activities. |
| PATCH | `/api/leads/[id]` | Partial update of manager-editable fields only: extraction fields, insight fields, `stage`, `verified`, `noteTranscript`. Writes a SYSTEM activity describing the change. Rejects any attempt to edit `capturedBy*`, `clientLeadId`, `orgId`. |
| POST | `/api/leads/[id]/retry` | Re-fires processing. Resets attempts to 0. |
| POST | `/api/leads/[id]/merge` | `{ intoLeadId }`. Moves assets and activities, keeps the richer field set, soft-deletes the loser, writes a SYSTEM activity on the survivor. |
| POST | `/api/leads/[id]/activities` | `{ body }` → appends a `NOTE`. |
| POST | `/api/leads/[id]/draft-followup` | → `{ whatsapp: string, email: { subject, body } }`. Generates text only. **Sends nothing.** |

## Desk — intelligence & admin (manager only)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/ask` | `AskRequest` → `AskResponse`. See SPEC_AI_PIPELINE.md §4. Must answer only from stored rows; when nothing matches, say so. |
| GET | `/api/stats/today` | → `TodayStats`. |
| GET | `/api/team` | → `CollectorStatus[]`. |
| GET | `/api/export` | `?format=csv` with the same filters as `/api/leads`. Streams CSV of every field. |
| GET | `/api/report/day` | → the end-of-day summary payload. |
| GET | `/api/users` · POST | List / create collectors: `{ name, pin }`. Manager only. |
| POST | `/api/events` · PATCH `/api/events/[id]` | Create an event, set active. Exactly one active per org. |

## Realtime

None. Desk Mode polls `/api/leads` and `/api/stats/today` every 15 seconds while the
tab is visible. Websockets are not worth the free-tier complexity for a screen a
manager glances at; revisit only if the demo feels laggy.
