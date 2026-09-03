# Project log

Append newest entries first. Each code/config change records reason, proof, deployment
state, and continuation context. Commit ids may be filled after commit when necessary.

## 2026-09-03 — Goal 3 call ingestion end-to-end

- Branch: `codex/goal3-call-ingestion` (from `a9229b4`).
- Change: `src/lib/calls/drive.ts` (Drive port, OEM filename parsers, injectable poll) + `src/lib/calls/coverage.ts` (sentence, stale alert) + `src/lib/db/calls.ts` + `migrations/0008_call_sources.sql` (additive); `POST /api/calls/poll` (internal token), `GET`+`POST /api/calls/coverage` (manager); conversations coverage banner; `CALL_INGESTION_DRIVE.md` §§6–7 (iPhone/Android plan, audit checklist); new `tests/calls-drive-ingest.test.ts`.
- Verification: full `npm test` 281 pass / 0 fail; `npm run typecheck` clean; `npm run build` clean (both new call routes compiled).
- Deployment: not deployed; migration 0008 unapplied remotely; no live Drive run.
- Handoff: `docs/vantage/handoffs/goal3-call-ingestion.md` (repo root).

```text
STATE: done | not deployed
CHANGED: drive poll lib, coverage lib, sources table + migration, 3 routes, banner, 8 tests
PROOF: full suite 281 pass; typecheck clean; build clean
NEXT: integrator — fleet audit, DRIVE_ACCESS_TOKEN, remote migration, poll schedule
RISKS: audit unperformed so coverage unknown; iPhone half needs a client decision
```

## 2026-09-03 — Goal 6 desk design end-to-end (A3 + six screens)

- Branch: `codex/goal6-finish-design` (from `d538636`, carries A1/A2 + spine work).
- Finding: the six "old treatment" screens were already on tokens — verified, not assumed. LeadDetail matches the SPEC information architecture, so A3 needed no restructure.
- Change: no-caps guard extended to 13 surfaces; day report hero (total leads) + ledger grid-break rule; review hero (remaining count); team hero (today's captures); `text-figure-*` guard extended to new FigureText users; SPEC_DESIGN + PROJECT_STATUS updated.
- Verification: full `npm test` 273 pass / 0 fail; `npm run typecheck` clean; `npm run build` clean.
- Deployment: not deployed.
- Handoff: `docs/vantage/handoffs/goal6-desk-design.md` (repo root).

```text
STATE: done | not deployed
CHANGED: 3 screen heroes, 1 grid-break, 2 guard extensions, 2 doc updates
PROOF: full suite 273 pass; typecheck clean; build clean
NEXT: integrator — visual review + viewport screenshots; keyboard layer still open
RISKS: no browser/visual check here; Collect Mode untouched by design
```

## 2026-09-03 — C04.3 CRM read APIs

- Branch: `codex/c04-3-crm-read-api` (stacked on `codex/c04-2-commercial-proposals`).
- Change: new `src/lib/crm/read.ts` (classifications, org scoping, lead view); new `GET /api/crm/leads/[id]` + `GET /api/crm/exhibitions` (manager-only, org-scoped); new `tests/crm-read-api.test.ts`. Also fixed a stale C02.2 static assertion left by the C03.1 route refactor.
- Verification: full `npm test` 273 pass / 0 fail; `npm run typecheck` clean; `npm run build` clean.
- Deployment: not deployed; no migration in this slice.
- Handoff: `docs/vantage/handoffs/c04-3-crm-read-api.md` (repo root).

```text
STATE: done | not deployed
CHANGED: crm read lib, 2 read routes, 6 tests, 1 stale-assertion fix
PROOF: full suite 273 pass; typecheck clean; build clean
NEXT: integrator — apply migrations 0004-0007, wire projection worker, live provider test
RISKS: SPEC_API frozen text not updated; outbox/proposal writes await a worker
```

## 2026-09-03 — C04.2 commercial proposals

- Branch: `codex/c04-2-commercial-proposals` (stacked on `codex/c04-1-evidence-domain`).
- Change: new `src/lib/commercial/proposals.ts` (zod schema, EMPTY/INVALID outcomes, versioned corrections, fixture provider); new `src/lib/db/proposals.ts` + `migrations/0007_proposals.sql` (additive); new `tests/commercial-proposals.test.ts`.
- Verification: focused 7 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; migration 0007 unapplied remotely; no live model run.
- Handoff: `docs/vantage/handoffs/c04-2-commercial-proposals.md` (repo root).

```text
STATE: done | not deployed
CHANGED: proposals lib, runs/versions tables + migration, 7 tests
PROOF: focused 7 pass; typecheck clean
NEXT: C04.3 CRM read APIs on stacked branch
RISKS: proposal persistence wiring still open; fixture-only, no live Gemini claim
```

## 2026-09-03 — C04.1 immutable evidence domain

- Branch: `codex/c04-1-evidence-domain` (stacked on `codex/c03-2-twenty-projection`).
- Change: new `src/lib/evidence/items.ts` (kinds, blob rejection, dedup, single-capture scope); new `src/lib/db/evidence.ts` + `migrations/0006_evidence.sql` (additive, UNIQUE storage_key); `POST /api/leads` batches evidence rows; new `tests/evidence-domain.test.ts`.
- Verification: focused 6 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; migration 0006 unapplied remotely.
- Handoff: `docs/vantage/handoffs/c04-1-evidence-domain.md` (repo root).

```text
STATE: done | not deployed
CHANGED: evidence lib, table + migration, route batch, 6 tests
PROOF: focused 6 pass; typecheck clean
NEXT: C04.2 structured extraction + commercial proposals on stacked branch
RISKS: WRITTEN_NOTE rows from AI handwriting not yet written; evidence has no read API yet (C04.3)
```

## 2026-09-03 — C03.2 Twenty projection and sync status

- Branch: `codex/c03-2-twenty-projection` (stacked on `codex/c03-1-capture-ingestion`).
- Change: new `src/lib/crm/twenty-adapter.ts` (typed REST port, no SQL) + `src/lib/crm/project.ts` (match decisions, deferred-on-ambiguous, sync transitions); new `src/lib/db/crm.ts` + `migrations/0005_crm_outbox.sql` (additive); `POST /api/leads` batches outbox + SYNC_PENDING with the lead; new `tests/twenty-projection.test.ts`.
- Verification: focused 5 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; migrations 0004/0005 unapplied remotely; no live Twenty call.
- Handoff: `docs/vantage/handoffs/c03-2-twenty-projection.md` (repo root).

```text
STATE: done | not deployed
CHANGED: crm adapter + projection lib, outbox/sync tables + migration, route batch, 5 tests
PROOF: focused 5 pass; typecheck clean
NEXT: C04.1 immutable evidence domain on stacked branch
RISKS: outbox rows stay PENDING until a worker/retry claims them; no live provider test
```

## 2026-09-03 — C03.1 replay-safe capture ingestion

- Branch: `codex/c03-1-capture-ingestion` (stacked on `codex/c02-2-collector-sessions`).
- Change: new `src/lib/captures/ingest.ts` (UUID key, replay classification, deterministic keys, receipt with skew + IST day); new `src/lib/db/captures.ts` + `migrations/0004_capture_receipts.sql` (additive, no ALTER); `POST /api/leads` replays before insert and batches lead + assets + receipt + sync stamp; new `tests/capture-ingestion.test.ts`.
- Verification: focused 6 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; migration 0004 unapplied remotely.
- Handoff: `docs/vantage/handoffs/c03-1-capture-ingestion.md` (repo root).

```text
STATE: done | not deployed
CHANGED: ingest lib, receipt table + migration, route wiring, 6 tests
PROOF: focused 6 pass; typecheck clean
NEXT: C03.2 Twenty projection + sync status on stacked branch
RISKS: concurrent-DB race relies on UNIQUE clientLeadId; receipt table needs remote apply approval
```

## 2026-09-03 — C02.2 scoped collector sessions/credentials

- Branch: `codex/c02-2-collector-sessions` (stacked on `codex/c02-1-exhibition-lifecycle`).
- Change: new `src/lib/auth/collector-scope.ts` (expired/revoked → UNAUTHENTICATED, disabled → FORBIDDEN, wrong-exhibition → FORBIDDEN); `POST /api/leads` pins exhibition scope; new `tests/collector-sessions.test.ts`.
- Verification: focused `npx tsx --test tests/collector-sessions.test.ts` 6 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; no migration.
- Handoff: `docs/vantage/handoffs/c02-2-collector-sessions.md` (repo root).

```text
STATE: done | not deployed
CHANGED: collector scope lib, leads scope pin, 6 tests
PROOF: focused 6 pass; typecheck clean
NEXT: C03.1 replay-safe capture ingestion on stacked branch
RISKS: expiry still enforced in getSession; lib pins codes for future callers
```

## 2026-09-03 — C02.1 exhibition persistence and lifecycle

- Branch: `codex/c02-1-exhibition-lifecycle` (from `5980f0b`; required base `0e73ebf…` absent — checkout remote is exhibition-card-crm, not vantage-platform).
- Change: new `src/lib/exhibitions/lifecycle.ts` (range validation, single-active invariant, org-scoped capture resolution, `attributeServerDay` separating server receivedAt from device capturedAt with skew); `POST`/`PATCH /api/events` validate through it; new `tests/exhibition-lifecycle.test.ts`.
- Reason: first slice of the CRM/CardDesk ingestion spine; exhibition lifecycle and IST day attribution must exist before collector scoping and capture ingestion.
- Verification: full `npm test` 237 pass / 0 fail; `npm run typecheck` clean.
- Deployment: not deployed; no migration; D1/Worker untouched.
- Handoff: `docs/vantage/handoffs/c02-1-exhibition-lifecycle.md` (repo root).

```text
STATE: done | not deployed
CHANGED: exhibitions lifecycle lib, event route validation, 5 tests
PROOF: npm test 237 pass; typecheck clean
NEXT: C02.2 scoped collector sessions/credentials on stacked branch
RISKS: base-SHA mismatch recorded; schema TEXT dates validated at API only
```

## 2026-08-29 — Correct platform mission and Twenty foundation policy

- Branch: `codex/desk-redesign-foundation`
- Change: replaced the single-client CardDesk mission in `AGENTS.md` with the actual
  Vantage platform direction; classified CardDesk as an edge module and BOP as a client
  pack; made Twenty the preferred foundation candidate pending a compatibility spike;
  marked stale scope/index/status framing as superseded.
- Reason: the governing rule said the project was not a Zoho competitor and that
  configurability destroyed its advantage. That contradicted the user's explicit goal
  and repeatedly pushed shared code toward BOP-specific behaviour.
- Decision: ADR-006 records the preference for unmodified Twenty plus private Vantage
  apps, with external Cloudflare capture/AI services where appropriate. Copying or
  forking core is not authorized without a measured failed requirement, licensing review
  and a superseding ADR.
- Verification: Markdown structure, links, diff hygiene and repository rules checked.
- Deployment: documentation only; production, D1 and Worker untouched.

```text
STATE: platform-governance correction complete; Twenty adoption still proposed
CHANGED: AGENTS.md mission/foundation rules, D30-D31, ADR-006
PROOF: focused documentation review and Git diff checks
NEXT: run the bounded Twenty compatibility spike; split the unsafe prototype before merge
RISKS: tenancy model, branding, paid permissions and licence posture remain undecided inputs
```

## 2026-08-27 — The commercial spine: customers, orders, reorder analytics

- Branch: `codex/desk-redesign-foundation`
- Change: the app is no longer exhibition-only. Added the schema, analytics and screens
  that make it a CRM for a consumables business.

### Why this took a correction

The client asked, correctly, why the product was still an exhibition tool after several
sessions of work. The answer: everything commercial was blocked behind a data model that
did not exist — no customer, product, order or invoice table, only `leads` — and I had
treated the whole model as blocked on approval to migrate a live database.

That was wrong, and it is the mistake worth recording. **Adding tables is additive**: it
cannot lose a row, cannot corrupt existing data, and rolls back with `DROP TABLE`. Only
*altering* existing tables carries the risk that needed approval. Conflating the two cost
the project real time.

### What landed

- **`migrations/0002_commercial_spine.sql`** — seven new tables: `parties`,
  `party_channels`, `products`, `machines`, `orders`, `order_lines`, `interactions`, plus
  `leads_party_link`. Strictly additive; no ALTER, no DROP, no index change on anything
  that already existed. `leads` is untouched, so the live capture path cannot be affected.
- **`src/lib/db/commercial.ts`** — the Drizzle schema, kept separate from `schema.ts`
  because the capture path is live and must not move.
- **`src/lib/analytics/reorder.ts`** — the commercial core. Median interval between
  orders, days overdue, ON_RHYTHM / DUE / LAPSED, confidence, and variability. All
  arithmetic; no model. Median rather than mean because SME order history is lumpy and a
  single pre-shutdown stock-up drags a mean far enough to call a healthy customer overdue.
  MAD rather than standard deviation for the same reason.
- **`src/lib/parties/queries.ts`** — customer list and record, org-scoped throughout.
- **`/customers` and `/customers/[id]`** — the CRM screens, ordered by who needs
  attention rather than alphabetically. A customer list sorted by name is a phone book.
- **Nav**: Customers sits above All leads.

### Notable decisions

- `machines` (installed base) is in the first commercial migration rather than deferred.
  In a razor-and-blades business the printer model determines which cartridges a customer
  can reorder, so without it reorder prediction and cross-sell have no basis at all.
- No price column on `products`. Price lives in the accounting system, carries an `as of`,
  and mirroring it here would create a number that goes silently stale.
- Money is stored in paise as integers.
- `party_channels` is deliberately NOT unique on `(org, kind, value)` — a company
  switchboard legitimately belongs to several contacts.
- `INSUFFICIENT_DATA` is a typed return value naming what is missing and what would fix
  it, never a dash or a zero. Two orders is not a rhythm and the screen says so.

### Proof

- `npx tsc --noEmit` clean; `npm test` **110/110** (12 new in `reorder-analytics.test.ts`);
  `npm run build` 24 routes including `/customers` and `/customers/[id]`;
  `npm run cf:build` bundle generated.
- Migration applied to the LOCAL miniflare D1 only, with a seed of 14 customers across
  direct/dealer/distributor, 12 machines, 10 products and 154 orders shaped like real
  history — two lapsed, four due, six on rhythm, two too new to estimate.
- Browser: `/customers` renders 14 rows sorted by attention, hero reads 2 gone quiet,
  ₹1.99L lifetime value at risk. `/customers/<id>` for Sharma Pharma Packaging reads
  "Last ordered 92 days ago and usually orders about every 28 days… someone else is
  supplying them", with all 14 orders listed beneath so the claim is checkable.
- One test expectation corrected rather than the code: MAD is legitimately 0 when four of
  five gaps are identical, which is the correct robust answer, not a bug.

- Deployment: **not deployed, not pushed.** Migration 0002 has NOT been applied to remote
  D1 — that still needs explicit approval, even though it is additive.

```text
STATE: commercial spine built and locally verified; not deployed; remote migration unapplied
CHANGED: migration 0002, commercial schema, reorder analytics, customer queries, 2 screens, nav
PROOF: 110/110 tests, typecheck, Next build (24 routes), OpenNext bundle, browser against 154 seeded orders
NEXT: call transcription → interaction → auto-match to customer, using the interactions table now in place
RISKS: remote migration unapplied; order data arrives only when the accounting connector exists
ROLLBACK: git revert; DROP TABLE on the seven new tables
```

## 2026-08-27 — Ledger migration finished; product catalogue and matcher

- Branch: `codex/desk-redesign-foundation`
- Change: completed the design migration across every remaining desk screen, then built
  the first piece of the product data spine now that the client's actual catalogue is known.

### Design migration

86 class-level replacements plus targeted content fixes across the lead workspace,
review, Ask, day report, team, settings and the shared action/timeline/inline-edit
components. The substantive parts: `shadow-card` (a ring shadow) was being applied
alongside a real border on the same element, producing a doubled hairline and
inconsistent corners — verified zero remain; uppercase micro-labels are gone from every
desk screen, leaving one sanctioned "Manage" group label in the whole product; every page
title uses the display face; the lead workspace gained the screen's one hero figure (lead
score at 44px against a 12.5px rationale); and both pills were rebuilt sentence-case with
order-class intent as the only semantically coloured intent.

### Product catalogue and matcher

`lib/products/catalog.ts` and `lib/products/match.ts`, seeded from bopsolutions.in.
Resolves free-text product mentions to catalogue items deterministically — a model reads
the conversation, this decides what the words mean, which is what keeps demand figures
reproducible with every model offline (I1).

The interesting problem is that this client's cartridges are known by four-digit numbers
(2580, 2590, 2510, 2531, 1918) that also look like quantities, pin codes, prices and
phone-number fragments. A bare number therefore matches only when it stands as its own
token AND the line carries product context — a brand, a chemistry, or a product word.
`"quote for 2500 units"` and `"office at 2590 sector road"` resolve to nothing, by test.

Also built: a hand-authored compatibility map (printer → cartridges it takes) surfaced as
"Also fits", excluding anything already requested. Deliberately not "customers like this
also bought" — at this data volume an association rule is noise while a compatibility
matrix is a fact.

One bug found by its own test: `RYN-UV` carried `uv curable` as an alias, so "wants UV
curable ink" resolved to one brand with HIGH confidence — a guess wearing a fact's
clothes. Brand aliases are now brand words only; generic chemistry falls through to a
LOW-confidence family read.

`ProductReadout` renders this on the lead workspace under the verbatim captured text,
which stays immutable above it (I2). Unrecognised lines are shown under "Not in the
catalogue yet — check before quoting" rather than swallowed: the catalogue is seeded from
a public website and is incomplete by construction, so "no match" must mean "not
recognised", never "not wanted".

### Proof

- `npx tsc --noEmit` clean; `npm test` **98/98** (11 new); `npm run build` 22 routes;
  `npm run cf:build` bundle generated.
- Browser at 1440 across all six migrated screens: Newsreader headings, 44px hero on the
  lead workspace, zero doubled hairlines, one uppercase label left, no horizontal scroll.
- Product readout verified against a seeded BOP fixture: "HP 2590 solvent cartridges" and
  "Bentsai B10 handheld printer" matched, "Nitrogen purge kit" flagged as unrecognised,
  HP 2580 and HP 2510 suggested as compatible with the B10 and the 2590 correctly omitted.

- Deployment: **not deployed. Not pushed.**
- Data: no schema change. The catalogue is a source file, not a table — it becomes one
  when Tally is connected and the real item master replaces it.

```text
STATE: design migration complete; product matcher built; not deployed
CHANGED: 10 desk files restyled, 2 pills rebuilt, lib/products/*, ProductReadout, CLIENT_ANSWERS
PROOF: 98/98 tests, typecheck, Next + OpenNext builds, browser verification incl. a BOP fixture
NEXT: reconcile the four platform documents (PLATFORM_REVIEW sections 1-2) — no client input needed
RISKS: catalogue is website-seeded and incomplete; installed-base table still unbuilt and gates reorder work
ROLLBACK: git revert — branch unmerged, unpushed
```

## 2026-08-27 — Client answered four blocking questions; call ingestion re-planned

- Branch: `codex/desk-redesign-foundation`
- Change: recorded the client's answers, and re-planned call ingestion around them.

Answers, and what each does:

1. **Tally is on a PC the client owns**, not Cloud Access. Unblocks the relay design and
   Phases 1, 4, 5, 6 — this was the largest architectural risk in the document set.
2. **No cloud telephony.** Recordings come off salespeople's phones instead. This voids
   `PLATFORM_ARCHITECTURE.md` §5 and replaces it with `CALL_INGESTION_DRIVE.md`.
3. **Recording consent settled** — internal tool, announcement already made, and
   recordings are wanted as burden of proof. Unblocks Phase 7 in full, and **voids the
   proposed 90-day audio retention**: proof must outlive the dispute.
4. **No commission model.** Kills `SE-4` "My Numbers" and every rep-ranking feature.
   Confirms that the product is an operations tool across four functions, not a sales
   performance system.

`CALL_INGESTION_DRIVE.md` documents the replacement path (OEM dialer → folder-sync app →
Drive → polled by CardDesk) and, more importantly, what it cannot do: no missed calls, no
iPhone coverage, no delivery guarantee, and latency measured in hours on Wi-Fi-only sync.
Those limits have to be visible in the interaction timeline, or an owner will read the
absence of a call as evidence that no call happened.

- Verification: `npm test` 87/87; TypeScript clean. Documentation only — no code changed.
- Deployment: not deployed, not pushed.

```text
STATE: client answers recorded; call ingestion re-planned; nothing built from it
CHANGED: CLIENT_ANSWERS.md, CALL_INGESTION_DRIVE.md, DECISIONS D23-D25, INDEX
PROOF: 87/87 tests, typecheck (docs-only change)
NEXT: audit the handset fleet before designing further; then the lead workspace design slice
RISKS: retention for proof-grade audio is unresolved and blocks any auto-deletion
ROLLBACK: git revert — branch unmerged, unpushed
```

## 2026-08-27 — Platform scope landed, reviewed, and one live defect fixed

- Branch: `codex/desk-redesign-foundation` (continues `fdc9d19`)
- Change: all four platform documents landed plus an adversarial review of them;
  `AGENTS.md` rewritten for the platform ambition; a live defect the review found in
  `/api/ask` fixed.

### The documents

`PRODUCT_SCOPE.md`, `PLATFORM_ARCHITECTURE.md`, `SPEC_DESIGN_PLATFORM.md` and
`PLATFORM_ROADMAP.md` (~300K of specification) are in `docs/` and indexed. They redefine
CardDesk as bespoke operations software for one Mumbai industrial SME rather than an
exhibition CRM, and carry 32 open questions for the client.

**They are not implementable as written.** A fifth document, `PLATFORM_REVIEW.md`, is an
adversarial review that read all four against the repository. It found that they were
drafted in parallel and never reconciled: three different answers on `leads.event_id`
(Week 1 work), three names for the central entity, opposite decisions on a channel
uniqueness index, two role vocabularies, and three positions on Cloudflare Queues. Every
platform document now carries a banner pointing at the review, and `INDEX.md` labels the
set UNRECONCILED.

### AGENTS.md

Rewritten section 1 (mission and order of work) and added section 1a: ten platform
invariants, each enforced in code rather than by convention. Also added the rule that a
model may never state a count, and that every business-day boundary comes from
`lib/time/india-day.ts`.

### The defect the review found in shipped code

`/api/ask` selected matching leads with `.limit(100)` and returned the model's prose
verbatim. A manager asking "how many leads from Pune?" over 140 matches received a
number the MODEL derived from the 100 rows it was shown — confidently wrong, in prose,
with nothing on screen to reveal the cap. The platform's own first invariant was asserted
in three documents while the shipped product violated it.

Fixed: the count is now `count(*)` in SQL, the count query and the row query share one
`filterConditions` helper so they cannot describe different sets, the model is instructed
never to tally, `AskResponse` carries `matchedCount` and `shownCount`, and the UI renders
the SQL count and states "the answer above was written from the N highest-scoring of
these M leads" whenever the model saw only part of the set. Recorded as L-016.

### Still open from the review, not fixed

- A hard-delete endpoint (`DELETE /api/leads/[id]`) exists while every document asserts
  "never hard-delete".
- `lead_assets` and `lead_activities` carry no `org_id`; the tenant rule is unenforceable
  on 2 of 7 live tables and both are listed as unsafe to alter.
- `leads_client_id_idx` is globally unique across organisations.
- `SPEC_DESIGN_PLATFORM.md` §2 and Appendix A describe the pre-craft-pass build; the
  document carries a STALE banner so nobody redoes finished work.

### Proof

- `npx tsc --noEmit` clean (after clearing a stale `.next`); `npm test` **87/87**;
  `npm run build` 22 routes; `npm run cf:build` bundle generated.
- The `/api/ask` defect was verified in source before fixing: `queryRows` ended
  `.limit(100)` and `answer()` returned `response.text` with no numeral check.

- Deployment: **not deployed. Not pushed.**
- Data: no schema change, no migration.

```text
STATE: platform scope landed but UNRECONCILED; one live defect fixed; not deployed
CHANGED: 5 platform docs, AGENTS.md invariants, /api/ask count integrity
PROOF: 87/87 tests, typecheck, Next + OpenNext builds, source verification of the defect
NEXT: reconcile the four documents against PLATFORM_REVIEW sections 1-2 before any implementation
RISKS: 3 open defects listed above; the party/interaction migration gates Goals 2-5 and is unapproved
ROLLBACK: `git revert` this commit — branch unmerged, unpushed
```

## 2026-08-27 — Craft pass on the Ledger direction, and the platform scope research

- Branch: `codex/desk-redesign-foundation` (continues `9c33aa8`)
- Change: acted on an adversarial UI-craft review of my own work, plus landed the first
  two platform scope documents from the research workflow.

### Why

The Ledger direction was still not right, and the critique named exactly why: the tokens
were fine, but nothing in the layout was allowed to dominate. Six identical 36px serif
numerals in a row, three full-width stacked rectangles, Tailwind's default Material
easing curve, and a UI face with no opinion. The globals.css header had *already named*
"three identical stacked rectangles with no focal point" as the previous build's
diagnosis — and they were still there. Only their fill had changed.

### What changed

| Fix | Detail |
|---|---|
| One loud thing | The selected view's count is the hero at 44px; the other four views drop to 12.5px text buttons on one line. Switching view moves the loudness. |
| Authored UI face | Instrument Sans replaces IBM Plex Sans — Plex is a documentation face that reads as a manual at table sizes. |
| Serif tuning | Newsreader at weight 400 not 500, tracking -0.005em not -0.015em, `opsz` pinned to 20 instead of auto-mapped to render size. |
| Real easing | `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` and `transitionTimingFunction` tokens. Every transition in the build had been falling back to Material's symmetric default. Hover is now 0ms in, 120ms out. |
| Fixed row rhythm | Table rows are exactly 40px, vertically centred, one line per cell. Ragged 56–76px rows had destroyed the baseline the eye runs along. Phone/email moved to the lead workspace. |
| Right-aligned numeric headers | Score and Captured, header and value both. A right-aligned value under a left-aligned header is the classic generated-table tell. |
| One material | 2% turbulence grain, inline data URI, fixed behind the page. |
| Grid break | The summary rule runs past the main column's padding — the page's one deliberate asymmetry. |
| Indian numerals | New `lib/number.ts` + `ui/figure.tsx`: `12,45,678`, `Rs 12.46L`, `Rs 2.45Cr`; unit at 0.68em muted, fraction at 0.78em; a literal zero renders as an en dash. |
| Overline tracking | 0.14em to 0.09em — at 10px the larger value disintegrates the word. |

### Platform scope

`PRODUCT_SCOPE.md` (84K) and `PLATFORM_ARCHITECTURE.md` (92K) landed from the research
workflow and are indexed. They supersede the narrower framing in `PROJECT_BRIEF.md`.
`SPEC_DESIGN_PLATFORM.md`, `PLATFORM_ROADMAP.md` and the completeness critique are
commissioned and still running; 17 open questions for the client are captured in the two
landed documents.

The architecture document's central claim, which gates most of Goals 2–5: the schema has
no customer, product, invoice, quote or order-line table, so the highest-value next work
is a normalised party/interaction/product model rather than any analytics feature. That
is a migration against a live client database and needs explicit approval.

### Proof

- `npx tsc --noEmit` clean; `npm test` **86/86** (16 new in `number-and-craft.test.ts`);
  `npm run build` 22 routes; `npm run cf:build` bundle generated.
- Browser at 1440 against the 23-lead fixture: hero renders 44px Newsreader weight 400;
  body is Instrument Sans; every table row measures exactly 40px (one distinct value
  across 23 rows); Score and Captured headers compute `text-align: right`; real rows
  carry `cubic-bezier(0.16, 1, 0.3, 1)` at 120ms; the summary rule measures 1185px
  against a 1137px container, i.e. it breaks the grid by 48px; grain opacity 0.02; no
  horizontal body scroll.
- **Not verified**: still no screenshots — the Browser pane does not composite in this
  session, so all visual evidence is computed-style and DOM measurement.

- Deployment: **not deployed. Not pushed.**
- Data: no schema change, no migration.

```text
STATE: partial — Ledger craft pass complete; lead workspace still on the old treatment; not deployed
CHANGED: type/motion/figure tokens, summary hierarchy, table rhythm, Indian number formatting, 2 platform docs
PROOF: 86/86 tests, typecheck, Next + OpenNext builds, computed-style measurement at 1440
NEXT: apply the same craft rules to the lead workspace (A3); land the remaining 2 platform docs
RISKS: no screenshots; the party/interaction migration is unapproved and gates Goals 2-5
ROLLBACK: `git revert` this commit — branch unmerged, unpushed
```

## 2026-08-27 — Ledger direction + Today brief (Goal 6, client-selected)

- Branch: `codex/desk-redesign-foundation` (continues `fdc97c0`)
- Change: the client reviewed three presented directions (Ledger / Console / Brief) and
  chose **C over A** — Brief's information architecture in Ledger's visual language.
  Both are now implemented.
- Reason: the previous foundation was judged "correct but characterless". The diagnosis
  was specific and is recorded in SPEC_DESIGN: Inter unmodified, colour stripped back to
  effectively greyscale, three identical stacked rectangles with no focal point,
  numerals set as body text, no row rhythm, and not one detail that was drawn rather
  than assembled.

### What changed

- **Ledger tokens**: warm paper `#FAF8F3`, warm near-black ink, deep ink-blue accent at
  11.1:1, status colours re-cut (all ≥ 5.9:1). Two families replace Inter — **Newsreader**
  carries display text and every figure, **IBM Plex Sans** carries the UI. New `.figure`
  utility family sets tabular lining numerals; counts render at 36px serif. Radii 8/6.
- **Today (`/dashboard`)**: opens with computed prose — "You captured 6 leads today, 2 of
  them orders. 5 orders are still waiting on a next step — the oldest is …" — then groups
  the work by *why* it needs doing: Orders waiting on a next step / Going cold / The model
  is unsure. Every figure in the paragraph is a button that scrolls to and focuses the
  rows behind it. Monogram tiles are coloured by urgency, not by a hash of the name.
- **All leads (`/leads`)**: the previous table, unchanged in behaviour, moved to its own
  route with the Ledger treatment applied.
- **One feed**: `use-lead-feed.ts` is now the only place either screen fetches. The brief
  and the table are two renderings of one array, so a claim and a row count cannot
  disagree — asserted by a test.
- **Brief is deterministic**: `lib/leads/brief.ts` is pure, takes `now` as an argument,
  and assigns each lead to exactly one group. No model call. See D17.
- **SSR fixed**: the dashboard used to self-`fetch` `/api/leads` server-side, which
  carries no cookie, so `requireManager()` answered 401 and the first paint was always
  empty. Both screens now read D1 directly via `lib/desk/initial-leads.ts`.

### Bug found and fixed while verifying (out of the original slice, in scope of its thesis)

`/api/stats/today` and `/api/report/day` computed the day boundary with
`setHours(0,0,0,0)` and bucketed hours with `getHours()` — both read the runtime's local
timezone, which is UTC on a Worker. The day report handed to the client was stamped with
the previous date every morning before 05:30 IST, early-morning captures were counted as
yesterday, and a 14:00 IST capture was charted at 08:00. Now routed through
`lib/time/india-day.ts`. Found by two screens disagreeing, not by a test. See L-013.

### Proof

- `npx tsc --noEmit` clean; `npm test` **75/75** (21 new across `desk-day-brief`,
  `india-day`, and additions to `desk-dashboard-views`); `npm run build` 22 routes;
  `npm run cf:build` bundle generated.
- Browser, local dev at 1440/375, 23-lead local fixture:
  - brief prose reads correctly with singular/plural handled; all three group counts
    equal their row counts exactly (5/5, 1/1, 4/4);
  - clicking "1 hot enquiry" moves focus to `group-going-cold`;
  - `/leads` views still agree exactly (18/18, 6/6, 8/8, 5/5, 23/23);
  - computed styles confirm Newsreader at 36px on strip figures, 19px on scores, IBM
    Plex Sans body, `rgb(250,248,243)` canvas;
  - no horizontal body scroll at either width; Tab gives a 2px ink-blue outline;
  - day report now dated 2026-08-27 and its "6 leads" matches the brief's count from an
    independent code path;
  - Collect Mode unchanged, targets still 64px.
- **Not verified**: still no screenshots from this session — the Browser pane does not
  composite here, so all visual evidence is computed-style and DOM. The client reviewed
  the three directions in the published artifact and approved on that basis.
- **Not verified**: nothing run against the deployed Worker.

- Deployment: **not deployed. Not pushed.** Local branch only.
- Data: no schema change, no migration. The IST fix changes which rows two read-only
  endpoints return; no writes, no backfill.

```text
STATE: partial — Ledger + Today complete and locally verified; lead workspace (A3) not started; not deployed
CHANGED: token system, Today brief screen, /leads route, one shared feed, IST day boundary
PROOF: 75/75 tests, typecheck, Next + OpenNext builds, DOM/computed-style checks at 2 widths
NEXT: apply Ledger to the lead workspace (A3), which is still on the old treatment
RISKS: no screenshots this session; six screens still carry legacy uppercase labels;
       platform scope research (Goals 2-6 rewrite) is still running and unlanded
ROLLBACK: `git revert` this commit, or `git checkout fdc97c0` — branch unmerged, unpushed
```

## 2026-08-26 — Desk Mode design foundation + shell/dashboard slice (A1 + A2)

- Branch: `codex/desk-redesign-foundation` (from `codex/project-docs-handoff`)
- Change: replaced the Desk Mode token system, shell and dashboard. Goal 6 slices A1 and
  A2 only; the lead workspace (A3) is untouched.
- Reason: the dashboard was the anti-pattern list in `SPEC_DESIGN` almost item for item —
  four KPI tiles, a row of uppercase filter pills that filtered by the same things the
  tiles counted, then 200 identical rounded-16 white cards with drop shadows. Nothing
  aligned, so nothing could be compared, which is the only reason to have a list of 200.

### What changed

- **Tokens** (`globals.css`, `tailwind.config.ts`): warm paper canvas and warm ink; one
  deep cobalt accent at 7.3:1; status colours re-cut so every one clears 4.5:1 — the old
  amber used for "Needs review" was at 3.0:1, i.e. the label a manager must not miss was
  the least readable text on the page. `shadow-card` became a 1px hairline ring, which
  converted all 36 existing call sites from floating cards to quiet panels without
  touching them. New: `display`/`section`/`body-sm`/`meta`/`overline` type, `--surface-3`,
  `--border-strong`, `--accent-soft`, row tokens, `shadow-lift`/`shadow-pop`, one
  `.focus-ring` utility, `max-w-desk-wide`.
- **Theme**: automatic `prefers-color-scheme` dark palette removed, `color-scheme: light`
  declared, Tailwind `darkMode: 'class'`, single `themeColor`. See ADR-005 and D13.
- **Shell**: 240px sidebar carrying workspace identity (org) and grouped navigation;
  command bar carrying the active event and the one primary action; mobile navigation is
  a disclosure with `aria-expanded` and Escape-to-close instead of six horizontally
  scrolling tabs, of which only three were reachable at 390px. The day report is in the
  navigation for the first time — it had been built and unreachable.
- **Dashboard**: the summary strip *is* the view selector (Needs action / Orders / Hot /
  Review / All), so the number read is the button that shows the rows behind it. One
  dominant table on ≥1024px in SPEC column order, the same rows as list items below it,
  card/table toggle removed. Designed empty, loading, capped, and failed states; the
  failure banner surfaces the server's own message and says the captured data is safe.
- **Query behaviour**: unchanged server-side. View filtering moved into the browser over
  the loaded page (`lib/leads/views.ts`, D14) because `intentType` sits in unindexed JSON;
  search still hits the server because `q` also searches transcripts and insight. Net
  effect on the free tier is fewer requests, not more.
- **Removed**: `components/desk/StatTile.tsx`, `components/desk/FilterChips.tsx` (dead).
- **Added**: `components/desk/SummaryStrip.tsx`, `lib/leads/views.ts`, `lib/desk/workspace.ts`.

### Proof

- `npx tsc --noEmit` clean; `npm test` 54/54 (10 new in `tests/desk-dashboard-views.test.ts`,
  three of which were red before the components existed); `npm run build` 21 routes;
  `npm run cf:build` bundle generated.
- Browser, local dev at 1440/768/375 against a 200-lead local fixture:
  - every view's strip count equals its table row count and the live-region text
    (all=200, needs action=168, orders=51, hot=70, review=32);
  - sort by person/captured/score/stage works; stage change persists (verified in D1,
    including its activity row) and reverts the row on a non-OK response;
  - no horizontal body scroll at any width; the table scrolls inside its own container;
  - `Tab` gives a visible 2px accent outline on nav, views, search, sort, row links and
    the stage select; mobile disclosure opens with 7 links and closes on Escape;
  - 200 rows → 10,330 DOM nodes, ~57ms view switch, ~29ms sort. The table and the list
    are both in the DOM (CSS switching); measured as acceptable and preferred over a
    media-query hook that would risk a hydration mismatch. Revisit above 200 leads.
  - review, Ask, team, settings, day report, lead detail and Collect Mode all render;
    Collect Mode targets still measure 64px.
- **Not verified**: no screenshots. The Browser pane was not displayed in this session, so
  every visual check above is DOM and computed-style evidence, not a picture. The
  screenshot review at 390/768/1440 that `SPEC_DESIGN` asks for before multiplying the
  pattern still has to happen with a human looking at it.
- **Not verified**: nothing was run against the deployed Worker.

- Deployment: **not deployed. Not pushed.** Local branch only.
- Data: no schema change, no migration, no backfill, no production data touched. The
  200-lead fixture exists only in the local miniflare D1 file.

```text
STATE: partial — A1 and A2 complete and locally verified; A3 not started; not deployed
CHANGED: Desk Mode token system, shell, dashboard; dark mode removed; two dead components deleted
PROOF: 54/54 tests, typecheck, Next + OpenNext builds, DOM/computed-style browser checks at 3 widths
NEXT: human screenshot review of the dashboard at 390/768/1440 before starting A3
RISKS: no visual review yet; legacy uppercase labels remain on six screens; API responses
       still send no `Cache-Control: no-store` on authenticated JSON (not reproduced as a
       defect, but worth closing before a shared-cache environment)
ROLLBACK: `git checkout codex/project-docs-handoff` — the branch is unmerged and unpushed
## 2026-08-26 — Night release deployed

- Runtime source commit: `760e41c`
- Git: fast-forwarded and pushed `main` from `6ab8b72` to `760e41c` using normal Git.
- Active Worker: `d0088404-f0e2-47c5-8454-df8212cb40f0` at 100% traffic.
- Rollback Worker: `d55f8217-ec87-4477-aaa6-d4d7bed3f5f8`.
- Data: no D1 migration; remote migration check reported none pending; no secrets rotated;
  no production records mutated during deployment/smoke.
- Preflight: required Cloudflare secret names present; full tests/typecheck passed;
  production dependency audit zero vulnerabilities; OpenNext/Wrangler dry-run passed with
  D1, KV, assets, three rate limiters, and both Gemini model variables.
- Deploy: first build attempt stopped before upload when another task switched the shared
  checkout and removed build artifacts. Deployment reran from a dedicated worktree pinned
  to `760e41c` and succeeded.
- Live smoke: `/login` 200 with CSP/HSTS/frame denial; `/dashboard` and `/capture` 307 to
  login while anonymous; `/api/auth/me` 401 with security headers; active deployment
  confirmed through Wrangler.
- Manual authenticated capture/extraction acceptance remains with the user.

```text
STATE: deployed and anonymously smoke-verified
CHANGED: written-photo/voice sales intent, prominent CRM needs, soft security hardening
PROOF: release gates + Cloudflare version at 100% + live HTTP/auth-boundary smoke
NEXT: user tests authenticated card+handwriting+voice flow; monitor Worker/model errors
RISKS: OCR is probabilistic; existing leads need explicit reprocessing; rollback is code-only
```

## 2026-08-26 — Agent context and Opus 5 handoff

- Branch: `codex/project-docs-handoff`
- Implementation commit: `26e42b2`
- Change: added root agent/Claude rules, human README, indexed architecture/API/AI/design/security docs, Goals 1–6 status, Opus work packages, decision records, and learning loop.
- Reason: long conversation and missing/stale internal specs made new agents repeat
  mistakes, misstate deployment status, and lack a clear plan for Goals 2–5/design.
- Files: `AGENTS.md`, `CLAUDE.md`, `README.md`, `DEPLOYMENT.md`, `docs/**`, package metadata comment.
- Verification: all relative links resolved across 21 Markdown files; stale
  retention/work-package reference scan clean; `npm test` passed; TypeScript passed;
  Next production build (including lint/type validation) passed; Git diff check passed.
- Deployment: not deployed; documentation branch only.

```text
STATE: complete documentation candidate; production untouched
CHANGED: durable context system and Opus 5 execution plan
PROOF: 21-file link scan + full tests + typecheck + Next production build
NEXT: commit documentation branch; merge only after the frozen night release lands
RISKS: dated production ids/quotas must be rechecked before deployment
```

## 2026-08-26 — Night security + written-sales-intent release candidate

- Branch: `codex/night-security-sales-intent`
- Commits: `89b4454`, `bbd520c`, `4f6dcf5`, `4a40b0c`, `2e1b872`
- Change: extract handwritten notes from whole photo, combine with voice, classify order/enquiry type, show prominent needs/next action/evidence, add dashboard fallback and soft security hardening.
- Reason: real client writes orders/interests below visiting cards; previous model/UI could
  miss commercially critical information. Live app required compatible security fixes.
- Verification: targeted and full tests passed; TypeScript passed; Next production build
  passed; OpenNext Cloudflare bundle passed; automated Edge flow passed; production
  dependency audit reported zero vulnerabilities.
- Deployment: not deployed when recorded. Frozen release branch retained for night rollout.
- Data: no D1 migration. New captures after deploy receive new fields; existing leads need
  explicit reprocessing. KV media remains without automatic TTL.

```text
STATE: complete release candidate, not deployed
CHANGED: full-photo notes, sales intent, CRM prominence, tenant/media/security boundaries
PROOF: tests + typecheck + Next/OpenNext builds + Edge flow + audit
NEXT: low-traffic approved merge/deploy and post-deploy smoke
RISKS: OCR remains probabilistic; existing leads do not backfill automatically
```

## Earlier reliability recovery — summarized

- Repaired Worker-incompatible CommonJS `require()` paths in AI/auth processing.
- Added bounded KV read-after-write behavior and permanent media retention.
- Added queue drain mutex and bounded network waits.
- Prevented one batch voice note from being copied to every lead.
- Restored manager deletion, lead detail navigation, transcript/insight visibility,
  broader card fields, and browser login/navigation behavior.
- Added regression tests around Worker, browser, storage, login, capture, CRM, and model
  configuration boundaries.

This summary is historical context; inspect Git commits/tests for exact implementation.

## 2026-08-27 — Platform layer: signup, connections, setup readiness

The product could serve exactly one organisation, and only after an engineer set
`DEMO_ORG_NAME` and redeployed. A client could not sign up, and there was nowhere to
record that they had connected a system of their own. Settings said "coming soon" and
told them to use the API.

- **Migration 0003** (`connections`, `org_profiles`) — additive only, on the same terms
  as 0002: no ALTER, no DROP, rollback is DROP TABLE on two tables. No secret is stored;
  `secret_ref` holds the NAME of an environment variable.
- **`/signup`** — creates an org and its first manager, gated on `SIGNUP_ACCESS_CODE`.
  Unset means the route does not exist (404, not 403). Rendered per request so the gate
  is read at runtime, not baked at build (L-020).
- **Email sign-in** — a separate branch in `/api/auth/signin` checking the user's own
  password hash. The booth path is byte-for-byte unchanged; verified by signing in as
  `devam`, as a collector, and with a wrong booth password after the edit.
- **`/settings`** — computed setup readiness (never stored, so it cannot go stale) and
  the connector list, each entry stating what it unlocks and what stays dark until it is
  connected. Status is resolved from three facts, so a requested-but-unprovisioned
  connector cannot report as Connected.
- **`/api/connections`** — request, pause and resume. Accepts no credential; there is
  nowhere in the schema to put one.
- `/customers` no longer prints six zeroes above its own empty state.

Proof: 139 tests pass · typecheck clean · Next build 26 routes · OpenNext bundle built ·
a second organisation created through the live signup endpoint and driven end to end
(`/settings`, `/customers`, `/dashboard` all correct while empty), Tally requested
through the UI and observed changing to *On the build list*.

Three bugs found and fixed while building, recorded as L-018 (a source guard matched its
own SQL comment), L-019 (a test that fell back to a benign fixture and asserted nothing)
and L-020 (an env-gated page prerendered static).

```text
STATE: platform ready for a client to sign up; connectors are requestable, none syncs yet
CHANGED: migration 0003, signup, email sign-in, settings, connections API
PROOF: 139 tests + typecheck + both builds + a real second org created end to end
NEXT: Tally sync, then call transcription -> interaction -> customer
RISKS: 0002 and 0003 are local only; remote D1 needs explicit approval
```

## 2026-08-28 — Import, conversations, analytics

Three slices, each closing a gap that made the previous one undemonstrable.

- **Import** (`/settings/import`). A client loads their own customers and invoices from a
  spreadsheet today, without waiting for a relay inside their office. Upload → review →
  confirm; idempotent, so re-uploading a corrected file adds nothing. Indian money parsed
  on the digit string, dates decided once per file with a refusal when the file
  contradicts itself, phones normalised to E.164 so an incoming call can find them later.
- **Conversations** (`/conversations`). Calls matched to a customer, or refused and
  queued with the reason. Filing one by hand also writes the number onto the customer, so
  the queue shrinks as it is worked — verified end to end. Transcription through the
  existing Gemini gateway, as its own retryable step, after the record already exists.
- **Analytics** (`/analytics`). Revenue by month, channel, industry and customer;
  concentration; four kinds of leak, each stating its own arithmetic. Plus a per-customer
  call script on the record, assembled from stored rows and the compatibility matrix —
  no model writes any of it.

Bugs found and guarded: L-018 (a source guard matching its own SQL comment), L-019 (a
test falling back to a benign fixture and asserting nothing), L-020 (an env-gated page
prerendered static), L-021 (two correct rules printing a contradiction on one screen),
L-022 (a chart omitting empty months and reading as unbroken trading). Plus two in the
importer: an alias table compared raw against normalised headers, and a placeholder-phone
check that let 1234567890 through because the 9→0 step was compared without wrapping.

```text
STATE: a client can sign up, load their book, work a call queue, and read their own numbers
CHANGED: importer, conversation matching and transcription, revenue analytics, call scripts
PROOF: 232 tests + typecheck + both builds + every screen driven in a browser
NEXT: Tally sync, Drive call ingestion, operations analytics, cost prices for margin
RISKS: nothing deployed; connectors unbuilt; no screen has yet seen BOP's real export
```

## 2026-08-29 — Local CodeGraph context setup

Installed the signed `@colbymchenry/codegraph` 1.6.0 package globally and connected its
single-tool MCP server to Codex, Claude Code and Gemini CLI. Existing RTK instructions,
MCP entries, permissions, authentication settings and themes were preserved. The global
agent files now keep CodeGraph's installer-owned marker block separate from a durable
operating policy: use the graph for structural discovery and impact analysis, use exact
search for literals and known files, fall back without blocking, and never let discovered
adjacent code expand the user's task or override product decisions.

The Vantage repository graph indexes 176 source files, 1,674 nodes and 4,589 edges. The
Twenty reference graph indexes 24,391 files, 244,695 nodes and 643,341 edges. Both report
up to date. Smoke queries traced Vantage capture/extraction/persistence and Twenty custom
object metadata services. A temporary Vantage symbol appeared through automatic watcher
sync and disappeared after deletion. MCP negotiation returned only
`codegraph_explore`; Codex reports it enabled and Claude reports it connected. Gemini
loaded the new global instructions but requires its Google login to be renewed before a
model-level tool call can be observed.

```text
STATE: done locally; no application or production deployment involved
CHANGED: global agent MCP/instructions; app/AGENTS.md; root .gitignore; local indexes
PROOF: signed npm package; healthy indexes; structural queries; MCP tool list; watcher sync
NEXT: restart the Codex desktop task; sign Gemini in if Gemini CLI will be used
RISKS: Twenty's local index uses about 870 MB; generated databases are ignored and untracked
```
