# Project status

> **Platform mission corrected on 2026-08-29.** Vantage is a modular business operating
> platform. CardDesk is its first edge-capture module and BOP is its first client/domain
> pack; neither defines global product scope. ADR-006 makes current Twenty the preferred
> foundation candidate pending a compatibility spike. The 2026-08-27 platform documents
> remain unreconciled BOP/module research; read `PLATFORM_REVIEW.md` before implementing
> from them. The goals below still describe the delivered CardDesk product accurately.

Last verified: 2026-08-26 (Asia/Kolkata)

## Release state

| Item | State |
|---|---|
| Live URL | `https://carddesk-exhibition.devam-vantage.workers.dev` |
| Deployed runtime source commit | `760e41c` |
| Active production Worker version | `d0088404-f0e2-47c5-8454-df8212cb40f0` at 100% traffic |
| Previous rollback Worker version | `d55f8217-ec87-4477-aaa6-d4d7bed3f5f8` |
| Frozen night release | `codex/night-security-sales-intent` at `2e1b872` |
| Documentation/handoff branch | `codex/project-docs-handoff`, based on the frozen night release |
| Production deployment from these branches | **Deployed 2026-08-26** |
| Remote push from these branches | **Merged and pushed to `origin/main`** |
| Desk redesign + platform scope | `codex/desk-redesign-foundation` — **not merged, not pushed, not deployed** |

Always verify Git and Cloudflare state again before deployment; identifiers above are a
dated handoff, not a permanent guarantee.

## Goal 1 — Card/photo + voice/written note to CRM

Status: **Implemented; hardening release deployed.**

Current capability:

- Collector and manager sign-in, role-aware navigation, logout.
- Camera or gallery photo selection and multi-photo capture.
- One voice note for a single lead; batch capture intentionally disables one shared
  voice note to prevent assigning one conversation to multiple visitors.
- Image downscaling/readability warning before enqueue.
- IndexedDB queue, deterministic client UUID, retry backoff, one active drain, bounded
  network wait, online/focus/interval recovery.
- Private Cloudflare KV photo/audio storage and D1 CRM persistence.
- Gemini visiting-card extraction, audio transcription/translation, structured sales
  summary, duplicate detection, review queue, retry, edit, merge, CSV export, delete.
- Manager CRM dashboard, lead detail, stage, activities, Ask, day report, team state.

Production release adds:

- Full-photo inspection for handwritten requirements outside the visiting-card edges.
- Unified voice/collector/written-photo evidence.
- `CONFIRMED_ORDER`, `SOFT_ORDER`, `HOT_ENQUIRY`, `ENQUIRY`,
  `GENERAL_INTEREST`, `NO_CLEAR_INTENT` classification with evidence.
- Prominent products/needs, quantity, next action, and written-photo note in CRM.
- Written-note dashboard fallback when secondary conversation analysis fails.
- Cloudflare edge rate limits, stricter media ownership validation, SSRF prevention,
  safer client-IP precedence, and browser security headers.

Retention truth:

- KV media currently has no automatic expiration TTL.
- Photos/audio remain until the lead is deleted or an intentional cleanup/migration is
  performed. Lead deletion removes D1 history and attempts KV media deletion.
- Signed media access links expire; stored media does not.

Known limitations:

- Handwriting/OCR is probabilistic. Original photo remains the audit fallback.
- Existing production leads are not automatically reprocessed after the night release.
- Free-tier quotas require monitoring during high-volume exhibitions.
- The current UI is functional but fails the desired premium design bar.

## Goal 2 — Contextual outbound follow-up

Status: **Draft generation exists; production workflow incomplete.**

Implemented:

- `POST /api/leads/[id]/draft-followup` is manager-only and tenant-scoped.
- Gemini returns schema-validated WhatsApp and email drafts.
- Lead detail displays editable draft text and opens prefilled WhatsApp/email clients.
- Configuration boundary exists in `src/lib/vantage/client.ts`.
- Automatic sending is disabled and manager approval is required by policy.

Missing before client rollout:

- Real client identity, approved catalog content, outcomes, product links, and claims.
- Product/catalog retrieval rather than one generic environment string.
- Approved background-research provider, citations, caching, and distinction between
  verified research and model inference.
- Persistent draft/outbox/message/audit records.
- Explicit approval state and sender identity.
- Tested Gmail/Microsoft/SMTP/WhatsApp connector and delivery status webhook.
- Template/version tracking, unsubscribe/suppression rules where applicable, retry and
  duplicate-send prevention.

Rule: do not enable automatic sending as a shortcut. Draft, review, approve, send,
record outcome.

## Goal 3 — Client call-recorder integration

Status: **Not implemented. Architecture planning required.**

Required external facts:

- Recorder vendor/product, API/webhook/export support, auth method, payload examples,
  participant identifiers, recording/transcript availability, retry behavior, and rate
  limits.
- Client authority, consent, retention, deletion, and access rules.
- How caller numbers map to CRM contacts when multiple people share a company.

Target outcome:

- Ingest call metadata and transcript/audio idempotently.
- Match to lead/account with confidence and human resolution for ambiguous matches.
- Extract caller, direction, last exchange, needs, objections, commitments, order
  status, products, inventory signal, next action, and evidence.
- Display an interaction timeline and update lead/account state without overwriting
  earlier evidence.

## Goal 4 — WhatsApp read/integration

Status: **Not implemented; feasibility is conditional.**

Do not assume a personal WhatsApp account can be read. Implementation requires an
official client-controlled WhatsApp Business integration or approved provider with
webhooks/API access. Needed before development:

- WhatsApp Business Account/provider and phone-number ownership.
- Permission scope, webhook verification details, payload samples, message status
  events, media access rules, conversation history availability, and retention policy.
- Contact-number matching and opt-out/suppression behavior.

Target outcome mirrors call ingestion: immutable interaction evidence, idempotent
webhooks, contact matching, actionable summary, commitments, follow-up, and audit.

## Goal 5 — Demand, sentiment, reorder, and inventory intelligence

Status: **Early single-source prototype only.**

Already present:

- `/ask` translates plain-English questions into constrained CRM filters and answers
  only from matched lead rows.
- Day report provides hot list, interests, hourly volume, and suggested call order.

Not yet Goal 5:

- No call, WhatsApp, outbound response, order, or inventory feeds.
- No account-level interaction history or last-contact truth.
- No product catalog normalization or SKU mapping.
- No inventory baseline, reorder cadence, forecast, confidence interval, or evaluated
  recommendation policy.
- No source/evidence drill-down for market assertions.

Build deterministic metrics first, then use AI to explain and prioritize them. Never
let a model fabricate demand or inventory numbers.

## Goal 6 — Premium AI-native CRM design

Status: **Slices A1 and A2 implemented on a branch; not reviewed visually, not deployed.**

Direction chosen by the client from three presented options: **Brief's information
architecture in Ledger's visual language** (D15, D16).

Done (`codex/desk-redesign-foundation`, local only):

- A1 design foundation — Ledger palette, Newsreader/IBM Plex pairing, `.figure` numerals,
  radii, elevation, focus, motion and status tokens; automatic dark mode removed
  (ADR-005). All status colours clear 5.9:1.
- A2 shell and navigation — sidebar with workspace identity, command bar, mobile
  disclosure navigation, day report reachable for the first time.
- Today (`/dashboard`) — deterministic day brief with clickable claims, work grouped by
  why it needs doing, designed all-clear and empty states.
- All leads (`/leads`) — the summary strip that doubles as the saved-view selector, one
  dominant table in the SPEC column order, designed empty/loading/capped/failed states.
- One shared lead feed, so the brief and the table cannot disagree.
- A3 lead workspace — verified against the SPEC information architecture
  (identity → commercial brief → stage → details → intelligence → actions → timeline →
  rail → delete); lead score is the screen's one hero figure.
- Review, Ask, day report, team, settings — verified on tokens with sentence-case
  metadata (13-surface guard in `tests/desk-dashboard-views.test.ts`); one hero figure
  each (remaining count, total leads, today's captures, steps left; Ask has no numeric
  content). Day report carries the ledger grid-break rule.

Outstanding for Goal 6:

- Visual review against the craft rules that need eyes, not tests (grid-break rhythm
  per screen, material grain, asymmetric motion feel) plus viewport screenshots at 390,
  768, 1024, 1440 — manual, belongs to the user until delegated.
- `title`/`label` type tokens still carry Collect Mode and sign-in (SPEC_DESIGN §2).
- Console keyboard layer (⌘K, arrows, single-key stage changes) — recommended, not built.

Target: premium Salesforce/Zoho-level information architecture with simpler scanning,
stronger taste, less visual noise, and contextual AI. It must feel intentionally
designed—not flashy, sterile, or templated.

Read `SPEC_DESIGN.md`. Redesign Desk Mode as a sequence of tested vertical slices.
Preserve Collect Mode reliability and large-target ergonomics.

## Immediate next sequence

1. Manual authenticated acceptance of capture, extraction, voice, CRM and written-note
   intent on the deployed build. This is the outstanding gate on the live release.
2. Audit the field team's handsets before designing call ingestion further
   (`CALL_INGESTION_DRIVE.md` §5) — coverage is a fact to be measured, not assumed.
3. Reconcile the four platform documents against `PLATFORM_REVIEW.md`. Nothing in them
   can be implemented until they stop contradicting each other.
4. Apply the Ledger craft rules to the lead workspace, which is now visibly inconsistent
   with Today and All leads.
5. Re-propose retention for proof-grade call audio and get the owner's sign-off.
6. Normalised party / interaction / product data. Every analytics, call, WhatsApp and
   inventory feature is blocked on it, and it is a migration against a live database.
7. Then Goal 2 outbox/approval with real client catalogue and outcomes.
