# PLATFORM_REVIEW.md — adversarial review of the four platform documents

**Status:** binding. Read before implementing anything from `PRODUCT_SCOPE.md`,
`PLATFORM_ARCHITECTURE.md`, `SPEC_DESIGN_PLATFORM.md` or `PLATFORM_ROADMAP.md`.
**Written:** 2026-08-27, by a reviewer that read the four drafts against the repository
rather than against the drafts' own claims about it.

## Why this document exists

The four platform documents were drafted in parallel from one research dossier and were
never reconciled with each other. They contradict each other on Week 1 work — three
different answers on `leads.event_id`, three names for the central entity, opposite
decisions on a uniqueness index, two role vocabularies, and three positions on whether
Cloudflare Queues is required, forbidden, or worked around.

**An implementer cannot start from those four documents alone.** This review is the list
of what must be settled first. Two findings below are live defects in shipped code, not
drafting problems.

## Status of the findings

| Finding | State |
|---|---|
| `/api/ask` returned model-authored counts over a silent 100-row cap | **FIXED** 2026-08-27 — counts now come from SQL, the model is instructed never to tally, and the UI states when it saw only part of the set |
| `SPEC_DESIGN_PLATFORM.md` §2 describes a build that no longer exists | **STALE, DO NOT ACT ON** — see the note at the top of that document |
| A hard-delete endpoint exists while every document asserts "never hard-delete" | **OPEN** — `src/app/api/leads/[id]/route.ts` exports DELETE |
| `lead_assets` / `lead_activities` carry no `org_id` | **OPEN** — tenant rule is unenforceable on 2 of 7 live tables |
| `leads_client_id_idx` is globally unique across orgs | **OPEN** |
| Everything in sections 1, 2, 4, 5 below | **OPEN — must be reconciled before implementation** |

Nothing in the four documents has been implemented. They are a plan under review, not a
specification to build from.

---

I read the four documents against the actual repository rather than against the drafts' own claims about it. Ground truth I verified: `app/src/lib/db/schema.ts` and `migrations/0001_initial.sql` (7 tables, `leads.event_id NOT NULL`, `leads_client_id_idx` globally unique, `lead_assets`/`lead_activities` carry **no** `org_id`), `wrangler.jsonc` (KV only, no R2/Queues/crons), `drizzle.config.ts` (still `postgresql`), `src/app/api/ask/route.ts`, `src/app/api/leads/[id]/route.ts`, `src/app/globals.css`, `tailwind.config.ts`, `src/components/desk/SummaryStrip.tsx`, `src/lib/number.ts`.

---

## 1. Research findings and proposals that were dropped and should not have been

**Rate contracts and tiered price lists — the dossier's "single highest-value screen for the owner", absent from all four docs.** `products` carries only `list_price_paise` / `floor_price_paise`. There is no rate-contract entity with validity dates, no escalation clause tied to an input index, no per-dealer-tier price list, no "prices ruling at the time of despatch" flag. DC-7 covers *last rate paid*, which is a different question from *what did we contract for FY26-27*. Quotation (DC-1) and quote guard both need the contract price and neither can get it. India-sme-ops flagged this as a first-class object; it became a nullable column.

**Dealer/channel commercial mechanics.** `parties.channel_type` exists as an enum and nothing consumes it. Dropped entirely: discount slabs by volume, territory assignment and channel conflict, quarterly rebates paid as credit notes (which CA-3 will misclassify as retrospective discounts and fold into realised price — actively wrong), and cash discount for early payment (2% / 7–10 days), which changes every receivables number in M17.

**Audio *out*.** §3.2 states Sunil "wants audio in and audio out" — 30–90 minutes in the car with hands and eyes busy. Every one of the ~14 features aimed at him (SE-1, SE-2, SE-5, GB-1, C-3) is a visual read. Nothing in any document plays a brief. The persona names the constraint and the feature catalogue ignores it.

**"Do not gate useful information behind logging."** The dossier names this as the most common CRM enforcement pattern and the one that converts the give-back into another reason to avoid the app. Given §9's entire adoption argument rests on lookup-before-logging, its absence from PRODUCT_SCOPE §8 and from Appendix B's 13 standing rules is a real omission — someone will eventually propose "you must debrief before the Gate Card refreshes."

**Contact-field freshness as a computed property.** Data decay at 25–40%/yr was a high-confidence finding, and the answer offered was that CardDesk records are born from dated evidence so freshness is *computable* rather than assumed. No table carries a per-field `last_verified_at`. `contact_channels` has `last_seen_at` (arrival, not verification) and `confirmed_at` (one-time). The design doc's §9 "visibly ageing" row therefore has no data behind it.

**Tiered obsolescence reserves (25% @180d / 50% @270 / 100% @360+).** IA-6's acceptance in the roadmap says the cash-stuck headline is "reconciled against the auditor's provisioning view" — but no reserve ladder is specified anywhere, so there is nothing to reconcile against. Also dropped: the rule-of-three honest answer to "we never stock out" (95% upper bound = 3/n), which is a named refusal mechanic that fits §6.5's gate table and isn't in it.

**FEFO.** `batch_no` and `expiry_on` ship as nullable columns per PR-4, and the policy that uses them — first-expiry-first-out, not FIFO — is never stated. The columns arrive without their reason.

**Multi-company Tally.** Roadmap asks C5 and neither the connector contract (§5.2) nor SP-1 mentions company selection in the XML `<HEADER>`. If two companies are open, the relay silently exports whichever is active.

**Sarvam's `verbatim` / `codemix` / `translit` output modes.** CI-3 says "verbatim preserved" without naming the mode that produces it. Minor, but it is the one API detail that decides whether I2 holds for transcripts.

---

## 2. Contradictions between the four documents

**A. `leads.event_id` — three documents, three answers, and it is Week 1 work.**
- PRODUCT_SCOPE ID-2: "**Remove** `leads.eventId NOT NULL`" (effort S), listed as blocking everything.
- PLATFORM_ARCHITECTURE M6: "`leads.event_id` is `NOT NULL` and **must not be altered**… seed one sentinel event per org."
- PLATFORM_ROADMAP Weeks 1–2, item 1: "Migration 0002: `event_id` **nullable**."

ARCHITECTURE also lists "changing an existing CHECK enum / rebuilding `leads`" under *never safe in any step*. An implementer cannot start.

**B. The central entity has three names.** ARCHITECTURE: `parties`. PRODUCT_SCOPE G2/ID-1: `customers`. ROADMAP: `accounts` + `account_aliases`. Likewise `contact_channels` (ARCH, ROADMAP) vs `phone_numbers` (PRODUCT_SCOPE G2). PRODUCT_SCOPE G2 also promises a `machines` table in the identity spine; ARCHITECTURE has none anywhere (SV-1 says installed base "does not exist in the current schema" and defers it to M20). These were written the same day and never reconciled.

**C. Uniqueness on channel values — opposite decisions, and one is wrong.** ARCHITECTURE §2.3: "There is **deliberately no** unique index on `(org_id, channel, value_norm)`. A shared landline legitimately belongs to several contacts." ROADMAP Phase 0 table: "`contact_channels` … **unique** `(org_id, kind, value_normalized)`." The roadmap version contradicts the dossier's own finding that one customer is 5–8 numbers and a company landline identifies the firm, not the person. Shipping the roadmap's index makes the first shared switchboard number an insert failure.

**D. Roles.** ARCHITECTURE §2.1: "`users.role` keeps `collector|manager` and **gains no new values**. New roles are scopes," with scopes `capture|desk|dispatch|accounts|service|purchase|owner|admin`. ROADMAP Phase 2 / Week 5–7 item 9: "**Expand** `collector | manager` to `collector | field | coordinator | accounts | stores | service | owner | manager`… migration 0004 alters `users.role` CHECK." ARCHITECTURE forbids exactly that operation. PRODUCT_SCOPE M0 sides with ARCHITECTURE. Two different role vocabularies, and the roadmap's migration is one ARCHITECTURE calls unsafe.

**E. Cloudflare Queues — required, forbidden, and worked around.** PRODUCT_SCOPE WA-3: "run in a **Cloudflare Queues consumer** with retries" (critical). ROADMAP Week 8–9 item 13: "R2 bucket + **Queue binding**." ARCHITECTURE §6.3: "The 5-minute drain is **the substitute for Cloudflare Queues, which is a paid product**." Three positions on one binding, on the same webhook path.

**F. The numeric guard ships after the numbers it guards.** PRODUCT_SCOPE Phase 2: "GQ-1 must exist **before** the first narrated number ships, not after." ROADMAP: GB-2 Owner's Morning Line is Week 12 item 20; GQ-1 numeric guard is Week 13 item 22. The owner reads model-narrated figures for a week before the guard exists — and GB-2 is the single most credibility-exposed surface in the product.

**G. Retention lands after the data it retains.** PRODUCT_SCOPE Phase 1 puts E-3 (retention) and E-4 (consent) in the first schema slice, arguing DPDP makes deferral a migration under deadline. ROADMAP puts WhatsApp ingestion (including media, personal data, six months of backfill) at Weeks 8–9 and "Retention v1" at Week 13, item 23. Four weeks of accumulated personal data with no retention clock, eleven weeks before penalties commence.

**H. Sawant gets a login and does not get a login.** PRODUCT_SCOPE §3.6: "he interacts through WhatsApp forward/reply and a three-button screen only." §8: "A logins-for-everyone rule extended to the storekeeper and driver — **they interact through WhatsApp only**." M18 DS-3 then specifies "Three-button warehouse screen." ARCHITECTURE grants a `dispatch` scope. Within one document, plus the roadmap ("the storekeeper does not get a login").

**I. Confidence is a float and an enum.** SPEC_DESIGN §3.2: threshold "default **0.75**", i.e. a number. ARCHITECTURE `extracted_fields.confidence`: `CHECK(confidence IN ('HIGH','MEDIUM','LOW'))`. UI-4's hatch has nothing to threshold.

**J. SPEC_DESIGN_PLATFORM's diagnosis describes a build that no longer exists.** Its §2 table and Appendix A diff are stale against the repo as of today:

| §2 claim | Repo |
|---|---|
| "`SummaryStrip.tsx` renders six segments, each a 36px `.figure-xl`" | Already one 44px hero + text chips; the component's own docstring narrates the fix |
| "The UI face has no opinion. IBM Plex Sans" | `globals.css:97` — `--font-ui: 'Instrument Sans'`; `layout.tsx:51` loads it |
| "`.figure` sets weight 500 … tracking −0.015em … never pins `opsz`" | `globals.css:188–241` — weight 400, tracking corrected, `opsz` pinned, `.figure-hero` at 44px exists |
| "No easing tokens exist" | `globals.css:103` `--ease-out`; `tailwind.config.ts:123` `transitionTimingFunction` |
| "Rows are ragged … `align-top`" | `LeadTableRow.tsx:14` docstring: "FIXED HEIGHT, ONE LINE PER CELL. The previous version used `align-top`…" |
| "There is no material" | `globals.css:141` — tiled turbulence grain at 2% |
| "The layout never breaks its own grid" | `SummaryStrip.tsx` docstring: "The rule beneath is the page's one break from the container grid" |
| `<Figure>` + `formatINR()` as future work (Appendix B step 7) | `src/components/ui/figure.tsx`, `src/lib/number.ts` (`groupIndian`, `rupees`, `count`) already shipped |

What is genuinely still open — no mono family loaded (`tailwind.config.ts:51` has `sans` and `figure` only, so §4's three-family `<link>` is fiction), no `--evidence-*` tokens, no `.is-low-confidence`, no `.rule-bleed` utility, no `users.density` column (and ARCHITECTURE never adds one, so §6.1's "persisted per user" has no storage). The document does not distinguish shipped from pending, so a reader will redo finished work and miss the four things that are actually missing.

---

## 3. Claims that violate the hard constraints

**I1 — the live `/api/ask` narration path is unguarded, and the docs call it a precedent.** ARCHITECTURE §0 lists it as "the grounding precedent this document generalises." Only the *filter* is grounded. `answer()` at `src/app/api/ask/route.ts:107` sends rows to Gemini with `temperature: 0.2` and returns `response.text` verbatim into `AskResponse.answer`, with no numeral check. Worse, `queryRows` ends `.limit(100)` — so any "how many" question over a larger result set yields a confidently wrong count today. No document schedules fencing this; PRODUCT_SCOPE marks M15 "partial" and moves on. The invariant is asserted while the shipped product violates it.

**I1 — membership is not attribution.** GQ-1 / §7.2 verify that every numeral in the prose *appears somewhere* in the bundle. A bundle containing `revenue_12m = 1840000` and `outstanding = 412300` will happily pass "₹18.4L is overdue." The guard catches invention and cannot catch swapping — which is the failure mode that costs the owner money in front of a customer. Neither document acknowledges the limit, and both present the guard as making I1 "a property rather than a promise."

**I1 — the guard as specified will block legitimate output.** "Extract every numeral from model output and assert each appears in the bundle." This client's vocabulary is `316L`, `M8x40`, `PN16`, `IS 2062 E250`, `6204-2RS`, `Rev-2`, `43B(h)`, GSTINs, phone numbers, `GSTR-1`, `30/45/60`. The allowlist is one clause — "ordinals in prose, and dates already present as facts." A narration saying "316L, not 316" fails the guard and falls back to a template. DC-4 explicitly requires the model to surface grade differences. These two features are specified to fight each other.

**I2 — `ON DELETE CASCADE` contradicts insert-only evidence and the tombstone rule.** `interaction_evidence.interaction_id … ON DELETE CASCADE`; every tenant table cascades from `orgs`. §8.3 says "the tombstone survives, so a later query can say 'the audio for this call was deleted on 12 Jan under the 90-day policy'." A cascade deletes the tombstone with the row. And `audit_log`, `erasure_requests`, `consents` all cascade from `orgs` — deleting an org destroys the records that prove deletions and consents happened, which is precisely the artefact DPDP requires you to keep.

**I2 / "never hard-delete" — a hard-delete endpoint is in production and unmentioned.** `src/app/api/leads/[id]/route.ts:53` exports `DELETE`, removes D1 rows and attempts KV media deletion (`:74` logs media that "require cleanup"). `PROJECT_STATUS.md:53`: "Lead deletion removes D1 history and attempts KV media deletion." PRODUCT_SCOPE §8 and Appendix B both state "Never hard-delete" / "Do not hard-delete anything" as standing rules. No document notices the endpoint or schedules its conversion to archive. A rule that the shipped code already breaks, asserted as an invariant.

**I3 — approval binds the body but not the recipient.** `approvals.payload_hash` is "sha256 of exactly what was shown to the approver" and the send path "recomputes `sha256(body_final)` and aborts on mismatch." `body_final` alone. Nothing binds `to_channel_value`, `channel`, or `connector_key`. An approved WhatsApp body can be re-pointed at a different number and still pass. §2.5 states the hash exists so "approve" is not "a rubber stamp on a mutable object" — the mutable object it fails to cover is the recipient. Fix: hash `(channel, to_channel_value, template_key, body_final)`.

**I3 — the approvals unique index blocks legitimate re-approval.** `UNIQUE(org_id, subject_type, subject_id, action) WHERE revoked_at IS NULL`. A message that fails at the provider, gets re-drafted and needs a second approval cannot get one without revoking the first — and revocation is specified as a rejection, not a versioning mechanism. Either version the approval or key it on `payload_hash`.

**Cloudflare free tier — §6.3 contradicts itself arithmetically.** "The free Workers plan allows ~10 ms CPU per invocation" and, three sentences later, "each cron invocation processes a slice (e.g. **200 products**)." At the stated bootstrap cost of 1–3 ms/SKU (IA-1), 200 products is 200–600 ms of CPU — 20–60× the limit the same paragraph names. Then: "chunking keeps the paid-plan upgrade an optimisation rather than a prerequisite." It is a prerequisite. At a compliant slice size (≈3 SKUs), 2,000 SKUs needs ~666 invocations; at the 5-minute cron that is 55 hours per nightly run.

**Cloudflare free tier — the WhatsApp backfill quota arithmetic is never done.** Coexistence syncs up to six months of 1:1 history in a 4–6 hour burst. For a business at this scale that is plausibly 50k–200k messages. Per message the design writes: `connector_events_raw`, `interactions`, `interactions_fts`, often `interaction_evidence`, plus `identity_queue` rows for unknown numbers — call it 3–5 writes. D1 free tier is 100k rows written/day; Workers free is 100k requests/day. The backfill alone can exceed both, in one afternoon, and the design's response to a failed write is a drain retry that writes again. No document computes this, and PRODUCT_SCOPE T8 asserts "The only ceilings are real: D1 rows, R2 bytes, model tokens — managed by retention and model-tier policy" without ever naming a number.

**Tenant isolation — the stated rule is unenforceable on existing tables.** §8.1: "Every tenant-reachable table has `org_id`. A table without it cannot pass review." `lead_assets` and `lead_activities` have none (`migrations/0001_initial.sql`), reachable only by join through `leads`. §4 then lists altering those two tables under *never safe*. So the rule cannot be applied to two of the seven live tables, and the doc does not say what happens instead (a scoped-join helper, presumably — unspecified). Separately, ARCHITECTURE correctly identifies the global `leads_client_id_idx` leak and schedules the fix at M6; ROADMAP schedules it at Week 1–2 item 1 and PRODUCT_SCOPE never mentions it.

---

## 4. Specified so vaguely an implementer must guess

- **The relay's security model.** Webhooks get HMAC-SHA256 over raw body, `timingSafeEqual`, 300s replay window, nonce table. The relay — which carries the client's entire ledger — gets "an org-scoped token" and `/api/relay/results` "idempotent on `(org_id, connector_id, run_id, chunk_seq)`." No token rotation, no revocation, no signing, no replay protection, no payload size cap, no schema for a work item, no behaviour when the same `run_id` arrives with different content. Also ROADMAP says the relay is ".NET or Go single binary — **see risk below**" and the risk is never stated below.
- **Salesperson attribution on a transaction.** SE-4 "My Numbers" computes incentive live "with each line of the formula displayed," and RC-5/CA-* rank by rep. `invoices` has no owner column; `parties.owner_user_id` is the only attribution and is explicitly "the account owner, not a permission." Tally does not carry a salesperson on a sales voucher unless cost centres are configured — which no question in §3 asks about. Where the attribution comes from is unspecified, so the feature is uncomputable as written.
- **How `σ_LT` is actually measured.** G9 and SP-6 both say "from Tally PO→GRN dates." ARCHITECTURE has no `purchase_orders` and no goods-receipt entity; `inventory_movements.doc_type` includes `PURCHASE` and `RECEIPT_NOTE`, but the PO→GRN *matching* rule is never specified, and §3's question set never asks whether the client raises purchase orders in Tally at all. (See §6.)
- **EQ-1's headline number.** "The rupee figure is AI-extracted quantity × **current price-list rate**." EQ-1 is Phase 2, shippable "off the existing `leads` table"; `products` with `list_price_paise` is Phase 3. The feature's only number has no source at the time it ships.
- **`enquiry_lines` before `interactions`.** ARCHITECTURE: `enquiry_lines.interaction_id TEXT NOT NULL`. PRODUCT_SCOPE ships EQ-1 off `leads` in Phase 2 and creates `interactions` in Phase 1 — orderings differ, and the bridging row (one `interactions` row per legacy lead, M4) is described in ARCHITECTURE but not referenced by EQ-1/EQ-2.
- **Pin lifecycle.** "Anything attached to a live order, open complaint or flagged dispute is exempt until the parent closes." Nothing specifies who sets `pinned`, what queries discover the attachment (there is no join table from evidence to order), or what un-pins on parent close. The nightly sweep's correctness depends entirely on a mechanism that does not exist in the schema.
- **`expires_at` computation.** "Computed at write from the org policy" — but `interactions.retention_class` defaults to `TRANSCRIPT` while `interaction_evidence.retention_class` is `NOT NULL` with no default, and the classes are AUDIO/TRANSCRIPT/DERIVED while the artefacts are PHOTO/AUDIO/DOCUMENT/TRANSCRIPT/MESSAGE_MEDIA/SCREENSHOT. The mapping from six kinds to three clocks is never given. What class is a WhatsApp payment screenshot?
- **`INSUFFICIENT_DATA` shape differs between documents.** PRODUCT_SCOPE I7: `{status, failedInput, currentValue, threshold, remedy, etaWhenSatisfied}`. ARCHITECTURE §6.5: `{ok:false, reason, missing, have, need, remedy, etaHint}`. Different field names for the same typed return, both normative.
- **Density modes** persist to `users.density`; no migration adds it.
- **PDF generation** — see §5.
- **"Narrow owner-editable operating parameters" (P-4)** is "named lists, weights and thresholds only" and is also where stage names live. Stage names are a `CHECK` enum in SQLite, which ARCHITECTURE says requires a table rebuild. Editable stage names and hardcoded stage enums cannot both be true.

---

## 5. Whole areas of stated ambition nobody covered

**Document rendering.** G6 is "quotation → OA → PI," DC-3 generates "a Proforma Invoice with bank details, GSTIN, HSN," SE-2 is "printable," CI-9 is "exportable." Nothing anywhere says how a PDF is produced. There is no PDF library, `package.json` carries a frozen dependency list ("Adding one requires a stated reason in the project log"), and PDF generation on a Worker with no filesystem and a CPU cap is a genuine engineering problem, not a detail. The entire document chain — five critical features and Phase 5 of the sequencing — rests on a capability no document specifies or budgets.

**Email as a channel.** `contact_channels.channel` includes `EMAIL`, `outbox_messages.channel` includes `EMAIL`, connectors include an `EMAIL` kind with `threadKey` from `References`/`In-Reply-To`, `SendAdapter` covers it. There is no email module in M0–M22, no goal, no feature ID, no phase, no provider, and no answer to how a quotation reaches a purchase manager who works by email. Industrial B2B quotations are emailed. The connector contract has a socket with nothing plugged into it.

**The purchase side.** There is no supplier module. `suppliers` and `supplier_lead_times` exist as tables; there is no purchase order, no GRN, no purchase requisition, no supplier payment record, no screen. IA-5 recommends orders "grouped by supplier" and then nothing places one. G12's "which supplier payment can slip this week" is speculative and has no data model. The client said "inventory management" — half of inventory is inbound, and inbound is absent.

**Hindi/Marathi UI.** Question E2 asks which staff need Hindi/Marathi on screen. No i18n exists in SPEC_DESIGN_PLATFORM (Devanagari appears once, as a line-height consideration at 32px rows), no locale in the schema beyond `contacts.language_pref` for *customers*, and no feature. The answer to E2 has nowhere to go.

**Client-side operations.** The ops table in ROADMAP §6 assigns "Coordinator" as owner of the unresolved queue, the extraction backlog and the calendar list — three recurring daily obligations — with no training material, no runbook, no escalation, and no account of what happens when she is on leave. Every differentiator depends on her taps.

**What the client is being told is out of scope.** All three "not building" lists are internal engineering rationale. There is no artefact that says to the client, in their words: no WMS, no Tally write-back, no GPS, no e-invoice generation, no mobile app, no configuration screen. §8 and Appendix D are written for an implementer, and the scope conversation with a paying client is the one place this needs to exist.

---

## 6. The three highest-risk assumptions

**1. That the purchase-side lead-time data exists in Tally.** G9's entire argument — its differentiation, its most persuasive screen (IA-4), the "silent 23% understatement" claim that justifies the whole module — rests on `σ_LT` measured per `(product, supplier)` from PO→GRN dates. The dossier's own finding is that ₹25–75 Cr SMEs "never use order processing — they enter the tax invoice directly, because the accountant's job is filing GST." Question C7 asks this about *sales* orders and concludes "almost certainly the latter." Nobody asks the same question about purchase orders and goods receipt notes. If the answer is the same — and it usually is — then `supplier_lead_times.basis` is `ASSERTED` for every row, §6.5's gate ("≥3 receipts, same supplier, same product — never pooled") fails on every SKU, and M13 returns `INSUFFICIENT_DATA` for the whole catalogue on day one. The flagship analyst degrades to a stock-value report. This is a one-line question that nobody in seven research streams or four documents thought to ask, and it is load-bearing for an XL module.

**2. That "Cloudflare free/cheap tier" survives contact with the design.** The constraint is stated as hard. The design requires: Queues (paid) or a polling substitute; `limits.cpu_ms` above 10ms (paid) for any bootstrap; a WhatsApp backfill burst that plausibly exceeds D1's 100k daily writes and Workers' 100k daily requests in one afternoon; FTS5 over a growing transcript corpus with a documented export incompatibility; a 5-minute drain plus three crons; and R2 lifecycle rules. No document contains a single quota calculation. §6.4 says "Verify current numbers against Cloudflare's published limits before relying on them" — which is honest and is also the arithmetic being deferred past the point where the architecture depends on the answer. The likely truth is that Workers Paid ($5/mo) is a prerequisite, not an optimisation; that is a fine answer, but it must be stated, because "free tier" is currently doing structural work in the design (the anti-Queues decision in particular).

**3. That the client will supply the unpaid human labour every differentiator sits on.** Enumerated across the four documents: the 150–200-row affinity map (D8, sales head, "one afternoon"), the tracker term list in four languages (D7, "a client-collaboration exercise"), the 400→25 product family mapping (PR-3, sales head corrects), the alias confirmations (PR-2, per part, forever), the lost-reason tap at every LOST transition (EQ-3, the only mandatory field in the product), the two SOW dropdowns per account per year (CA-6), cycle counts (IA-8), the "why" behind every rate. Each is called cheap in isolation. Together they are a standing obligation on three or four people at a business whose defining characteristic — per the personas — is that nobody there will type anything. No document names an owner, a cadence, a fallback, or what each feature degrades to when the input never arrives. The most likely failure of this plan is not technical: it is that CA-4, CA-6, EQ-4, PR-2 and IA-8 all quietly return `INSUFFICIENT_DATA` forever, and the analysts become a screen of honest refusals.

*Runner-up, worth naming:* the 90-day plan assigns one engineer, in Weeks 3–4, to build a Windows service in a second language on client premises **while** doing identity resolution **and** a design pass, then to ship the coordinator desk, WhatsApp Coexistence, the promise ledger, receivables, the morning line, the recommendation ledger, the numeric guard and retention — 23 numbered items — by Week 13. Phase 1 alone is rated **L** (≤4 weeks) in PRODUCT_SCOPE and is allocated two weeks here.

---

## 7. The single most valuable next feature

**Harvest the GST e-invoice JSON now, and ship one screen on it: last rate paid, per party, per item — with GSTIN-resolved identity.**

Not the identity spine, not the voice debrief, not the Tally relay. The argument:

**It is the only item on the roadmap with an external clock already running.** The IRP's accessibility window is six months from IRN generation, rolling. Every week of delay permanently destroys a week of the client's line-level transaction history — the exact data that CA-2 (price bands), CA-4 (affinity), IA-* (demand statistics) and DC-7 (rate memory) all consume. Nothing else on the list gets harder if deferred a month; this gets smaller. Both PRODUCT_SCOPE (Phase 0) and ROADMAP (Day 0) identify it and then both classify it as paperwork rather than a build, which is why it will slip.

**It de-risks the plan's biggest single kill-shot before anyone commits to it.** Question C1 — is Tally on a PC you own, or TallyPrime Cloud Access — has a possible answer that deletes Phase 1 entirely and takes G3, M6, and every analytic downstream with it. The e-invoice path needs nothing installed on the client's machine, no admin, no port, no relay, no uptime. It proves the whole analytics stack on the client's real data while C1 is still unanswered, which converts a bet-the-project dependency into a fallback that already works.

**It is the cleanest identity data that will ever be available.** Every e-invoice JSON carries the buyer's GSTIN as a validated field. §2.3's resolution order puts exact GSTIN match first and everything else second, and the reason identity resolution is hard is that Tally ledger names are human-typed mess. Building `parties` against IRP data means the GSTIN→PAN→branch graph is constructed from the government's own key before it ever meets "ABC Engg - Bhiwandi." When the relay does arrive, Tally ledgers resolve *into* an existing correct graph rather than defining it.

**It ships a screen, which is the repo's own definition of done.** The identity spine — which all three documents make Phase 1 — has no screen, and CLAUDE.md's rule is explicit that a backend module without one does not count. Last-rate-per-party-per-item is the highest-frequency lookup Prachi performs, the dossier calls it "the single highest-value screen for the owner," and it is the seed of both SE-5 and DC-7 without needing either module. It also gives the owner something to check against his own memory in the first meeting, which is exactly how he decides whether to trust the rest.

**It is 100% deterministic, so it touches none of the open constraint problems.** No model call, so I1 is satisfied by construction and the unresolved numeric-guard questions (attribution, alphanumeric part codes, the ungated `/api/ask` narration) don't block it. No new outbound, so I3 is untouched. Read-only import, so I2 is trivially held. Modest write volume, so the free-tier arithmetic doesn't bite yet.

**And it fixes a defect in the plan's current first shippable feature.** EQ-1 — the Phase 2 "demo moment" — computes its only rupee figure as "AI-extracted quantity × current price-list rate," and no price list exists until Phase 3. The e-invoice harvest supplies realised prices, so EQ-1 becomes computable at the moment it ships instead of a month after.

Two things to settle before starting, both of which the documents leave open: pick one name for the party table (`parties`, per ARCHITECTURE, which is the only document written against the verified repo), and decide the `leads.event_id` question — sentinel row or nullable — because the importer will create parties for customers who were never at an exhibition and that is precisely the case the current schema forbids.