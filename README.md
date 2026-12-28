# CardDesk

Offline tolerant lead capture and booth CRM for live exhibitions.

Staff photograph a visiting card, optionally record a 10 second voice note or capture a handwritten requirement in the same photo, and move to the next visitor. The app keeps original media, extracts contact details and sales intent with Gemini, and gives managers a clean follow up list with review and duplicate states.

**Live:** https://carddesk-exhibition.devam-vantage.workers.dev (login required)

## Proof

- 500+ leads captured across two live exhibitions
- Live since August 2026
- 35 test files across capture, sync, auth and pipeline boundaries
- Every query scoped by session orgId

## What it handles

- **Bad hall wifi:** capture enters IndexedDB before sync. Deterministic client UUID for idempotency, retry backoff, bounded wait, and recovery on online, focus and interval.
- **Model quota:** 1 to 3 Gemini calls per lead, 3 attempt cap, manager visible retry, and review queues for low confidence fields and duplicates.
- **Evidence:** raw photo and audio remain immutable beside AI output.
- **Safety:** role based auth, org scoping, rate limits, SSRF checks, and browser security headers.
- **Follow up:** manager approved editable drafts. Nothing sends automatically.

## Stack

- Next.js 15 App Router, React 19, TypeScript, Tailwind 3
- Cloudflare Workers via OpenNext, D1 with Drizzle, KV for private media
- IndexedDB queue, Gemini via `@google/genai`

## Run and verify

See [app/README.md](app/README.md) for local setup and verification commands. Current status and known limits are in [app/docs/PROJECT_STATUS.md](app/docs/PROJECT_STATUS.md).

## Repo map

- `app/` application
- `docs/` project brief, decisions, specs, progress
- `handoff/` agent rules, file ownership, work packages

## Engineering notes

The build used parallel coding agents against frozen contracts. Start with `docs/AGENT_RULES.md`, `docs/PROJECT_BRIEF.md`, and `handoff/FILE_OWNERSHIP.md` before changing code.

## Limits

Per lead latency and per lead cost are not benchmarked. Automatic outbound, call recorder ingestion, and WhatsApp integration are not implemented.
