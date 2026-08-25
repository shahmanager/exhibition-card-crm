# Decision log — what was chosen, why, and what would change it

## D1 — Stack: Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui

**Why:** one language and one repo for API and UI, which matters when independent AI
agents are building parts in parallel — a worker touching the capture screen and a
worker touching the AI pipeline share the same type definitions with no serialisation
boundary to disagree about. It is also the stack coding agents produce the fewest
errors in.

**Rejected:** separate FastAPI backend + React frontend (what Emergent generates). Two
runtimes, two deploy targets, two dependency sets, and a hand-maintained API contract
between them — all cost with no benefit at this size.

**Would change if:** we needed heavy Python-side ML, or this had to merge into the
Vantage Python codebase.

## D2 — Host: Vercel free tier

**Why:** native Next.js target, zero-config, preview deploy per branch (useful when
merging four workers' output), free custom domain via Cloudflare DNS.

**Rejected:** Cloudflare Pages/Workers — capable and the D1 database does not suspend,
but the Workers runtime imposes constraints (no Node APIs by default, execution limits)
that AI coding agents routinely get wrong. Not worth the debugging for one event.

**Note:** Vercel serverless functions have an execution limit. AI processing therefore
must NOT run inside the request that saves a lead. See D5.

## D3 — Database: Neon Postgres, accessed via Drizzle ORM

**Why:** real Postgres on a free tier, scale-to-zero with a sub-second cold resume.
Drizzle gives a schema in TypeScript that doubles as the shared type contract — the
same file the workers import.

**Rejected:** Supabase — its free tier *pauses a project after 7 days of inactivity*,
which is exactly the usage pattern of an exhibition app that runs twice a quarter.
A paused database on demo morning is an unacceptable failure mode.
**Rejected:** SQLite/D1 — fine technically, but Postgres full-text search is needed for
Ask-Your-Leads and is better than the alternatives here.

## D4 — File storage: Cloudflare R2, behind a storage adapter interface

**Why:** 10GB free and no egress charges. One exhibition is roughly 500 card images
plus voice clips — comfortably inside free limits with room for several events.

**Why an adapter:** `src/lib/storage/` exposes `putObject` / `getSignedUrl` and nothing
else. Swapping to Vercel Blob or S3 is one file. Avoids the vendor lock-in that
otherwise leaks into upload code written by three different workers.

## D5 — AI runs asynchronously, never in the save path

**Why:** R1 (15-second capture) and R2 (never lose a capture) both break if saving
waits on a model. A lead is written to the database the instant it arrives with
`processing_status = PENDING`; a separate worker route performs extraction and updates
the row.

**Consequence every worker must respect:** the UI must render a lead that has a photo
and audio but no name, company, or score yet. That is a normal state, not an error.

## D6 — Idempotency by client-generated UUID

Each device generates `client_lead_id` (UUIDv4) at capture time, before any network
call. The create endpoint upserts on it.

**Why:** the offline queue will retry uploads, and a retry after a response is lost in
a dead hall network would otherwise duplicate the lead. Server-generated IDs cannot
solve this. This is the single most important line of defence for R2.

## D7 — Model: `gemini-3.6-flash`, model ID held in an environment variable

**Why:** Google's named replacement for the retired 2.5 Flash; handles vision, and is
the correct price/performance point for card extraction. No `-preview` model is used
anywhere — preview endpoints are withdrawn without notice.

**Why the env var:** `gemini-2.5-flash` began returning 404 in July 2026, months ahead
of its published October shutdown. A model retirement must be a config change, not a
rebuild. `GEMINI_MODEL_ID` is read at call time.

**Open question for WP3:** whether `gemini-3.6-flash` accepts raw audio input directly.
If it does not, fall back to browser Web Speech API transcription on-device and send
Gemini text. Either way the raw audio file is uploaded and retained, so nothing is lost.

## D8 — Two roles, two entirely separate applications behind one login

**Why:** the fastest way to make software usable by an untrained worker is to delete
everything they do not need. A collector cannot reach the dashboard because the route
group does not render for their role — not because a menu item is hidden.

**Enforced at:** middleware (route level) and in every API handler (data level). A
collector token is rejected by desk endpoints server-side. Never rely on the UI alone.
