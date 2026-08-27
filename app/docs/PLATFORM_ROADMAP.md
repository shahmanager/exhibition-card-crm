> **UNRECONCILED DRAFT — read `PLATFORM_REVIEW.md` first.**
> This document was drafted in parallel with the other three platform documents and has
> not been reconciled with them. They disagree on Week 1 decisions (`leads.event_id`,
> the name of the central entity, channel uniqueness, the role vocabulary, and whether
> Cloudflare Queues is used). Do not implement from this document alone.

# CardDesk — Platform Delivery Roadmap

**Scope.** How CardDesk goes from a live exhibition capture tool to the everyday operations
platform for one Mumbai-region industrial SME. Written to be implemented without further
conversation with its author.

**Suggested location.** `exhibition-card-crm/app/docs/PLATFORM_ROADMAP.md`, linked from
`docs/INDEX.md` under "Product and engineering". It sits above `PROJECT_STATUS.md` (which
records what is true today) and below `PRODUCT_SCOPE.md` (which records what the product is).
This document records **order and dependency only**. When it disagrees with
`PROJECT_STATUS.md` about what exists, `PROJECT_STATUS.md` wins.

**Standing constraint.** The exhibition capture product at
`https://carddesk-exhibition.devam-vantage.workers.dev` is in production use. Every item below
is additive. The regression contract is in Appendix C and is not negotiable at any phase.

---

## 0. Ground truth this roadmap starts from

Verified by reading the repository on 2026-08-27.

| Fact | Evidence |
|---|---|
| Seven tables exist: `orgs`, `users`, `sessions`, `events`, `leads`, `lead_assets`, `lead_activities` | `src/lib/db/schema.ts`, `migrations/0001_initial.sql` |
| `leads.event_id` is `NOT NULL REFERENCES events(id)` | `migrations/0001_initial.sql` |
| There is no account, contact, channel, product, invoice, quote, promise, order, stock or interaction table | same |
| Two roles exist: `collector`, `manager` | `users.role` CHECK constraint |
| Media lives in KV (`CARD_MEDIA`), with no TTL | `wrangler.jsonc`, `docs/PROJECT_STATUS.md` "Retention truth" |
| There is no R2 bucket, no Queue, no Cron trigger binding | `wrangler.jsonc` |
| `/api/ask` already emits a constrained filter object (not SQL, not a number) and executes it deterministically | `src/app/api/ask/route.ts` |
| Duplicate detection and a merge endpoint already exist | `src/lib/ai/duplicate.ts`, `src/app/api/leads/[id]/merge/route.ts` |
| The AI pipeline is one sequenced function with per-call error status | `src/lib/ai/pipeline.ts`, `src/lib/ai/error-status.ts` |
| Dependency list is frozen by rule | `package.json` `"//"` key, `AGENTS.md` rule 8 |

**The single most consequential line in that table is `leads.event_id NOT NULL`.** Today the
schema physically cannot hold a customer who was never met at an exhibition. Nothing in this
roadmap — not one analytic, not one recommendation — is reachable until that is false. It is
also the cheapest change in the document. It is therefore Week 1.

---

## 1. Sequencing principle: what unlocks what

### 1.1 The rule

**Every feature the client asked for is a read over data CardDesk does not yet store.** The
order of work is therefore fixed by data dependency, not by which feature demos best. Four
pieces of unglamorous plumbing gate roughly 80% of the promised product, and none of them is
demoable on its own:

| Prerequisite | Gates |
|---|---|
| **Identity** — account / contact / channel graph, E.164 normalised, GSTIN-keyed | Every per-customer number. A wrong-account attribution is worse than no attribution: a "lost customer" alert about someone the rep spoke to yesterday ends that rep's use of the product permanently. |
| **Transactions** — invoices, invoice lines, credit notes, receipts, outstandings, mirrored from Tally | Price bands, receivables, order rhythm, share of wallet, GMROI, "won" meaning anything checkable |
| **Products** — canonical product + confirm-once alias table + UQC units | Attach rate, reorder, demand stats, spec diff, rate memory, any per-item aggregate |
| **Interactions** — one channel-agnostic conversation/evidence model with spans | Promises, said-vs-stage, objection ledger, call and WhatsApp intelligence, the correction loop |

### 1.2 The chain, stated as the assignment asks

- **Analytics needs normalised order and product data.** "Where are the leaks", "what should
  we sell them next", "which SKU is bleeding margin" are all `GROUP BY` over `invoice_lines`
  joined to `products` joined to `accounts`. With three Tally ledger spellings of one customer
  and two stock-item spellings of one part, the same query returns confidently wrong answers
  rather than obviously wrong ones. Identity resolution is not a data-quality nicety here; it
  is a correctness precondition.
- **Recommendations need interaction history.** A reorder prompt without contact history says
  "they are overdue"; with history it says "they are overdue and the last thing they said was a
  complaint about a short dispatch". The first gets dismissed, the second gets acted on. More
  practically: a recommendation with no interaction to cite cannot satisfy the
  every-number-is-clickable constraint, and an uncitable recommendation is indistinguishable
  from a hallucination to the person asked to act on it.
- **Conversation intelligence needs the interaction model.** Transcription is the easy half.
  The hard half is that a promise, an objection, a price mention and a complaint must attach to
  *a customer, a document and a timestamped span in a specific piece of immutable evidence*. If
  the interaction table is retrofitted after WhatsApp and calls are already flowing, every
  extracted fact loses its provenance anchor and the product's whole differentiator with it.

### 1.3 Dependency graph

```
                       [L0] leads.event_id nullable + lead.source
                                     |
                    [L1] accounts / contacts / contact_channels  <-- E.164 + GSTIN
                          /            |             \
                         /             |              \
     [L2a] Tally read relay   [L2b] interactions   [L2c] products + aliases + UQC
      invoices, credit notes   assets, texts,        product_families, product_uom
      receipts, outstandings   extractions, FTS5
      stock, suppliers               |                        |
            |     \                  |                        |
            |      \                 |                        |
            |    [L3a] promises  [L3b] WhatsApp   [L3c] enquiry_lines
            |     (needs L2a to     Coexistence     (needs L2b + L2c)
            |      resolve kept/     ingestion              |
            |      broken)              |                   |
            |          \                |                   |
       [L4] documents: quotes, OA, PI, lost_reasons, receivables
                        |                                    |
            [L5] analytics: leak sheet, decay, price bands, attach rate
                        |                                    |
            [L6] inventory analyst: demand_stats, reorder, cash-stuck
                        |
            [L7] call capture (telephony + consent) -> feeds L2b, L3a
                        |
            [L8] recommendations ledger + holdback + precision review
```

`L7` is drawn last for **build** order only. Its **procurement** (telephony vendor, virtual
numbers, consent copy, employee notice) starts in Week 1 because it has multi-week external
lead time. See §4.

### 1.4 Three ordering judgements, stated so a later reader can overturn them

1. **The spine comes first, but the first screen built on it is a lookup screen, not a
   dashboard.** Reason: every failed CRM in the research is one where rep effort went in and a
   manager report came out. The coordinator's "what rate did we last give them / is it in
   stock / what's outstanding" box is the first thing that subtracts work rather than adding
   it. Overturn this only if the client's owner refuses to fund anything he cannot see himself.
2. **WhatsApp before phone calls.** Coexistence needs no number migration, no hardware, no
   habit change, and arrives with six months of backfill — so it is the only ingestion path
   that produces a full account timeline on day one. Android third-party call recording is
   closed; calls require cloud telephony, number porting or re-publication, and a consent
   regime. Overturn only if the client already owns a cloud-telephony deployment with
   recordings in it, in which case swap the order of Phase 3 and Phase 7.
3. **Tally stays read-only for the whole of this roadmap.** The moment CardDesk can create a
   voucher it becomes accountable for the client's books and the accountant becomes an
   adversary. Overturn only after the reconciliation has run clean for a quarter and the
   accountant *asks* for write-back.

---

## 2. Phases

Effort key, one engineer: **S** ≤ 3 days · **M** ≤ 2 weeks · **L** ≤ 4 weeks · **XL** > 4 weeks.

Named people: substitute the client's actual staff names at kickoff. Until then the roles are
identified by what they do today, which is unambiguous inside this business.

- **The coordinator** — the person who keeps the open-order Excel and prepares quotations.
- **The field rep** — the person who visits MIDC estates and is never at a keyboard.
- **The accountant** — the person who enters vouchers in Tally and files GSTR-1 on the 11th.
- **The receivables clerk** — the person who chases overdue bills (may be the same person).
- **The owner** — the person who releases dispatch on credit-hold accounts and approves
  discounts by one-word WhatsApp reply.
- **The storekeeper** — the person who packs and dispatches; gets no login (WhatsApp only).
- **The service engineer** — where the client runs a field-service arm.

---

### Phase 0 — Stop being exhibition-only · **M**

**Outcome.** *The field rep* stands in a car park in Taloja, presses one button, speaks for 40
seconds in mixed Marathi/Hindi/English about a meeting that had nothing to do with any
exhibition, and by the time he starts the bike the visit is filed against a customer, with the
audio preserved and the extraction done. *The coordinator* can open that customer and see it.

**Modules.** `src/lib/db/schema.ts` (migration 0002), `src/app/(collect)/capture`,
`src/lib/media/capture.ts`, `src/lib/offline/queue.ts`, `src/app/api/leads`,
`src/app/api/process/[leadId]`, `src/lib/desk/workspace.ts`, `src/lib/leads/views.ts`.

**Data added (migration 0002 — identity spine, no transactions yet).**

| Table | Key columns |
|---|---|
| `accounts` | `id, org_id, display_name, legal_name, gstin, pan (gstin[2:12]), city, state_code, channel_type DIRECT\|DEALER, credit_days, tally_ledger_name, tally_ledger_guid, created_at` |
| `account_aliases` | `account_id, alias_normalized, source TALLY\|LEAD\|WHATSAPP\|MANUAL, confirmed_by_user_id, confirmed_at`; unique `(org_id, alias_normalized)` |
| `contacts` | `id, org_id, account_id, name, role_hint PURCHASE\|ACCOUNTS\|OWNER\|STORES\|SITE\|UNKNOWN` |
| `contact_channels` | `id, org_id, contact_id NULL, account_id NULL, kind PHONE\|WHATSAPP\|EMAIL, value_normalized, is_primary, confirmed_by_user_id, confirmed_at`; unique `(org_id, kind, value_normalized)` |
| `leads` altered | `event_id` → **nullable**; add `source EXHIBITION\|FIELD_VISIT\|WHATSAPP\|CALL\|SERVICE\|WALK_IN\|IMPORT` default `EXHIBITION`; add `account_id` nullable |

**Prerequisites.** None external. This is entirely internal work.

**Client facts needed first.** None. Do not wait for anything to start this.

**Risks.**
- `leads.event_id` is read unconditionally in list, brief and report paths. Grep for `eventId`
  across `src/lib/leads/*`, `src/lib/desk/*`, `src/app/api/report/day`, `src/app/api/stats/today`
  before the migration and give every one of them a null branch. A null-pointer here is a
  production 500 on the live exhibition dashboard.
- `leads_client_id_idx` is a **global** unique index on `client_lead_id` with no `org_id`.
  Values are UUIDs so collision risk is negligible, but the index is a tenancy smell and this
  migration is the cheap moment to make it `(org_id, client_lead_id)`. Do it here or record
  explicitly that it was left alone.
- Capture UI currently requires an active event to enqueue. The field-visit path must select an
  *account* instead, including "not sure yet" → unresolved queue.

**How you know it worked.**
- A field visit lead exists in production with `event_id IS NULL` and its audio is playable.
- The exhibition dashboard, day report and CSV export are byte-identical for pre-existing
  exhibition leads (snapshot the CSV before and after the migration and diff it).
- Within 10 working days, ≥ 1 non-exhibition capture per field rep per working day. If that
  number is zero, the capture flow added friction — fix the flow, do not add a reminder.

---

### Phase 1 — Tally read relay and identity resolution · **L**

**Outcome.** *The accountant* installs one Windows service on the Tally PC, changes nothing
about how she works, and from then on CardDesk shows party outstandings, item stock and posted
invoices — with "ABC Engg", "ABC Engineering Pvt Ltd" and "ABC Engg - Bhiwandi" recognised as
one customer, and every figure stamped with the minute it was read.

**Modules.** New: `relay/` (a small Windows service, .NET or Go single binary — see risk
below), `src/app/api/relay/*` (token-authenticated ingest), `src/lib/tally/*` (XML envelope
construction, parsing, normalisation), `src/lib/identity/*` (GSTIN/PAN/name resolution).
Touched: `wrangler.jsonc` (new Queue binding for ingest fan-out), `src/lib/db/schema.ts`
(migration 0003).

**Architecture, fixed.** Tally exposes XML over HTTP on port 9000 on a Windows box on the
client's LAN. A Cloudflare Worker cannot dial into it. The only shape that works is an
**outbound-polling relay**: the service on the Tally box builds `ENVELOPE / HEADER
(TALLYREQUEST=Export, TYPE=Data, ID=<report>) / BODY / STATICVARIABLES (SVEXPORTFORMAT,
SVFROMDATE, SVTODATE as YYYYMMDD)` requests locally, normalises to CardDesk's JSON contract,
and POSTs outbound over HTTPS with an org-scoped token. No inbound path, no port forward, no
static IP. Do not build on ODBC — deprecated from TallyPrime 4.0 in favour of the HTTP
interface.

**Data added (migration 0003 — Tally mirror).** `products`, `product_aliases`, `product_uom`,
`product_families`, `suppliers`, `supplier_lead_times`, `invoices`, `invoice_lines`,
`credit_notes`, `credit_note_lines`, `receipts`, `bill_allocations`, `outstandings`,
`stock_snapshots`, `inventory_txns`, `relay_runs`.

Non-negotiable columns on every mirrored row: `source_system`, `fetched_at`,
`tally_voucher_guid`. Dedupe key `(org_id, tally_voucher_guid, line_idx)`. Poll Stock Summary
nightly (full) and Day Book incrementally by `SVFROMDATE` from the last watermark in
`relay_runs`.

**Client facts needed first.** Questions C1–C8 in §3. Nothing here starts without C1, C2, C3.

**Risks.**
- **TallyPrime Cloud Access** — if the client runs Tally in a hosted cloud environment, third-party
  software cannot be installed there at all and this entire phase needs a different design.
  Confirm before writing a line of relay code (question C1).
- **"The PC was switched off."** The relay is real client-premises software with its own
  uptime. Build the staleness indicator *first*: every Tally-derived figure in the UI renders
  as `Tally · as of 06:12 today`, never as a bare number, and a relay silent for > 6 hours
  raises a banner. Without this the first stale number destroys trust in the whole product.
- **Vouchers entered late.** The accountant batches entry before the 11th. An order status
  derived from Tally can lag reality by a week. Never present Tally as live order status;
  CardDesk's own order record is the live one and Tally is the settlement truth.
- **XML tag shape drifts between Tally versions** with no published compatibility notes. Pin
  the tested Tally version in `relay_runs`, and fail loudly with the raw XML retained when a
  parse produces zero rows where the previous run produced many.
- **Identity fragmentation** is the silent killer. Resolution order: exact GSTIN → PAN prefix
  (GSTIN chars 3–12, groups branches of one legal entity) → normalised name + phone → human
  review queue. Never auto-merge on name similarity alone.

**How you know it worked.**
- Pick 20 parties at random. For each, CardDesk's outstanding total equals Tally's Bills
  Receivable figure to the rupee at the same as-of instant. Zero disagreements, or the phase is
  not done.
- The accountant does not export an Excel for anyone for a full month.
- `relay_runs` shows ≥ 95% successful runs over 14 days, with every failure carrying an error
  string that names the cause.
- Count of accounts before and after resolution is reported to the owner, and he agrees the
  merged count matches how many customers he thinks he has.

---

### Phase 2 — The coordinator desk and everyone-seat roles · **L**

**Outcome.** *The coordinator* answers "what rate did we give them", "is it in stock", "what's
their outstanding", "kab aayega" from one box, forty times a day, without opening Tally, walking
to the store, or phoning accounts. *The field rep* opens a Gate Card in the security queue with
no network and knows the last three orders, the rates, the ageing of the oldest bill, the open
quote, the open complaint, and who to ask for at reception.

**Modules.** New: `src/app/(desk)/lookup`, `src/app/(desk)/accounts/[id]`,
`src/app/api/lookup`, `src/lib/lookup/*`, `src/lib/cache/precache.ts`. Touched:
`src/lib/offline/queue.ts` (extend from an outbound queue to a **bidirectional** cache with an
explicit `as of` stamp), `users.role` CHECK constraint (migration 0004), `src/lib/api/guard.ts`.

**Roles.** Expand `collector | manager` to
`collector | field | coordinator | accounts | stores | service | owner | manager`, each with a
screen manifest. **There is no seat cost and there must never be a seat concept, not even
internally as a "licence" abstraction "for later"** — the whole structural advantage of bespoke
software here is that the warehouse and accounts staff get logins that a per-seat vendor could
never afford to give them. `stores` and driver roles interact through WhatsApp only; do not
build them a web login they will use twice a day and then stop using.

**Data prerequisites.** Phase 1 complete for invoices, invoice lines, outstandings, stock
snapshots. Phase 0 for accounts.

**Client facts needed first.** D1–D5 (catalogue, price lists, credit terms clock-start),
E1–E3 (who gets which screen).

**Risks.**
- **The Gate Card is a read, and reads are where the network fails.** A factory basement in an
  MIDC estate has no signal. Pre-cache at 06:00 on home wifi: full brief for every account on
  today's list, plus item/price master and outstanding snapshot, held locally with a visible
  `as of 06:12` stamp. An uncached Gate Card is a useless Gate Card.
- **Credit-clock ambiguity.** Customers argue the credit period starts at goods receipt or bill
  booking, not invoice date. A hard-coded assumption makes every ageing number wrong. Model
  `payment_terms.start_event` as `INVOICE_DATE | GRN_DATE | BILL_BOOKING` per account from day
  one (question D5).
- Density and tap-count. Any field action must be reachable in ≤ 2 taps from a cold phone. If
  the Gate Card takes four taps to reach, the rep's WhatsApp scroll wins.

**How you know it worked.**
- The coordinator's Tally window is closed for a full working day.
- ≥ 20 lookups/day by day 10; a spot check of 20 lookups against Tally shows zero disagreements.
- The field rep opens the Gate Card before ≥ 60% of visits within a month, measured as
  cache-read events, not as a compliance metric shown to anyone.
- Nobody has asked "can you send me the outstanding list" on WhatsApp for two weeks.

---

### Phase 3 — WhatsApp Coexistence ingestion and the promise ledger · **L**

**Outcome.** *The owner* connects his existing WhatsApp Business number in fifteen minutes,
keeps using WhatsApp exactly as he does now, and by that evening CardDesk holds six months of
1:1 chat history threaded to the right customers plus every new message as it happens.
*The coordinator* and *the storekeeper* can then see every commitment anyone made — delivery
date, discount, extended credit period, free spare — with the timestamp, the author, and the
audio or message it was made in.

**Modules.** New: `src/app/api/whatsapp/webhook`, `src/lib/whatsapp/*`, `src/lib/promises/*`,
`src/app/(desk)/promises`, `src/app/(desk)/inbox`. Touched: `src/lib/ai/conversation.ts`
(promise extraction with verbatim spans), `wrangler.jsonc` (Queue + R2 bucket).

**Data added (migration 0005 — interactions and commitments).**

| Table | Purpose |
|---|---|
| `interactions` | `id, org_id, account_id, contact_id, channel WHATSAPP\|CALL\|FIELD_VISIT\|EXHIBITION\|EMAIL\|SERVICE, direction IN\|OUT, occurred_at, duration_sec, external_id, consent_id, retention_class, pinned_until` — unique `(org_id, channel, external_id)` for webhook idempotency |
| `interaction_assets` | `interaction_id, kind AUDIO\|IMAGE\|DOC, store R2\|KV, storage_key, bytes` |
| `interaction_texts` | `interaction_id, kind VERBATIM\|TRANSLATION\|SUMMARY, lang, body, segments JSON (word/utterance timestamps)` + FTS5 virtual table over `body` |
| `extractions` | `interaction_id, field, proposed_value, evidence_span, confidence, model_version, status PROPOSED\|CONFIRMED\|REJECTED, confirmed_by_user_id` |
| `promises` | `account_id, direction WE_OWE\|THEY_OWE, type DELIVERY_DATE\|PRICE\|CREDIT_PERIOD\|SAMPLE\|PAYMENT\|CALLBACK\|DOCUMENT, value_raw, value_num, due_on, source_interaction_id, evidence_span, author_user_id, status OPEN\|KEPT\|BROKEN\|CANCELLED` |
| `corrections` | `org_id, field, ai_value, human_value, evidence_id, created_at` |
| `consents` | `contact_id, channel, mode, captured_at, announcement_version, opt_out` |

**Backfill, not migration.** Exhibition leads get `interactions` rows written *alongside* the
existing `lead_assets` rows (`channel = EXHIBITION`), so the account timeline is complete on day
one and `lead_assets` keeps working untouched. Dual-write for at least one quarter. Do not
migrate-and-drop; that is how the live product regresses.

**Client facts needed first.** B1–B6. **Start the Meta Business verification paperwork on
day 1 of the whole programme** — it routinely takes 1–3 weeks and blocks this phase entirely.

**Risks.**
- **Number destruction.** Onboarding a number to the Cloud API the *classic* way permanently
  deletes its chat history and locks the business out of the WhatsApp Business App on that
  number. Use **Coexistence** (Embedded Signup, 5–15 min; 4–6 h background sync of up to six
  months of 1:1 history; `smb_message_echoes` for outbound typed in the normal app;
  `smb_app_state_sync` for contacts; `history` webhook on approval). If Coexistence is
  unavailable for this account for any reason, **stop and re-plan** — do not migrate the number.
- **Personal-number blindness.** The API only sees the business's registered number. The reps'
  personal-number threads — where the relationship actually lives — are invisible. Do not
  onboard reps' personal numbers. The realistic path is a **forward inbox**: reps forward a
  message/voice note/PO photo to a CardDesk WhatsApp number, which threads it. Be explicit with
  the client that this is a gap, not a bug.
- **Outbound costs money.** Since 1 July 2025 Meta bills per delivered template. India:
  utility ≈ ₹0.115, marketing ≈ ₹0.86 (raised ~10% in Jan 2026) — roughly 7.5×. Free-form and
  utility replies inside the customer-initiated 24-hour window are free. Default every outbound
  path to the service window or a utility template. **Never send marketing templates from
  CardDesk** — cost plus number-quality-rating damage to the transactional messages that matter.
  Note also that from 1 Oct 2026 Meta bills per business message including service replies; the
  cost model must be re-verified before that date.
- **Webhook handler doing work inline.** Meta will not replay forever. Validate → persist raw
  event → enqueue → return 200. Transcription and extraction run in a Queues consumer with
  retries. A slow handler drops messages irrecoverably.
- **Group ordering.** A price list dropped in a dealer group produces replies that cannot be
  attributed thread-level. Attribute per message and route ambiguity to the unresolved queue.

**How you know it worked.**
- Open any of the client's top 20 accounts and the timeline shows real conversations going back
  six months without anyone having typed anything.
- A promise spoken on a Tuesday appears on the coordinator's screen on Wednesday, with the audio
  playable, and the storekeeper acts on it without a phone call.
- Promise extraction precision measured on 100 human-confirmed samples ≥ 85%; every promise has
  a quotable span (a promise with no span is never created).
- Zero messages lost: `interactions` count for the WhatsApp channel matches Meta's delivery
  counters for the period, checked weekly for the first month.

---

### Phase 4 — The document chain and receivables · **L**

**Outcome.** *The coordinator* converts an enquiry into a numbered quotation in two minutes,
turns an accepted quotation into an Order Acknowledgement the customer confirms on WhatsApp, and
generates the Proforma Invoice from that OA in one click, with revisions tracked rather than
overwritten. *The receivables clerk* opens an overdue bill and finds the PO number, the proof of
delivery, the accounts contact who actually releases payment, the credit period as it was
actually promised, and the salesman's last conversation — already in the file.

**Modules.** New: `src/app/(desk)/quotes`, `src/app/(desk)/orders`, `src/app/(desk)/receivables`,
`src/lib/documents/*` (numbering series per type per FY, GST computation CGST+SGST vs IGST by
state code), `src/lib/receivables/*`. Migration 0006: `quotes`, `quote_lines`,
`quote_revisions`, `order_acknowledgements`, `proforma_invoices`, `orders`, `order_state_events`,
`lost_reasons`, `deductions`, `complaints`.

**Data prerequisites.** Phases 0–3. Quotes need `products` + `accounts` + price history; the
collection file needs `bill_allocations` (receipt-to-invoice linkage) from Phase 1 and
`promises` from Phase 3.

**Client facts needed first.** D1–D8, F1–F3 (Udyam status decides whether the 43B(h) line
exists at all).

**Risks.**
- **Lost reasons must be a mandatory one-tap enum at the transition to LOST**, never an optional
  text box, or the field stays empty and the stockout-cost chain in Phase 6 is worthless. This
  is the one place a required field is justified: the value is genuinely known at that moment.
  Every other required field in this product is forbidden (Appendix B).
- **43B(h).** If the client is Udyam-registered micro or small, days-outstanding, the 45-day
  breach date and interest at 3× the RBI bank rate are computable and are the strongest dunning
  lever available in India. If the client is medium or unregistered, **do not render the line at
  all** — a wrong statutory claim in a collection call is embarrassing and legally hollow.
- **A WhatsApp payment screenshot is not a payment.** UTR typos, bounced cheques, transfers from
  a different entity. Only a Tally receipt closes a bill. Store the screenshot as evidence
  against the bill; never let it change the outstanding.
- **Credit-note timing cliff.** A GST credit note must be declared by 30 November following the
  FY of the original supply or the output tax reduction is lost permanently. Warn on approach.
- Calendar awareness. Suppress low-value nudges on the 11th and the 20th (GSTR-1, GSTR-3B),
  escalate collections in March, and know the Diwali/Ganesh Chaturthi shutdowns. A follow-up
  list that ignores these looks naive to the owner in week one.

**How you know it worked.**
- The coordinator's Excel file has not been opened in two weeks.
- Every quotation raised in a month exists in CardDesk with a number and a validity date, and
  every one that lapsed has either a follow-up or a recorded lost reason.
- The receivables clerk's average time to assemble a collection call drops from "find the PO,
  ring the salesman" to opening one screen — measured by asking her, once, after three weeks.
- Un-credited customer debit notes are visible as a running rupee figure instead of surfacing at
  the March ledger confirmation.

---

### Phase 5 — Leak analytics · **M**

**Outcome.** *The owner* gets one page on Monday morning, in rupees, ranked: quotes gone silent,
accounts overdue against their own ordering rhythm, price-band outliers, attach-rate gaps,
return spikes — each line naming a customer and a person, each tapping through to evidence.
*The field rep* gets a morning list of ten customers with one line each saying why today.

**Modules.** `src/lib/analytics/*`, `src/app/(desk)/leaks`, `src/app/(desk)/today` (extend the
existing day brief in `src/lib/desk/brief.ts` rather than building a second one — one shared
feed, so the brief and the table can never disagree; that discipline already exists in the repo
and must be preserved). Cron trigger added to `wrangler.jsonc`.

**Methods, fixed — these are the judgement calls most likely to be got wrong by a later
implementer:**

| Question | Method | Why not the obvious alternative |
|---|---|---|
| Which customers are lapsing? | Per-customer median inter-order interval and MAD; `overdue_ratio = days_since_last / median_interval`; flag 1.5, alarm 2.5; **no score below 4 orders** | BG/NBD and Pareto/NBD do not converge under ~100 customers and are poorly identified when the observation window is short relative to inter-purchase time — exactly this client |
| How to segment? | Absolute thresholds the owner sets himself (recency vs that customer's own rhythm; frequency as an integer; trailing-12m net value in rupees) | Quintile RFM needs ~500 customers; below that the boundaries are noise, and quintiles are relative — in a shrinking year every score still looks fine |
| Where is margin leaking? | Realised unit price = `amount / billed_qty` per line, **after folding back credit notes with no goods return**; P10/P50/P90 per item with ≥ 8 invoices in 12 months; then bottom-price-decile customers who are not top-volume-decile | Invoice-only price analysis understates leakage precisely because retrospective discounts hide in credit notes |
| What to cross-sell? | A hand-authored `product_affinity` table (150–200 rows) written by the client's sales head, **audited** by a gated miner (≥ 25 co-occurring invoices, lift ≥ 1.5, one-sided Fisher exact p < 0.05, at product-family level only) | Apriori prunes low-support itemsets together with their high-lift supersets, and lift is violently unstable at small counts. At 10,000 invoices the sales head's map carries more true structure than any miner |

**Risks.**
- **The recoverable-margin figure is an upper bound and must be labelled so on screen, in the
  same font size as the number.** It is what you would get if every below-median transaction
  were repriced to median, which will never happen.
- **Never turn discount drift into a salesperson leaderboard.** The immediate consequence is
  that quotes move to WhatsApp and Excel and stop entering the system at all, destroying the
  dataset everything else depends on. Frame it as item-level pricing coaching.
- **Dealer blindness.** Primary sales tell you what shipped to the dealer, not what the dealer
  sold. Label the blind spot on the chart rather than letting a confident graphic hide it.

**How you know it worked.**
- The owner acts on ≥ 3 lines from the Monday sheet in the first month and can name the money.
- A leak the owner did not already know about is found and confirmed by him as real.
- Zero false "lost customer" alerts about accounts that are actively ordering (this metric is
  the direct test of Phase 1's identity resolution; a single false alert means go back).

---

### Phase 6 — The inventory analyst · **XL**

**Outcome.** *The owner* sees which SKUs will stock out before the next inbound arrives, how
much cash is sitting in stock he does not need, and a reorder quantity with the arithmetic, the
assumptions he can change in place, and the cost of the recommendation being wrong in either
direction.

**Modules.** `src/lib/inventory/*` (classification, bootstrap, critical ratio, rounding),
`src/app/(desk)/inventory`, `src/app/(desk)/reorder`, nightly Cron job writing `demand_stats`.

**Methods, fixed.**
- Classify every SKU by ADI (cut-off 1.32) and CV² of non-zero order sizes (cut-off 0.49).
  Smooth/erratic with ≥ 26 weeks of history take the parametric path; **intermittent and lumpy
  take a bootstrap**, because `Z × σ` assumes lead-time demand is roughly normal and it is not.
  Expect 60–75% of this catalogue in the Z / lumpy band.
- Safety stock, parametric path: `SS = Z × sqrt(LT_avg × σ_D² + D_avg² × σ_LT²)`. **The
  lead-time variance term is not optional** — it usually dominates, and dropping it understates
  the trigger by ~20%+ on a part whose supplier swings 15–45 days. `σ_LT` is measured per
  `(product, supplier)` pair from Tally PO→GRN dates. Never pool it across suppliers or parts.
- Bootstrap path: draw B = 2,000 lead-time-demand realisations (empirical lead time × two-state
  Markov demand-occurrence chain × empirical non-zero sizes with jitter), take the empirical
  quantile at the critical ratio. Display the 10th–90th percentile as the honest interval.
- **Derive the service level, do not ask for it.** `CR = Cu / (Cu + Co)`, where `Cu` = gross
  margin per unit (raised where lost-reason evidence shows a stockout risks the whole account)
  and `Co` = unit cost × carrying rate × expected months of excess ÷ 12. Build the carrying rate
  from components (working capital ~11%, storage ~4%, insurance ~0.5%, obsolescence ~5%,
  handling ~2%) rather than defaulting to 25%. This turns the owner's own P&L into the
  parameter, and it is the most persuasive screen in the product.
- Label the input **"chance of not running out between orders"**, and show the derived **fill
  rate** beside it. They are different numbers and conflating them is the most common defect in
  SME inventory tools.
- **Compute EOQ, never ship an EOQ screen.** Round to the binding constraint (MOQ, pack
  multiple, price break, truckload) and display the rounding penalty in rupees. The EOQ cost
  curve is flat — 8% penalty at 1.5× optimum, 25% at 2× — so the constraint matters more than
  the formula.
- Turns = **COGS ÷ average inventory at cost**, never revenue ÷ inventory. Show
  `GMROI = turns × GM% ÷ (1 − GM%)` so the owner can check the arithmetic in his head.
- Dead stock is a three-state ladder (slow → excess → obsolete) and **"no movement in 12 months"
  alone is a lie**. Gate the dead label on: no open enquiry lines, no quote lines in 12 months,
  and no same-month movement in any prior year. Monsoon items, March items and long-interval
  spares are exactly the SKUs the owner will use to test whether the software understands his
  business.

**Sufficiency gates — a typed `INSUFFICIENT_DATA` return, never a blank or a zero.**

| Metric | Gate |
|---|---|
| Reorder point | ≥ 6 non-zero demand periods, ≥ 3 measured receipts for that `(product, supplier)`, ≥ 90 days history |
| Quantile at level p | `p ≤ 1 − 1/(n_pos + 1)` — 8 demand months supports at most an 89th percentile |
| XYZ classification | ≥ 12 monthly observations |
| Conversion by SKU | ≥ 8 closed quotes |
| Year-on-year seasonal claim | ≥ 2 prior same-window observations, **and the observation count is printed next to the claim** |
| "We never stock out" | With zero stockouts in n cycles, the 95% upper bound on the stockout rate is 3/n — say that, not "zero" |

The refusal must name the failed input, its current value, the threshold, what would fix it, and
where possible show sensitivity instead: *"Lead time unmeasured — 2 of 3 receipts recorded.
Using your stated 30 days as an ASSUMED input; the recommendation is 480 and would move to
390–610 across a 20–45 day range. One more receipt replaces the assumption."*

**Risks.**
- **Product normalisation is where this module lives or dies.** Deterministic canonicalisation
  → numeric-signature blocking → trigram/Jaro-Winkler → model adjudication of the ambiguous band
  only → **human confirms once** → permanent alias row → all future lookups deterministic and
  free. Auto-creating a product from a voice mention splits demand history in half, understates
  every reorder point and double-counts stock — silent, undetectable after the fact, fatal.
- **Units.** Adopt the GST UQC list (NOS, PCS, KGS, MTR, BOX, SET, TON…) as the canonical
  vocabulary — Tally masters already carry one. Store `quantity_raw` verbatim (immutable),
  `quantity_value` nullable and `quantity_unit` nullable. **Never coerce a null unit.** Reading
  "fifty" as 50 NOS when the customer meant 50 boxes is a 50× error that surfaces as an absurd
  purchase recommendation and ends the module's credibility in one screen.
- **Exhibition pulses.** A three-day show injects weeks of enquiry volume. `event_id` is already
  on every lead; carry it to every enquiry line and **exclude event-attributed enquiries from
  the baseline demand rate**, modelling them separately as a one-time pulse with a conversion
  factor learned from the client's own prior events.
- **Physical stock ≠ Tally stock** in this kind of business: material issued unvouchered,
  goods received against challan, verbal godown transfers. Every stock figure renders with
  source and as-of; `stock_assertions` records physical counts by a named person; per-SKU
  confidence `COUNTED_RECENTLY | TALLY_ONLY | DISPUTED` downgrades a recommendation from
  "order this" to "count this first, then order".

**How you know it worked.**
- The owner changes an assumption in place, watches the quantity move, and accepts the
  recommendation.
- A purchase order is placed off a CardDesk recommendation and the part does not stock out.
- The cash-stuck headline is reconciled against the auditor's provisioning view and the owner
  agrees with the number.
- Recommendation acceptance rate and the analyst's own hit rate are visible on a settings
  screen after 30–50 recommendations — **including where it was wrong**.

---

### Phase 7 — Consented call capture · **L** (procurement starts Week 1)

**Outcome.** *The field rep* presses call in CardDesk, the call goes out through a company
number with a consent announcement, and the recording plus a diarised transcript attaches to the
customer and the open order — feeding the promise ledger and the said-vs-stage check with the
conversations where this client's real business is actually done.

**Modules.** `src/lib/telephony/*`, `src/app/api/telephony/webhook`, `src/lib/asr/*`,
`src/lib/consent/*`, R2 bucket for audio, retention Cron.

**Architecture, fixed.**
- **No handset recording.** Google banned Accessibility-API call recording from the Play Store
  in May 2022 and Android 10+ removed the audio path; only a preloaded default dialer records.
  iOS is closed. Any plan assuming "we record the reps' phones" is dead and discovering that in
  month four strands the whole call roadmap.
- Cloud telephony (Exotel / MyOperator / Ozonetel / Knowlarity / Tata) with virtual numbers,
  click-to-call, recording webhooks and CDRs. The telephony leg is also **where consent
  happens** — a pre-call announcement is a documented consent artefact, which is the point.
- **ASR: Sarvam Saaras v3**, not Whisper. ₹30/hour transcription, ₹45/hour with diarization,
  8kHz telephony targeted, word timestamps, code-mix modes. 60 calls/day × 7 min ≈ ₹8,000/month
  fully diarised — cost is not the constraint and must not shape the design. **Whisper is
  excluded**: the Cornell "Careless Whisper" finding is ~1% of segments containing wholly
  fabricated phrases, triggered by silence, and phone calls are full of hold silence.
  Fabricated text in an order pipeline directly violates the no-invented-numbers rule.
- Gemini reasons over the transcript text; it does not produce the transcript, because it gives
  prose diarisation without reliable utterance-level segmentation or word timestamps — and the
  timestamps are what anchor evidence spans.
- **Audio goes to R2, not KV.** KV is a cache with a 25 MB value ceiling and no lifecycle model.
  7 minutes of Opus at 16 kbps ≈ 840 KB; 15,000 calls/year ≈ 13 GB.

**The Indian numeral and trade-unit lexicon is a named, tested component, not a prompt.**
`dedh` 1.5 · `dhai`/`adhai` 2.5 · `sava` +0.25 · `paune` −0.25 · lakh/crore scaling ·
`nag`, `peti`, `bora`, quintal. "Paune do lakh" is 175,000 and a naive pipeline emits 2 lakh.
Ship it with a regression suite over real transcripts; this is exactly the class of bug the
repo's `LEARNING_LOG.md` discipline exists for.

**Client facts needed first.** All of section C in §3, plus the signed employee recording
notice. Nothing here starts without a consent decision in writing.

**Risks.**
- **DPDP.** A recorded voice is personal data. Rules notified Nov 2025; penalties commence
  13 Nov 2026; full operational compliance ~13 May 2027 — inside this build's horizon. Consent
  artefacts and retention classes go in the **first** migration of this phase; retrofitting them
  under a compliance deadline is a schema migration nobody wants to do in a hurry.
- **The internal risk is larger than the regulatory one.** A system that hoovers up a
  salesperson's calls with no kill switch is the surveillance failure mode in its purest form
  and will be sabotaged internally long before any regulator looks at it. Ship a rep-controlled
  per-call "personal — do not process" toggle and a visible auto-delete date. An opted-out
  contact routes on a **non-recording trunk**, not recorded-then-deleted.
- Number change. Customers must learn a new number or existing numbers must be ported/forwarded.
  This is a commercial decision, not an engineering one.

**How you know it worked.**
- A promise made on a phone call appears in the ledger with playable audio the same day.
- The numeral regression suite passes on 200 real transcripts with zero quantity errors in the
  tested lexicon.
- Every stored recording has a consent record naming the announcement version, language and
  timestamp; a sampled audit of 50 finds no exceptions.
- Reps have not asked to be taken off it after a month.

---

### Phase 8 — Service, installed base, and the long tail · **L**

**Outcome.** *The service engineer* walks in already knowing the machine serial, install date,
warranty/AMC expiry, the last three complaints and what was done, spares consumed, whether the
party is on credit hold, and the gate-pass/PPE reality — and closes the job with photos, a parts
list and a voice note instead of a form. The last question the app asks him is "anything worth
telling sales?", and fifteen seconds of speech becomes a qualified enquiry with his recording
attached.

**Modules.** `src/app/(collect)/service`, `src/lib/service/*`, migration: `installed_base`
(machine, serial, account, install date, warranty end, AMC end), `service_jobs`,
`job_parts`, `site_access_notes`.

**Why last.** It reuses everything: the capture pipeline, the alias resolver, the intent
classifier, the account graph. Built earlier it would need all of them stubbed. Built here it is
mostly wiring. Applies only if the client runs a service arm (question E4).

**How you know it worked.** A sales enquiry originating from a service visit converts to an
order, traceable to the engineer's recording.

---

## 3. What must be obtained from the client, phrased as questions

Nothing in the marked phases starts before its questions are answered **in writing**, with the
artefacts attached. Track these as a checklist with an owner and a date.

### A. Programme

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| A1 | Who is the single decision-maker for scope, and who is the day-to-day contact who can answer an operational question within a working day? | Everything | Two names, two phone numbers |
| A2 | Which two hours a week can we have with the coordinator and with the owner? | Every phase's acceptance | A recurring slot |
| A3 | Can we sit with the coordinator for one full working day and watch, before designing her desk? | Phase 2 | Yes/no + a date |

### B. WhatsApp — **start this on day 1; verification has multi-week lead time**

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| B1 | Which phone number is the company's WhatsApp Business number, and who owns the SIM and the Meta Business account? | Phase 3 | Number + Business Manager ID |
| B2 | Is that number currently on the WhatsApp Business **App** (green, SMB) or already on the Cloud API? | Phase 3 | One of the two; if API, ask which BSP |
| B3 | Will you approve sharing up to six months of 1:1 chat history into CardDesk when the app prompts you? | Phase 3 | Written yes — the history webhook fires only on approval |
| B4 | Is the business verified with Meta (legal name, GSTIN/CIN, address, a public website or listing)? If not, we need those documents now. | Phase 3 | Documents or a start date for verification |
| B5 | Do the reps use personal numbers for customers? How many, and are you willing to have them forward messages to a CardDesk number? | Phase 3 scope | Count + yes/no. **We will not onboard their personal numbers** |
| B6 | Who approves outbound message text, and what is the monthly ceiling on template spend? | Phase 3/4 | A name and a rupee number |

### C. Tally and premises

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| C1 | Is Tally installed on a PC you own, or do you use TallyPrime **Cloud Access**? | Phase 1 entirely | If Cloud Access, we cannot install a relay and must re-plan |
| C2 | Which TallyPrime version and edition (Silver/Gold), and is it multi-user? | Phase 1 | Version string from Help → About |
| C3 | May we install a small Windows service on that PC, and who is the admin? | Phase 1 | Yes/no + a name |
| C4 | Is that PC left on overnight? What time does the accountant close it? | Phase 1 SLA and staleness banner | A time |
| C5 | How many companies are open in Tally, and which one is the operating company? | Phase 1 | Company names; multi-company needs company switching in the XML header |
| C6 | Is "Maintain balances bill-by-bill" enabled? Are batch/expiry details enabled on any stock items? | Phase 1, 4, 6 | Yes/no each |
| C7 | Do you use Tally's Sales Order / Delivery Note vouchers, or do you enter the tax invoice directly? | Phase 4 design | Almost certainly the latter — confirm |
| C8 | Can we have a read-only export of the last 24 months (Day Book + Stock Summary + Ledgers) to develop against before the relay is installed? | Phase 1 dev speed | An XML or Excel export |
| C9 | Can we download the **GST e-invoice JSON** for the last six months from the IRP now? | Phase 1 fallback, Phase 5 | Yes — and do it this week: the portal window is six months from IRN generation, and history not pulled now is gone permanently |

### D. Commercial reality

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| D1 | How many stock items are in Tally, and how many do you actually sell in a year? | Phase 2, 6 sizing | Two integers |
| D2 | Send the current price list(s), including dealer-tier lists and any live annual rate contracts with validity dates. | Phase 2, 4 | Files |
| D3 | What are your real quotation numbering series, and do you restart them each financial year? | Phase 4 | The format string |
| D4 | What payment terms do you actually offer, and to whom? (100% advance / 30% + balance against PI / 50-50 / 30-45-60-90 credit) | Phase 4 | A list per customer tier |
| D5 | When customers dispute the credit clock, do they count from invoice date, goods receipt, or their own bill booking? | Phase 2, 4 | Per-account if it varies — this single field explains most disputes |
| D6 | What is your working-capital cost (OD rate), and roughly what does storage cost you as a percentage of stock value? | Phase 6 critical ratio | Two percentages |
| D7 | Which competitors do customers name, and what objections do they raise, in the actual words they use (Hindi/Marathi/Gujarati/English)? | Phase 5 tracker term list | A list — this is a client-collaboration exercise, not a coding one |
| D8 | Your sales head to author the product-affinity table: which family implies which, and after how long? | Phase 5 | 150–200 rows; one afternoon with a salesperson |
| D9 | Which of your business is direct and which is through dealers? Do you get any secondary-sales data from dealers? | Phase 5 honesty labelling | Percentages + yes/no |

### E. People and roles

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| E1 | List every person who touches an order, with role and phone. Who gets a login and who should stay on WhatsApp only? | Phase 2 RBAC | A table |
| E2 | Which of them can read English on a screen comfortably, and which need Hindi/Marathi? | Phase 2 UI | Per person |
| E3 | What is the incentive/commission formula, exactly? | "My Numbers" (post-90-day) | The formula, not a description of it — an approximation is worse than nothing here |
| E4 | Do you run a service/AMC arm? How many engineers, and is there any record of installed machines and serials today? | Phase 8 | Yes/no + counts |
| E5 | Who approves a discount beyond a threshold, and what is the threshold? | Phase 4 | A name and a number |

### F. Legal and compliance

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| F1 | Are you Udyam-registered? Micro, small, or medium? Registration number? | Phase 4 (43B(h) line exists or does not) | The certificate |
| F2 | Your AATO band — above ₹5 Cr (e-invoicing applies) and above ₹10 Cr (30-day IRP reporting window applies)? | Phase 4 | A band |
| F3 | Who is your CA, and will they review how CardDesk presents receivables before it goes to customers? | Phase 4 | A name |
| F4 | Are you willing to record customer calls with an audible announcement, and to give your employees written notice that their work calls are recorded? | Phase 7 — hard gate | Written yes, or Phase 7 does not happen |
| F5 | How long may we keep call audio, transcripts and WhatsApp media? Proposed default: audio 90 days, transcripts 3 years (Limitation Act contract period), derived facts indefinitely. | Phase 3, 7 | Approval of the defaults or different numbers |
| F6 | Who is the named person handling a customer's data-deletion request? | Phase 3, 7 | A name |

### G. Telephony

| # | Question | Blocks | Acceptable answer |
|---|---|---|---|
| G1 | Which cloud telephony vendor, if any, do you already use? | Phase 7 | Vendor + account, or "none" |
| G2 | Are you willing to publish a new virtual number, or port an existing one? | Phase 7 | Yes/no — this is commercial, not technical |
| G3 | Monthly budget ceiling for telephony + recording + transcription? | Phase 7 | A rupee number (expect ₹10–15k/month all-in at 60 calls/day) |

---

## 4. Parallel versus serial

### Strictly serial — do not attempt to overlap

1. `leads.event_id` nullable **→** any non-exhibition capture.
2. `accounts` / `contacts` / `contact_channels` **→** any per-customer aggregate. Building a
   screen that groups by `company_name` text and "fixing it later" means rebuilding every screen.
3. Tally relay **→** invoices **→** price bands, receivables, decay, share of wallet, GMROI.
4. Product alias table **→** enquiry lines **→** attach rate, demand stats, reorder.
5. `interactions` + `extractions` **→** promises **→** said-vs-stage.
6. Consent + retention schema **→** any call ingestion. Not "before launch" — before the first
   byte of audio is stored.
7. Recommendation ledger with frozen inputs **→** any claim that the platform makes money.
   Retrofitting means throwing away the history that would have answered the question.

### Genuinely parallel

| Track | Runs alongside | Note |
|---|---|---|
| Relay agent (Windows service, non-web skillset) | Phase 2 web work | Different language, different machine, one JSON contract between them. Agree the contract in writing on day one and both sides can move. |
| Design character pass (typeface, easing tokens, numeral house style, table rhythm, evidence edge) | Phases 0–2 | ~1 week. Do it **early**, not late: every new screen inherits the foundation, so fixing it after six screens exist means redoing six screens. |
| WhatsApp Meta verification paperwork | Everything from day 1 | Pure waiting; start immediately. |
| Telephony vendor selection + consent copy + employee notice | Phases 1–5 | Procurement lead time; build lands in Phase 7. |
| GST e-invoice JSON harvest | Immediately, before Phase 1 | The IRP window is six months and rolling. Harvest now or lose it. |
| Product-family mapping and the affinity table (client work) | Phases 1–4 | The client's sales head does this, not an engineer. Chase it early; it is the long pole in Phase 5. |
| Numeral/unit lexicon + its regression suite | Any time after Phase 0 | Pure library work with no data dependency; can be written and tested against WhatsApp voice notes long before calls exist. |

### Deliberately deferred beyond this roadmap

Tally write-back · e-invoice/IRN generation · bin-level warehouse management · a configuration
layer or form builder · a mobile app · multi-tenant self-serve onboarding · dealer secondary-sales
analytics (until D9 is answered) · anything with a seat count.

---

## 5. The first ninety days

**This section is the priority contract. If a week's work does not appear here, it does not
happen in the first ninety days.**

**Goal.** On day 90 the client's coordinator, field reps, receivables clerk and owner open
CardDesk on an ordinary Tuesday in November when there is no exhibition anywhere, because it is
the fastest way to get information they need anyway. Nothing about the exhibition product has
regressed.

**Assumptions.** One full-time engineer plus agent assistance; client available two hours a
week; the exhibition product stays live throughout; every change is behind a per-org feature
flag and every migration is additive-nullable.

### Day 0 — paperwork, before any code

Fire these on the first morning; they all have external latency:

- Meta Business verification + Coexistence eligibility check for the company number (B1–B4).
- GST e-invoice JSON harvest for the last six months (C9) — **the window is closing daily**.
- Tally environment confirmation (C1–C5) and a 24-month export to develop against (C8).
- Price lists, item count, quotation numbering (D1–D3).
- Udyam certificate (F1).

### Weeks 1–2 — make a customer exist without an exhibition

| # | Work | Definition of done |
|---|---|---|
| 1 | Migration 0002: `event_id` nullable, `lead.source`, `lead.account_id`, `accounts`, `account_aliases`, `contacts`, `contact_channels`; org-scope `leads_client_id_idx` | Migration applied to a preview D1, rolled back cleanly once, then applied to production with approval |
| 2 | Null-branch every `eventId` read in `src/lib/leads/*`, `src/lib/desk/*`, `/api/report/day`, `/api/stats/today` | Existing tests green; a CSV export diff before/after is empty |
| 3 | E.164 normalisation at every phone boundary; back-fill `contact_channels` from existing `leads.primary_phone` | `+91XXXXXXXXXX`, `0XXXXXXXXXX` and bare 10-digit resolve to one channel row |
| 4 | Field-visit capture: the existing photo+voice flow with an account picker instead of an event, `source = FIELD_VISIT`, offline queue unchanged | A rep records a visit from a car park with no signal and it lands when he reaches the highway |

**Named outcome:** the field rep logs a customer visit that has nothing to do with an exhibition.

### Weeks 3–4 — the relay, and the design foundation in parallel

| # | Work | Definition of done |
|---|---|---|
| 5 | Relay agent v0: Ledgers, Stock Summary, Day Book (incremental by `SVFROMDATE`), Bills Outstanding. Outbound HTTPS push, org token, dedupe on voucher GUID, `relay_runs` watermark | 24 months of the client's real invoices in D1; a re-run inserts zero duplicate rows |
| 6 | Migration 0003 (Tally mirror tables) + the **as-of stamp rendered everywhere**, plus a stale-relay banner at > 6 h | No Tally-derived number appears anywhere as a bare figure |
| 7 | Identity resolution: GSTIN exact → PAN prefix → normalised name+phone → human review queue reusing the existing merge machinery in `/api/leads/[id]/merge` | The owner reviews the merge queue once and agrees the resulting account count |
| 8 | **Design character pass** (parallel track): swap IBM Plex Sans → Instrument Sans; `.figure` weight 500→400, tracking −0.015em→−0.008em, `font-variation-settings: 'opsz' 20`; three easing tokens with asymmetric hover (0 ms in / 120 ms out); fixed 40 px table rows, right-aligned numeric headers, sticky header, reserved state gutter; `formatINR()` + `<Figure>` with lakh/crore grouping and en-dash zeros | The owner sees ₹12.46 L, not ₹1,245,678.00, on every screen; one hero figure per screen, not six |

**Named outcome:** the accountant stops being asked to export anything.

### Weeks 5–7 — the coordinator desk (the give-back)

| # | Work | Definition of done |
|---|---|---|
| 9 | Role expansion to `field / coordinator / accounts / stores / service / owner` with per-role screen manifests; no seat concept anywhere | Four new people log in; the storekeeper does not get a login |
| 10 | **One-Answer Lookup**: party or item → last rate given (with date and invoice), stock on hand, open orders, outstanding, credit-hold flag, last dispatch | The coordinator answers "kab aayega" and "rate kya tha" without opening Tally, 20+ times a day by day 10 |
| 11 | Account page: one timeline (exhibition leads, field visits, invoices, receipts) with source and as-of on every row | The owner opens an account and sees a complete history in one screen |
| 12 | **Rate memory guard**: warn before quoting below the last rate given to that party for that item | The guard fires once on a real quote and the coordinator changes the number |

**Named outcome:** the coordinator's Tally window is closed for a working day. *This is the
single most important milestone in the ninety days* — it is the moment the software starts
subtracting work rather than adding it, and it is what buys the right to ask anyone else to
capture anything.

### Weeks 8–9 — WhatsApp

| # | Work | Definition of done |
|---|---|---|
| 13 | R2 bucket + Queue binding; webhook = validate → persist raw → enqueue → 200 | A webhook handler p99 under 200 ms |
| 14 | Migration 0005 (`interactions`, `interaction_assets`, `interaction_texts` + FTS5, `extractions`, `consents`) and **dual-write** exhibition captures into `interactions` without touching `lead_assets` | Exhibition leads appear on the account timeline; the exhibition product is unchanged |
| 15 | Coexistence onboarding + history sync + `smb_message_echoes` + `smb_app_state_sync`; threading by normalised number; unresolved queue as a first-class screen | Six months of real chats threaded to accounts; unknown numbers queue instead of guessing |
| 16 | Forward inbox: anyone forwards a message, voice note or PO photo to a CardDesk number and it threads | A rep's personal-number conversation reaches the account in two taps |

**Named outcome:** the owner's WhatsApp knowledge stops living only on his phone, and he changed
nothing about how he uses WhatsApp.

### Weeks 10–11 — promises and collections

| # | Work | Definition of done |
|---|---|---|
| 17 | **Promise ledger**: extraction proposes `(party, obligation, date)` with a verbatim span; one tap confirms; due-date arithmetic and overdue detection are deterministic; kept/broken resolved against Tally dispatch and receipt dates | A promise made on Tuesday is on the coordinator's screen Wednesday, with audio |
| 18 | **Collection file**: bill-wise ageing with the correct clock-start per account, PO evidence, POD, the accounts contact, promise-to-pay, dispute history, and an approval-gated reminder draft in the right language | The receivables clerk works a day's chasing from CardDesk without phoning a salesman |
| 19 | 43B(h) computation **only if F1 says micro/small** | Either the line is exact, or it does not exist |

**Named outcome:** the receivables clerk stops maintaining her own Excel.

### Weeks 12–13 — the owner, and the measuring instrument

| # | Work | Definition of done |
|---|---|---|
| 20 | **Owner's morning line**: one WhatsApp utility template or one mobile screen at 07:15 — yesterday's dispatch value, cash collected, top five overdue, orders won/lost, one anomaly — every number tapping through to vouchers, and an explicit "relay has not run" state instead of yesterday's number | The owner reads it before reaching the factory, five days running |
| 21 | `recommendations` ledger with frozen facts bundles, one-tap `Acted / Not now / Already handled / This is wrong`, random 20% holdback set at generation | Every surfaced suggestion is a row; dismissal is one tap and never shown per person |
| 22 | **Numeric guard**: extract every numeral from model output and block the response unless each appears in the facts bundle (allowing `1840000`, `18,40,000`, `18.4 L`); log blocked generations; fall back to deterministic template rendering | The guard fires in a test and the block is visible in an audit table |
| 23 | Retention v1: R2 lifecycle for audio, retention class per artefact, pin table for anything attached to a live order or dispute, an erasure path | A deletion request can be executed by a named person in one action |

**Named outcome:** the owner has a daily habit, and the platform can be asked at month nine
whether it is making money.

### Explicitly NOT in the first ninety days

Call recording (procurement only) · the inventory analyst · reorder points · quote/OA/PI
document generation (lookup and rate memory first; document generation is Phase 4) · Tally
write-back · IRN or e-way bill generation · dealer analytics · the service module · incentive
screens · any owner dashboard beyond the morning line · any configuration or settings builder.

Each of these is genuinely valuable. None of them makes a person open the app on an ordinary
Tuesday, which is the only thing the ninety days is for.

### The ninety-day test

On a Tuesday in November with no exhibition running:

1. The field rep opened a Gate Card before a visit and recorded a debrief after one.
2. The coordinator answered at least ten questions from Lookup and did not open Tally.
3. The receivables clerk worked her chasing list from the Collection File.
4. The owner read the morning line before 08:00.
5. A promise made in a WhatsApp voice note was acted on by someone who was not in that
   conversation.
6. The exhibition capture flow, day report and CSV export behave exactly as they did on day 0.

Fewer than five of six is a failed quarter, and the correct response is to fix adoption friction,
not to add the next module.

---

## 6. Ongoing operational obligations this platform creates

Every one of these is a recurring cost of ownership created the day the corresponding feature
ships. Assign an owner and a cadence, or they will be discovered as incidents.

| Obligation | Cadence | Trigger / threshold | Owner |
|---|---|---|---|
| **Relay heartbeat** — Tally box up, poll succeeding, watermark advancing | Continuous | Alert at 6 h silence; UI staleness banner is automatic and independent of the alert | Engineer |
| **D1 quota** — row reads and writes against plan limits; the 10 GB ceiling; 2 MB per-row cap | Weekly | Alert at 70% of any limit | Engineer |
| **D1 backup caveat** — a database containing FTS5 virtual tables **cannot be exported**. The backup path must drop and recreate the FTS table | Every backup | This will silently break the first backup if not handled | Engineer |
| **R2 / KV storage** — audio and media growth vs retention policy | Monthly | Report GB and rupees; KV media still has no TTL today (`PROJECT_STATUS.md`) and that is a known open liability | Engineer |
| **Gemini spend and model pinning** — tokens per feature, tier per task, model id changes | Weekly spend, per-release pinning | `GEMINI_MODEL_ID` / fallback are in `wrangler.jsonc`; a silent model change alters extraction behaviour and must be treated as a release | Engineer |
| **WhatsApp template spend and number quality rating** | Weekly | Rating drop is an incident — it damages transactional delivery. Re-verify the cost model before the 1 Oct 2026 billing change | Engineer + owner |
| **Consent register and retention deletion job** — that it actually deletes, and that pinned items are exempt | Nightly job, monthly audit | DPDP penalties commence 13 Nov 2026; full compliance ~13 May 2027 | Named client contact + engineer |
| **Erasure requests** | On demand, ≤ statutory window | A named person can execute it in one action and produce a record | Named client contact |
| **Unresolved-number queue depth** | Daily | A growing queue means threading is failing; it should trend to near-zero after the first fortnight | Coordinator |
| **Extraction proposal backlog** — proposed facts awaiting one human tap | Daily | If proposals accumulate unconfirmed, the promise ledger and the order desk are quietly running on stale data | Coordinator |
| **Correction review** — what the model keeps getting wrong; feed the last N corrections back as few-shot examples; keep the "Learned from you" list individually removable | Weekly | A correction that does not change future behaviour is a bug report, and users stop correcting by the third repeat | Engineer |
| **Numeral/unit regression suite** on real transcripts | Every ASR or prompt change | Any failure blocks release. This is the guard that keeps money numbers honest | Engineer |
| **Numeric-guard block log** — model outputs blocked for inventing a numeral | Weekly | A rising rate means a prompt or a facts bundle regressed | Engineer |
| **Recommendation precision + holdback comparison** | Quarterly | At ~300 alerts/quarter with a 20% holdback, no credible claim before two to three quarters — say so rather than reporting a number early | Engineer + owner |
| **Tally version drift** | Per Tally upgrade | XML tag structures shift between versions with no compatibility notes; a parse returning zero rows where the last run returned many must fail loudly and retain the raw XML | Engineer |
| **Stock confidence and cycle counts** (from Phase 6) | A monthly / B quarterly / C annually | Per-godown accuracy trend; a low-confidence SKU downgrades its own recommendation | Storekeeper |
| **Calendar suppression list** | Annually, each January | GSTR-1 on the 11th, GSTR-3B on the 20th, March close, Diwali/Ganesh Chaturthi shutdowns, monsoon logistics | Coordinator |
| **Exhibition readiness** | Before each show | Free-tier quota headroom, offline queue drain test, and a fresh baseline of the regression contract in Appendix C | Engineer |

---

## Appendix A — Terminology, used exactly

| Term | Means |
|---|---|
| **relay** | The outbound-polling Windows service on the client's Tally box. Networking and parsing, no intelligence, no model. |
| **mirror** | Read-only Tally-derived rows in D1. Always carry `source_system` + `fetched_at`. Never authoritative for accounting. |
| **extraction** | A model-proposed `(field, value, evidence_span, confidence)` row awaiting one human tap. Never a committed fact. |
| **analyst** | A deterministic SQL aggregate plus a narration prompt bound by the numeric guard. Not an agent, not a model with a database. |
| **recommendation** | A ledger row with frozen inputs, an action, a computed two-sided downside, and an outcome join at +60 days. |
| **provenance class** | `MEASURED` (read from a voucher or record) · `DERIVED` (deterministic arithmetic, formula id stored) · `ESTIMATED` (statistical, with interval and method) · `ASSUMED` (owner-set policy input, editable in place). Every displayed figure carries one. |

Do not call deterministic Python or TypeScript an AI agent, and do not call an extraction a fact.

---

## Appendix B — Standing product rules (violating these is a defect, not a preference)

1. No number a user sees may originate from a model. Build a facts bundle, generate, then
   extract every numeral from the output and block on any numeral absent from the bundle.
2. Raw evidence — photo, audio, verbatim transcript, original message — is immutable. Extraction
   is a separate, versioned, attributable layer. A model may never edit a transcript.
3. Show each person their own words. The verbatim mixed-language transcript sits above any
   English translation; never replace it.
4. No required fields, with exactly one exception: the lost reason at the transition to LOST.
5. No leaderboards, no activity counts, no CRM-hygiene scores, no manager map of rep locations.
   Rank on outcomes (orders, collections, promises kept) or do not rank.
6. Never make voice capture a KPI. The moment it is counted, it becomes five-second empty notes.
7. Nothing sends without per-message approval. No bulk-approve shortcut.
8. No seat concept, no feature gating, no artificial limits. The only ceilings are Cloudflare and
   Gemini costs, managed by retention and model-tier policy.
9. No generic configuration layer, custom-object builder or form designer. Bespoke means the
   config screen is a git commit. In-app config stays at named lists, weights and thresholds.
10. Never hard-delete. Archive with a restore view.
11. Nothing moves under the pointer. New records announce themselves with a sticky pill.
12. Do not answer a new manager question by adding a field to the field rep's screen. Answer it by
    inference over captured evidence, or by asking a desk role.
13. Do not build a backend module without the screen a human reaches it through.

---

## Appendix C — Exhibition regression contract

Re-verify all of this before every production deploy from Week 1 onwards. Snapshot the outputs
once, on day 0, and diff against the snapshot.

| Invariant | Check |
|---|---|
| Collect Mode capture works offline and drains | `tests/capture-reliability.test.ts`, `tests/storage-reliability.test.ts`; plus one manual airplane-mode capture |
| Existing exhibition leads render identically | CSV export diff vs the day-0 snapshot is empty |
| Day report and today's stats unchanged for event-scoped data | `tests/desk-day-brief.test.ts`, `tests/desk-dashboard-views.test.ts` |
| Auth and tenant isolation | `tests/middleware-auth.test.ts`, `tests/security-soft-hardening.test.ts`, `tests/worker-boundaries.test.ts` |
| Model config and fallback behaviour | `tests/model-config.test.ts` |
| Intent classification and written-note handling | `tests/sales-intent-and-written-notes.test.ts` |
| Media ownership and MIME handling | `tests/media-mime.test.ts`, `tests/storage-contract.test.ts` |
| Collect Mode tap targets ≥ 64 px | Visual check; the density control never applies to Collect Mode |

Migration rules for the whole roadmap: **additive and nullable only**; a rollback script for
every migration; a backfill decision recorded in `docs/PROJECT_LOG.md`; explicit user approval
before remote D1 application; every new surface behind a per-org feature flag so the exhibition
org can be left untouched while a new module is proven.

---

## Appendix D — What this roadmap deliberately does not do, and why

| Not doing | Reason |
|---|---|
| A chat assistant as the primary AI surface | Agentforce sits at ~8% production deployment among eligible customers. A sidebar demands the user know what to ask, trust the answer, and act — three failure points. AI goes at capture, at prioritisation, and at drafting, where nobody composes a prompt. `/ask` stays as a secondary surface for the owner. |
| Gong-style call scorecards (talk ratio, monologue length, patience) | Calibrated on 30–45 minute US SaaS discovery calls. This client's modal call is a four-minute reorder where the correct rep behaviour is to say almost nothing. A confirmation checklist (was quantity, rate and date read back?) transfers; the ratios do not. |
| Deal-risk scoring with stages, champions and close dates | There is no champion and no close date in a repeat-order industrial business. The transferable mechanic is engagement decay against each account's own rhythm. |
| Sentiment as a headline number | Most demo-friendly, least actionable output in the category; degrades badly on code-switched speech; one wrong "negative" badge on a valued customer costs more credibility than the feature earns. Report counted, clickable events instead. |
| Batch/expiry tracking as a build | Narrow for most of this catalogue — but `batch_no` and `expiry_on` ship as nullable columns in migration 0003 so enabling it later is config, not a migration on live tenant data. |
| Full ATP/CTP or MRP | The 80% fix — stock on hand, quantity committed, and the median actual lead time for the last three shipments of this item to this party — is deterministic, cheap, and changes behaviour more than a capacity engine nobody maintains. |
