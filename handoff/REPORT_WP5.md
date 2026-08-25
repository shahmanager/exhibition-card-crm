# WP5 — Ask, review, export, day report

## What a person can now do
A manager can ask a natural-language question, inspect the interpreted filters and matching lead cards, rapidly verify uncertain leads, download an Excel-safe CSV, and open a screenshot-friendly day report.

## Implementation
- `app/src/app/api/ask/route.ts` implements interpretation, org-scoped SQL, and row-only answering. When Gemini is unavailable it uses a conservative local interpretation and deterministic answer; no lead data is sent to a model except SQL-returned rows.
- `app/src/app/(desk)/ask/**` provides the search bar, four examples, answer, interpretation, and matching `LeadCard`s.
- `app/src/app/(desk)/review/**` provides a queue, card image, amber low-confidence fields, inline fixes, Looks good, duplicate actions, and empty state.
- `app/src/app/api/export/route.ts` applies the lead-list filters and emits all lead columns as UTF-8 CSV with a BOM.
- `app/src/app/api/report/day/**` provides today's totals, hot list, interests, hourly capture counts, and suggested call order; the page has a print/screenshot action.

## Validation
- `npx tsc --noEmit` — passed.
- `npm run build` — compilation and type/lint phase passed, but Next page-data collection could not complete because this environment has no `DATABASE_URL`; it failed in pre-existing database-importing API routes (`/api/process/[leadId]` and `/api/leads/[id]/draft-followup`).
- Browser flows: not run. No database credentials or running app were available in this environment.

## Example question-and-answer verification
The requested seeded-database run could not be performed: `DATABASE_URL` and a running seeded database were not available. The following are the exact example questions the UI exposes and the expected response behavior, not fabricated run results:

| Question | Expected behavior |
|---|---|
| Who are the hot leads from Pune? | SQL filters `HOT` and Pune; answer names only returned rows and cites each row's stored reason. |
| Everyone who asked about pricing | SQL searches stored extraction, insight, and note text for pricing; answer names only returned rows. |
| Which leads want delivery this month? | SQL searches stored fields for delivery and applies the current month's range when interpreted; answer is row-grounded. |
| Summarise today | SQL restricts capture time to today's local date; answer summarizes returned rows. |
| Who should I call first tomorrow and why? | SQL returns the highest-scoring rows in the interpreted tomorrow window; answer explains stored reasons. |
| Which leads asked about quantum batteries in Reykjavik? | No matching rows should produce: `Nothing matched those filters. Try a broader question, such as “show all leads from Pune”.` No lead is invented. |

## Stubs, fakes, and unimplemented details
- Gemini interpretation and answer calls are implemented through WP3's `executeAiCall`; if `GEMINI_API_KEY` is absent, a deterministic fallback keeps local/demo use functional.
- Streaming answers were not added because the frozen `AskResponse` contract is a single JSON response and no streaming route contract exists.
- The Review duplicate presentation is compact rather than a full two-photo comparison; merge/keep-both actions use the existing WP1 merge contract.
- The day report is reachable at `/report/day`, but its nav link and a live badge in the shared `Shell.tsx` are blocked for the integrator; see `handoff/BLOCKED.md`.
- Browser/database seeded verification remains outstanding.

## Assumptions
- “This month”, “today”, and “tomorrow” use the server's local date/time because the frozen API contract carries no timezone field.
- The report's call order is highest `leadScore` first, including HOT and scores >= 40, capped at eight leads.
- CSV exports JSON objects in one cell and includes the persisted `processingError` because the API contract requests every extracted and AI field.
