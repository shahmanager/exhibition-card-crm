# Codebase map

## Root

| Path | Purpose |
|---|---|
| `AGENTS.md` | mandatory working rules |
| `CLAUDE.md` | Opus/Claude entry pointer |
| `README.md` | human start page |
| `DEPLOYMENT.md` | production runbook |
| `next.config.ts` | Next config and browser security headers |
| `open-next.config.ts` | OpenNext adapter configuration |
| `wrangler.jsonc` | Worker/D1/KV/rate-limit bindings and non-secret vars |
| `tailwind.config.ts` | design-token to utility mapping |
| `migrations/` | ordered D1 migrations |
| `scripts/seed.ts` | local/remote data seeding logic; inspect target carefully |
| `scripts/ai-smoke.ts` | explicit Gemini smoke test |
| `tests/` | Node test suite, including static contract regressions |

## Application routes

| Route | Mode | Entry file |
|---|---|---|
| `/login` | public auth | `src/app/login/page.tsx` |
| `/capture` | collector | `src/app/(collect)/capture/page.tsx` |
| `/dashboard` | manager | `src/app/(desk)/dashboard/page.tsx` |
| `/leads/[id]` | manager | `src/app/(desk)/leads/[id]/page.tsx` |
| `/review` | manager | `src/app/(desk)/review/page.tsx` |
| `/ask` | manager | `src/app/(desk)/ask/page.tsx` |
| `/report/day` | manager | `src/app/(desk)/report/day/page.tsx` |
| `/team` | manager | `src/app/(desk)/team/page.tsx` |
| `/settings` | manager | `src/app/(desk)/settings/page.tsx` |

`src/app/(desk)/layout.tsx` applies server auth, resolves the workspace identity via
`lib/desk/workspace.ts`, and renders `DeskShell` navigation.
`src/middleware.ts` performs early cookie/path routing but never replaces server guards.

## Capture path

| File | Responsibility |
|---|---|
| `components/capture/CollectScreen.tsx` | camera/gallery/recording UI, save feedback, batch rules |
| `lib/media/capture.ts` | downscale, readability heuristic, recorder, speech recognition |
| `lib/media/batch.ts` | card-photo grouping |
| `lib/media/mime.ts` | normalize browser MIME values |
| `lib/offline/queue.ts` | IndexedDB queue, upload/lead sync, retries, timeout, mutex |
| `api/uploads/sign/route.ts` | authorize metadata and issue signed deterministic upload |
| `api/uploads/put/route.ts` | verify token/body and write KV |
| `api/leads/route.ts` | idempotent D1 creation, tenant validation, start processing |

Debug capture in that order. Browser success messages are not persistence proof; trace
IndexedDB deletion and D1 creation.

## AI path

| File | Responsibility |
|---|---|
| `lib/ai/client.ts` | model selection, retry/fallback, usage/error wrapper |
| `lib/ai/card-extraction.ts` | image schema, full-photo prompt, normalization |
| `lib/ai/conversation.ts` | audio transcription and commercial structuring |
| `lib/ai/pipeline.ts` | orchestration, storage reads, status, denormalization |
| `lib/ai/duplicate.ts` | deterministic phone/email duplicate check |
| `lib/ai/image.ts` | image preprocessing/model utility |
| `lib/ai/error-status.ts` | upstream error classification |
| `api/process/[leadId]/route.ts` | guarded manual/internal process entry |
| `api/leads/[id]/retry/route.ts` | manager retry transition |

AI schema and TypeScript types must evolve together. Update `SPEC_AI_PIPELINE.md`.

## CRM and UI

| File | Responsibility |
|---|---|
| `components/desk/Shell.tsx` | sidebar/command-bar frame, workspace identity, mobile disclosure nav |
| `components/desk/TodayBrief.tsx` | the landing screen: computed brief, clickable claims, grouped work |
| `components/desk/LeadsClient.tsx` | the full table: search, view/sort state, table-or-list switch |
| `components/desk/use-lead-feed.ts` | the ONE lead fetch/poll/mutate hook both screens read |
| `components/desk/DeskAlert.tsx` | the one failure banner: server's message, data-is-safe, way back |
| `components/desk/SummaryStrip.tsx` | operational counts that are also the saved-view selector |
| `components/desk/LeadCard.tsx` | lead list item below 1024px and for Ask results |
| `components/desk/LeadTableRow.tsx` | dominant manager table row and sortable header |
| `components/desk/LeadDetail.tsx` | full record, editing, evidence, delete/retry |
| `components/desk/ActionButtons.tsx` | call/WhatsApp/email/VCF/follow-up draft actions |
| `components/desk/ActivityTimeline.tsx` | append/display CRM activities |
| `components/desk/PipelineSelector.tsx` | sales stage |
| `components/desk/InlineField.tsx` | extraction correction |
| `lib/leads/views.ts` | saved-view predicates and counts shared by the strip and the table |
| `lib/desk/workspace.ts` | org + active event for the shell, org-scoped, fails soft |
| `lib/desk/initial-leads.ts` | server-side first paint, reads D1 directly (never self-fetches) |
| `lib/leads/brief.ts` | deterministic day brief: sentences, exclusive groups, monograms |
| `lib/time/india-day.ts` | the IST day boundary every server route must use for "today" |
| `lib/products/catalog.ts` | the client's TIJ printer/cartridge catalogue, aliases and compatibility map |
| `lib/products/match.ts` | free text → catalogue items, deterministically; guards bare part numbers |
| `components/desk/ProductReadout.tsx` | shows what was recognised, what was not, and what else fits |
| `lib/leads/queries.ts` | tenant-scoped list/detail query and signed media URLs |
| `lib/format.ts` | safe display and contact-link formatting |
| `src/app/globals.css` | design tokens and global behavior |

Design work starts with the shell, hierarchy, and shared tokens—not isolated component
decoration.

## Auth and API infrastructure

| File | Responsibility |
|---|---|
| `lib/auth/session.ts` | hash/verify secrets, create/read/delete sessions/cookies |
| `lib/auth/login-navigation.ts` | role destination behavior |
| `lib/auth/login-browser-state.ts` | clear stale client cache/state |
| `lib/api/guard.ts` | `requireUser`, `requireManager`, internal token boundary |
| `lib/api/respond.ts` | uniform errors/status/no-store response wrapper |
| `api/auth/helpers.ts` | client IP, auth attempts, account lookup helpers |
| `lib/security/rate-limit.ts` | Cloudflare limiter binding wrapper/fallback |

If login submits successfully but stays on page, inspect response, cookie, navigation,
middleware, and service-worker/browser cache in sequence.

## Database and storage

| File | Responsibility |
|---|---|
| `lib/db/schema.ts` | Drizzle schema and relations by convention |
| `lib/db/index.ts` | Cloudflare D1 binding access |
| `lib/storage/r2.ts` | current KV storage and signed-token implementation |
| `lib/storage/read-after-write.ts` | bounded KV visibility retry |
| `lib/storage/upload-stream.ts` | stream/content-length upload validation |
| `lib/storage/index.ts` | storage exports |

Historical filename warning: `r2.ts` uses `CARD_MEDIA` KV today.

## Vantage and intelligence

| File | Responsibility |
|---|---|
| `lib/vantage/client.ts` | client module flags/policy/context boundary |
| `lib/vantage/followup.ts` | follow-up prompt and JSON validation |
| `api/leads/[id]/draft-followup/route.ts` | manager draft endpoint |
| `api/ask/route.ts` | grounded filter interpretation and lead answer |
| `api/report/day/route.ts` | deterministic daily aggregation |

Goals 3–5 do not yet have connector or normalized interaction modules.

## Test routing

| Concern | Tests |
|---|---|
| login/session/navigation | `login-*.test.ts`, `middleware-auth.test.ts` |
| capture/offline/media | `capture-reliability`, `media-mime`, `storage-*` |
| Worker runtime boundaries | `worker-boundaries.test.ts` |
| model configuration | `model-config.test.ts` |
| dashboard/lead UI contracts | `dashboard-exhibition-ui`, `lead-detail-production` |
| written note/sales intent | `sales-intent-and-written-notes.test.ts` |
| security boundaries | `security-soft-hardening.test.ts` |
| Goal 2 draft | `vantage-followup.test.ts` |

Static source assertions protect known Worker/browser regressions but are not enough for
new behavior. Add functional unit/integration tests plus browser flow where practical.
