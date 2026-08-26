# Opus 5 continuation brief

## Mission

Continue CardDesk without reconstructing the long conversation. Protect the live
exhibition capture path, finish Goals 2–5 in evidence-backed slices, and add Goal 6: a
premium, tasteful, AI-native CRM redesign.

## Mandatory opening sequence

1. Read `../AGENTS.md`.
2. Read `PROJECT_STATUS.md`.
3. Inspect `git status`, current branch, `git log --oneline --decorate -10`, and diff
   against `main`.
4. Read the relevant spec and only the files listed for the chosen task.
5. State whether work is local, committed, pushed, or deployed. These are different.
6. Never deploy or mutate production without explicit approval.

## Paste-ready task prompt

```text
You are continuing CardDesk, a live internal exhibition CRM. Read AGENTS.md,
docs/INDEX.md, docs/PROJECT_STATUS.md, and docs/OPUS5_HANDOFF.md before editing.

Production is client-used. Do not deploy, push main, rotate secrets, run remote D1
migrations, or modify production data without explicit approval. Use ordinary git,
not gh. Prefix shell commands with rtk. Work on a codex/ branch, use a failing test
before behavior fixes, preserve tenant isolation and offline capture, and update
docs/PROJECT_LOG.md plus any relevant spec/ADR before ending.

Choose one vertical task from the handoff plan. Load only its relevant files. State
prediction, acceptance criteria, verification, deployment state, and rollback.
```

## Product truth

CardDesk has two distinct environments:

- **Collect Mode:** phone in a noisy exhibition hall; speed, offline recovery, large
  targets, glare tolerance, and immediate next-visitor readiness dominate.
- **Desk Mode:** manager/salesperson on laptop; scanning, prioritization, evidence,
  correction, follow-up, and account history dominate.

Do not collapse them into one generic responsive dashboard.

## Current platform

- Next.js 15 App Router, React 19, TypeScript, Tailwind 3.
- Cloudflare Worker via OpenNext.
- D1/Drizzle for organizations, users, sessions, events, leads, assets, activities.
- KV `CARD_MEDIA` for private photos/audio.
- IndexedDB queue for offline capture.
- Gemini `gemini-3.5-flash-lite` primary and `gemini-3.1-flash-lite` fallback.
- Session cookie stores opaque token; D1 stores hash. Roles: collector/manager.
- Every server query/mutation must constrain `orgId`.

## Work package A — premium Desk Mode redesign

Goal: remove generic AI-dashboard footprint while preserving functionality.

Read:

- `SPEC_DESIGN.md`
- `src/app/globals.css`
- `tailwind.config.ts`
- `src/components/desk/Shell.tsx`
- `src/components/desk/DashboardClient.tsx`
- `src/components/desk/LeadCard.tsx`
- `src/components/desk/LeadTableRow.tsx`
- `src/components/desk/LeadDetail.tsx`
- `src/components/desk/ActionButtons.tsx`
- browser/UI tests under `tests/`

Implement as slices:

### A1. Design foundation

- Define neutral enterprise palette, typography scale, spacing, elevation, density,
  focus, status, table, and motion tokens.
- Replace indiscriminate rounded cards/shadows/all-caps labels with hierarchy driven by
  layout, type, rules, and selective surfaces.
- Keep status colors semantic and accessible.
- No dependency addition unless justified.

Acceptance:

- Existing pages compile with no broken token.
- Light/dark/system behavior is intentional, not accidental.
- Controls have visible focus and meet target sizes.
- Screenshots at 390, 768, 1440 widths show consistent system.

### A2. Shell + dashboard

- Create confident sidebar/top command area, clear workspace identity, useful global
  search/action placement, and denser manager scan path.
- Replace four generic stat cards with a compact operational summary.
- Make priority, sales intent, company/person, requested product, next action, owner,
  stage, and recency scannable without opening every record.
- Design filter/search/view controls as one coherent toolbar.

Acceptance:

- Manager answers “who needs action, what do they want, why now?” within one screen.
- Table remains keyboard accessible and horizontally contained.
- Loading/empty/failed/partial states match the system.
- Existing data/query behavior remains unchanged unless separately specified/tested.

### A3. Lead workspace

- Use a stable information architecture: identity/header, commercial brief, next
  action, timeline, contact/company, original evidence, AI details, controls.
- Put draft follow-up beside context it uses; make edits and evidence provenance clear.
- Keep photo and audio easy to inspect without dominating page.

Acceptance:

- Product need/order class cannot be missed.
- AI statement can be traced to voice, handwritten note, or card evidence.
- Stage/edit/delete actions have clear hierarchy and confirmation.
- Mobile remains usable; desktop uses width well.

Do not redesign Collect Mode in this package except shared-token compatibility.

## Work package B — Goal 2 production follow-up

Read:

- `src/lib/vantage/client.ts`
- `src/lib/vantage/followup.ts`
- `src/app/api/leads/[id]/draft-followup/route.ts`
- `src/components/desk/ActionButtons.tsx`
- `tests/vantage-followup.test.ts`
- `SPEC_API.md`

Foundation decisions needed:

- Client-approved catalog source and product identifiers.
- Client name, approved outcomes/claims, links/attachments, sender identities.
- Research provider and permitted data sources.
- Email connector; WhatsApp sending remains separate from WhatsApp reading.

Recommended slices:

1. Add client module configuration with validated, versioned catalog/context—not a
   generic prompt string.
2. Add `followup_drafts` and `outbound_messages` records with source lead, template,
   model/config version, content, status, approver, sender, timestamps, provider id,
   errors, and idempotency key.
3. Add manager review/edit/approve UI. Approval is a separate state transition.
4. Add one connector behind interface; send only approved content; record delivery.
5. Add research as a cited enrichment job with cache, source timestamp, and “unknown”
   fallback. Never present inference as research.

Acceptance:

- No message can send without explicit manager approval.
- Repeated click/retry cannot duplicate a send.
- Draft states and provider outcomes are auditable.
- Product links/claims come only from approved client context.
- Lead timeline records draft, approval, send, delivery/failure, and reply when known.

## Work package C — Goal 3 call recorder

Do not code vendor-specific ingestion until vendor documentation and sample payload are
provided. First create a contract decision document.

Likely shared model:

```text
interaction
  id, orgId, leadId/accountId nullable, source, externalId, type, direction
  occurredAt, participants, rawPayloadRef, mediaRef, transcript, language
  summary, sentiment, products, quantities, commitments, objections, nextAction
  matchStatus, matchConfidence, processingStatus, modelVersion, createdAt
```

Slices:

1. Vendor-neutral interaction schema and idempotency contract.
2. Signed webhook endpoint with replay protection and raw-event quarantine.
3. Phone/contact matching with ambiguous-match review queue.
4. Transcript analysis using evidence spans and schema validation.
5. Lead/account timeline and “last meaningful exchange.”
6. Retry, reconciliation, deletion, retention, and observability.

Acceptance:

- Duplicate webhook produces one interaction.
- Invalid signature never reaches CRM data.
- Ambiguous number never silently attaches to the wrong lead.
- Summary links to transcript evidence.
- Existing CRM fields are not destructively overwritten.

## Work package D — Goal 4 WhatsApp ingestion

Precondition: official client-controlled WhatsApp Business API/provider capability.
Personal-device scraping is out of scope.

Reuse Goal 3 interaction model. Add:

- webhook verification and message/status idempotency;
- inbound/outbound direction and conversation/provider IDs;
- text/media type with private media storage;
- phone normalization and human resolution;
- opt-out/suppression state;
- message reply threading and delivery states.

Acceptance:

- Only authorized webhook events enter the system.
- Deletion/retention policy covers provider payload and media.
- Contact matching is explainable and correctable.
- Outbound approval rules remain enforced.

## Work package E — Goal 5 sales/demand intelligence

Precondition: normalized lead, interaction, product/SKU, order, and inventory data.

Build layers:

1. Deterministic facts: enquiry/order counts, quantities, product demand, recency,
   follow-up outcomes, reorder intervals, inventory coverage.
2. Scored recommendations with documented formulas and confidence.
3. AI explanation grounded only in computed facts and cited interactions.
4. Human feedback: acted/dismissed/outcome, used to evaluate usefulness.

Target views:

- Accounts needing follow-up and exact reason/evidence.
- Estimated reorder windows with confidence and last purchase/exchange.
- Product demand trend by period/event/region/source.
- Inventory increase/decrease recommendation with assumptions and downside.
- Market sentiment by product/problem—not generic positive/negative prose.

Acceptance:

- Every number is reproducible without an LLM.
- Every recommendation shows evidence, freshness, confidence, and assumptions.
- Missing inventory/order data produces “insufficient data,” not fabricated guidance.
- Model summaries cannot name records outside the authorized organization/query.

## Architecture direction for Goals 2–5

Keep Vantage client modules isolated:

```text
core CardDesk
  auth + tenancy + leads + interactions + activities + outbox + evidence
       |
client module registry
  enabled capabilities + approved catalog + connector configuration + policies
       |
connectors
  call recorder | email | WhatsApp | research | inventory/order system
```

Ship only modules enabled for the client. Interfaces stay vendor-neutral; credentials
remain Cloudflare secrets. Provider adapters translate at the boundary.

## Debug map

| Symptom | Start here |
|---|---|
| Capture not saving | `CollectScreen.tsx` → `offline/queue.ts` → upload sign/put → leads POST |
| Photo exists, extraction empty | `storage/read-after-write.ts` → `ai/pipeline.ts` → `ai/card-extraction.ts` |
| Voice missing | browser media support → queued asset MIME → upload → `conversation.ts` |
| Correct login clears form | login network response → `login-navigation.ts` → middleware/session cookie |
| Dashboard missing lead | `leads/queries.ts` → `/api/leads` → `DashboardClient.tsx` |
| Lead detail 404 | desk page `leads/[id]` → `getLead` org filter → route/API session |
| Draft inaccurate | client config → prompt source fields → schema parser → UI draft state |
| Cross-tenant risk | `guard.ts`, every D1 query `orgId`, storage-key construction |
| Worker-only failure | OpenNext build, no CommonJS `require`, Cloudflare bindings/context |

## Required final handoff format

```text
OUTCOME: user-visible result
BRANCH/COMMITS: exact refs
DEPLOYMENT: not deployed | URL + Worker version
FILES: relevant changed files
PROOF: focused tests, full tests, typecheck, builds, browser/runtime
DATA: schema/migration/backfill/retention effects
SECURITY: auth/tenant/input/secrets/provider review
RISKS: honest unresolved items
ROLLBACK: exact safe path
NEXT: one smallest useful task
DOCS: files updated
```
