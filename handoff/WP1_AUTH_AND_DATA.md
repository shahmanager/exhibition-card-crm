# WP1 — Auth, data layer, admin API

**Assigned:** Zed · GPT-5.6 — security-sensitive and blocks every other package, so it goes to a model whose behaviour is known.
**Depends on:** WP0 scaffold. **Blocks:** everyone — build this first and fast.

## Read before you start

`docs/AGENT_RULES.md` · `docs/SPEC_API.md` · `src/types/index.ts` ·
`src/lib/db/schema.ts` · `handoff/FILE_OWNERSHIP.md`

## What a person can do when you are finished

A manager signs in with email and password and sees an empty dashboard. They create a
collector called Ramesh with PIN 4417. Ramesh signs in on a phone with just that PIN,
stays signed in, and his phone can create leads that appear in the database with his
name on them. A collector who types the dashboard URL directly gets bounced.

## Tasks

**1. Session auth.** Password hashing with `scrypt` (Node built-in — no bcrypt
dependency). Session token generated with `crypto.randomBytes`, stored **hashed** in
`sessions`, set as an httpOnly, secure, sameSite=lax cookie. `getSession()` helper
returns `{ user, orgId }` or null.

Collector sessions last 90 days. Logging a booth worker out mid-exhibition loses leads;
the mitigation is that a collector token can do nothing except create leads.

**2. PIN login.** A 4-digit PIN is low entropy on purpose — a worker keys it in
one-handed. Compensate: PINs are scoped to an org, hashed, and the endpoint is
rate-limited to 5 attempts per 15 minutes per org+IP. On lockout say exactly that in
plain words with the time remaining.

**Wrong PIN returns "Incorrect PIN", not "session expired".** Surfacing the server's
actual meaning is a hard rule here — that exact masking bug has already cost this team
real debugging time.

**3. Guards.** `src/lib/api/guard.ts` exposing `requireUser()` and
`requireManager()`. Every handler calls one. **Deny by default — no open mode, no dev
bypass, no `?debug=1` escape.** Every query filters by the session's `orgId`; an
`orgId` in a request body is never trusted.

Also add `src/middleware.ts` for route-level redirects: a collector hitting a `(desk)`
route goes to `/capture`, a manager hitting `/capture` goes to `/dashboard`. Middleware
is a convenience, not the security boundary — the handlers are.

**4. Uploads.** `POST /api/uploads/sign` returns a presigned R2 PUT. Allowlist
`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mp4`, `audio/mpeg`.
Reject over 12MB. Keys namespaced `{orgId}/{leadId-or-clientLeadId}/{kind}-{uuid}`.

Put it behind the adapter in `src/lib/storage/` (`putObject`, `getSignedUrl`,
`getSignedUploadUrl`) so swapping to Vercel Blob or S3 is one file (D4).

**5. `POST /api/leads` — the most important handler in the app.**

Upsert on `clientLeadId`. A repeat call with the same id returns 200 and the existing
lead: not a duplicate, and not a 409. The offline queue *will* retry after a lost
response, and this constraint is what makes that safe (D6).

Stamp `capturedById` / `capturedByName` from the session and `eventId` from the org's
active event — never from the body. Set `processingStatus: PENDING`, attach assets,
update the user's `lastSyncAt`, then fire `POST /api/process/{id}` with the internal
token **without awaiting it**, and return.

Target under 200ms. **It must never await a model call** (D5). If WP3 has not landed
yet, fire at the route anyway and ignore the 404 — leave a comment saying so.

**6. Read APIs.** `GET /api/leads` with the `LeadFilters` params, cursor pagination,
returning `LeadSummary` — do not select `rawText` or assets into the list query.
`GET /api/leads/[id]` returns the full lead with signed asset URLs and activities.
`PATCH` allows manager-editable fields only and writes a SYSTEM activity naming what
changed. Also `/retry`, `/merge`, `/activities`, `/stats/today`, `/team`.

**7. Admin.** Create and list collectors (`{ name, pin }`), create events, set exactly
one active per org.

**8. `/login`.** One page, branded to `docs/SPEC_DESIGN.md`. Two modes on one screen:
a large 4-digit number pad as the default, and a small "Manager sign in" link revealing
email + password. The number pad is what a booth worker sees first.

## Pitfalls that will bite you

- `bool` is not a number. Reject a boolean where a number is expected, explicitly.
- Never return a raw session token in any response body.
- Neon scales to zero. Use the pooled connection string and expect a ~500ms cold start
  on the first request; do not add a retry loop that masks it as an error.
- Do not write seed data into a route handler. `scripts/seed.ts` is WP0's.

## Definition of done

Every flow in "What a person can do" performed **in a browser**, not just in tests.
Report which ones you actually ran in `handoff/REPORT_WP1.md`.
