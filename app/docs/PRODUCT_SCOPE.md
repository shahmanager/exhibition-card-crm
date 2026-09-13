> **BOP MODULE RESEARCH — NOT THE VANTAGE PLATFORM BOUNDARY.**
> The single-client/bespoke mission in this document was superseded on 2026-08-29 by
> `AGENTS.md` and ADR-006. Preserve the verified BOP personas, workflows and domain
> findings as inputs to an installable BOP pack. Do not promote them into shared Vantage
> defaults or use this document to reject a configurable platform or Twenty foundation.
>
> **UNRECONCILED DRAFT — read `PLATFORM_REVIEW.md` first.**
> This document was drafted in parallel with the other three platform documents and has
> not been reconciled with them. They disagree on Week 1 decisions (`leads.event_id`,
> the name of the central entity, channel uniqueness, the role vocabulary, and whether
> Cloudflare Queues is used). Do not implement from this document alone.

# PRODUCT_SCOPE.md — CardDesk as a platform

**Status:** BOP/domain research. Its platform-level scope is superseded by ADR-006.
**Audience:** an engineer or agent implementing without further conversation.
**Last written:** 2026-08-27.

Where a judgement call is made, the reasoning is on one line marked *Why.* Overturn it deliberately, not by accident.

---

## 1. What CardDesk is

CardDesk is bespoke operations software for one Mumbai-region industrial SME (₹25–75 Cr turnover): a single multi-tenant-capable codebase deployed for one client, whose job is to capture what actually happened in the business as immutable evidence — a photograph, a spoken sentence, a WhatsApp thread, a phone call — resolve that evidence to a customer, a product and a document, reconcile it against Tally, and then compute, deterministically, the small number of things the owner and his staff need to do today. Models sit at exactly three moments: capture (extract, transcribe, classify), prioritisation (say *why this one, today*, citing stored facts), and drafting (compose an approval-gated message). Everything a user sees as a number is produced by SQL over stored rows and is reproducible with every model offline.

### What CardDesk is not

| Not | Because |
|---|---|
| A CRM sold to many customers | No per-seat meter, no configurability surface, no migration path. The configuration screen is a git commit. |
| A Zoho/Salesforce competitor on features | It competes on being shaped to one operation. Feature parity is not the goal and pursuing it destroys the only advantage. |
| An accounting system | Tally is authoritative for money. CardDesk mirrors it read-only, stamps every figure `as of`, and (later, narrowly) writes only human-committed vouchers. |
| A WhatsApp broadcast tool | Ingestion and threading are the product. Outbound is metered, approval-gated, per-message. |
| A field-force tracker | No GPS beat map, no geo-fenced attendance, no activity leaderboard. See §7. |
| A chat assistant with a CRM attached | The assistant is a secondary surface. Value lives in embedded moments, not in a prompt box. |
| A warehouse management system | No bins, no pick paths. Tally holds the ledger; CardDesk holds the demand truth above it. |
| A general workflow/form builder | No custom objects, no field designer, no configurable pipeline. That is the consultant-dependency trap. |
| An ERP | No MRP, no capacity planning, no production scheduling. |

---

## 2. Platform invariants

These bind every feature in §6. A feature that violates one is not in scope regardless of value.

| # | Invariant | Enforcement mechanism (code, not policy) |
|---|---|---|
| I1 | **No user-visible number originates from a model.** | Build a typed *facts bundle* (JSON) deterministically; generate narration; then extract every numeral from model output and assert each appears in the bundle, allowing Indian formatted variants (`1840000`, `18,40,000`, `18.4L`). Unmatched numeral → block the response, log `{bundleHash, blockedNumerals}`, fall back to a deterministic template. ~80 lines; testable. |
| I2 | **Raw evidence is immutable.** | Photo, audio, verbatim transcript, original message body are write-once. Extractions live in a separate, versioned, attributable layer with `sourceEvidenceId`. No update path exists on evidence rows. |
| I3 | **Outbound is approval-gated, per message.** | A send requires an approval record naming the exact rendered body and recipient. No bulk-approve. Draft ≠ permission. |
| I4 | **Everyone-seat.** | No licence, seat, or user-count abstraction anywhere in the schema — not even "for later". Roles are scopes, and adding a user has zero marginal cost. |
| I5 | **Every quantity crossing a system boundary carries a unit.** | `{value, uqc, conversionToBase}`. GST's Unique Quantity Codes (NOS/PCS/KGS/MTR/BOX/SET…) are the canonical vocabulary. A null unit is never coerced; it goes to a confirmation queue. |
| I6 | **Every externally-sourced figure carries `sourceSystem` + `asOf`.** | Tally-derived numbers render as "Tally: 40, as of 06:10 today", never bare. |
| I7 | **Insufficient data is a typed return value.** | `{status: 'INSUFFICIENT_DATA', failedInput, currentValue, threshold, remedy, etaWhenSatisfied}` — never a blank card, a dash, or a zero. |
| I8 | **Personal data capture requires a consent artefact and a retention clock that actually deletes.** | Per-contact consent state; per-call processing flag; R2 lifecycle rules; pinning for live disputes; erasure audit log. DPDP penalties commence 13 Nov 2026 — inside this build's horizon. |
| I9 | **No mandatory fields on a field-capture surface.** | Exactly one exception, stated in §6 M11: a closed-list lost-reason at the LOST transition, because it is a desk action and it is the only measurement of stockout cost that exists. |
| I10 | **Nothing moves under the cursor.** | Arrivals announce with a sticky pill; the user chooses when the list changes. Mutations are optimistic with real undo in a persistent status ledger, not stacked toasts. |

---

## 3. The people it serves

Everyone in the client's business gets a login (I4). Screens are role-scoped manifests, not permission matrices.

### 3.1 Vinod — owner / MD
Promoter, 50s, engineer by training. Checks the business twice daily on a phone: ~7–9am before reaching the factory and ~6–7pm. Personally releases dispatch on credit-exceeded accounts and approves discounts beyond a threshold, usually with a one-word WhatsApp reply. Holds in his head: who actually pays vs who promises, who really decides at each account, why each rate was given, which dealer is quietly selling a competitor.
**Will not tolerate:** typing anything longer than a sentence; opening a web dashboard as a daily habit; a number that disagrees with Tally and cannot explain why; being told something he already knows; a confidently wrong figure he then repeats in front of a customer.
**Reciprocity test:** the morning message must contain at least one fact he did not already have.

### 3.2 Sunil — field salesperson
20 years of relationships, rides between Mumbai and MIDC estates (Taloja, Ambernath, Bhiwandi, Vasai). Three contexts: *in the car* (hands busy, wants audio in and audio out), *at the gate* (5–15 min in the security queue, one hand free, no signal in the basement), *in the car park after the meeting* (~90 seconds — the only real capture window, and it is voice-shaped).
**Will not tolerate:** typing; a screen that needs network at the gate; being tracked; being ranked on activity counts; a system that takes information and returns nothing; his own Marathi sentence played back to him rewritten in English.
**Reciprocity test:** the app must open with something he would otherwise have phoned the office for.

### 3.3 Prachi — inside sales / order desk
Sits at a keyboard with stable network. Receives orders as WhatsApp text, voice notes, photographed handwritten chits, and PDFs, and re-keys them into Tally. Performs the same closed set of lookups dozens of times a day: last rate for this party+item, stock on hand, outstanding and credit hold, where the last dispatch is, what we quoted in March. Prepares quotations, chases the PO, raises the OA and PI, chases accounts, production and the transporter, then chases payment. **She is the hub and holds the true state of every open order — usually in one Excel file plus WhatsApp.**
**Will not tolerate:** entering the same fact twice; a system slower than opening Tally; losing her Excel's at-a-glance completeness.
**Note:** typing is acceptable here. *Why:* this is the only role where software unambiguously subtracts work, so it can carry the richest UI without an adoption fight — and it is 2–4 people, so rollout is a conversation, not a change programme.

### 3.4 Mahesh — service / field engineer
Walks into plants with a toolbag. Needs to know before entering: machine serial and model, install date, warranty/AMC expiry, last three complaints and what was actually done, spares consumed, whether the party is on credit hold, gate-pass/PPE requirements, and the contact's mobile because reception will not call anyone. Afterwards records parts consumed and photographs the machine. **Walks past the competitor's machine on the next line and hears "we're adding a second shift."**
**Will not tolerate:** a form; a paper job card re-entered a week later; arriving without the spare that was obviously going to be needed.

### 3.5 Anjali — accounts / receivables
Chasing is 80% archaeology. Invoices go unpaid for informational reasons: missing or mismatched PO number, wrong GSTIN or entity name, no proof of delivery, short shipment, a discount the salesman promised verbally, a credit period he extended verbally. Also needs to know who *releases* payment — usually someone in the buyer's accounts team, not the buyer sales talks to. Locked up on the 11th (GSTR-1) and the 20th (GSTR-3B).
**Will not tolerate:** a receivables figure that disagrees with Tally; being told to call a customer without knowing what was agreed; a system that cannot show her the PO.

### 3.6 Sawant — warehouse / dispatch
Needs six facts sales rarely supplies: exact item and grade; packing and marking instructions (industrial buyers reject on marking alone); an address a truck can find plus the consignee's mobile for the driver; whether part-shipment is allowed; GSTIN and e-way bill details; and the real promised date with the name of who promised it.
**Will not tolerate:** a login he uses twice a day. *Why:* he interacts through WhatsApp forward/reply and a three-button screen only — anything heavier will not be used.

### 3.7 Ramesh — exhibition collector
Works the stand, 60 seconds of training on the morning of the event, standing in a noisy hall with a visitor waiting.
**Will not tolerate:** typing; a spinner; more than three taps; any screen he has to navigate back from.
**Already served.** This is the live product (§5 G1) and its interaction bar — one photo plus one spoken line — is the bar for every capture surface added afterwards.

---

## 4. Product thesis — why bespoke beats configuring Zoho

Each advantage is stated as a structural property, then tied to a feature that is *only* possible because of it. Advantages not tied to a feature are marketing and are excluded.

| # | Structural property | Why competitors cannot match it | Feature it unlocks |
|---|---|---|---|
| T1 | **No seat meter.** Marginal cost of user #21 on Cloudflare is ~zero. | Zoho Enterprise for 21 staff ≈ ₹50k/month; the vendor's revenue *is* the seat. So the client buys 8 seats and the warehouse, accounts and service people — who hold the facts — are never in the system. | **Everyone-seat role screens** (M1/M16/M17): the storekeeper's three buttons, the technician's job capture, the clerk's overdue list. |
| T2 | **Evidence is captured at source and is immutable.** | Gong/Clari exist as separate purchases precisely because the CRM cannot see its own subject matter; they observe a process that happens elsewhere. Here the call and the WhatsApp thread *are* the order. | **Said-vs-stage reconciliation** and the **promise ledger** (M9): a spoken commitment becomes a checkable record against actual dispatch and actual receipt. Nobody else has the system of record to check against. |
| T3 | **One schema holds leads, conversations, orders, SKUs and stock.** | Salesforce needs Manufacturing Cloud + ERP integration; Zoho needs Inventory alongside CRM. The join is a project, so at SME scale it is stale, partial or absent. | **Customer analyst** and **inventory analyst** (M12/M13): share-of-wallet gaps, reorder timing and dead stock become plain SQL. Also the **enquiry-gated dead-stock test** — no inventory system can ever see an open enquiry. |
| T4 | **Hardcoded to this client's reality.** | A product serving 150,000 businesses must ship a configuration surface, and configuring it is a paid profession (implementation commonly 1.5–3× licence). | **Their actual stages, their product hierarchy, their approval chain, their reason codes** — and the Gate Card that says "ask for Sawant in stores". A settings screen here is a regression. |
| T5 | **CardDesk sees demand before it becomes an invoice.** | An inventory system sees demand only at invoicing. CardDesk holds the enquiry, the quantity spoken aloud, and the quote that lost with a reason. | **Measured stockout cost** (M11/M13): Σ(qty × margin) over lost reasons `NOT_IN_STOCK` and `LEAD_TIME_TOO_LONG`, feeding the newsvendor critical ratio. Textbooks wave at this input; no SME can supply it; CardDesk measures it. |
| T6 | **The mobile surface is primary, not a port.** | Big-CRM mobile is a desktop object model on a small screen, which is why field reps keep shadow spreadsheets. | **Offline pre-cached Gate Card** and the **90-second voice debrief** — reads and writes both work with no network, with a visible `as of` stamp. |
| T7 | **Corrections can change future behaviour visibly.** | A horizontal vendor's model is shared; your correction cannot be a standing instruction for your org alone. | **"Learned from you"** panel (M2): human corrections become few-shot examples for that org's next extraction, listed in plain language and individually removable. |
| T8 | **No upsell lever, therefore nothing is gated.** | Duplicate management behind a Pro plan; contact-tier pricing as a "tax on success". | Unlimited users, pipelines, contacts, stored evidence. The only ceilings are real: D1 rows, R2 bytes, model tokens — managed by retention and model-tier policy, not by product limits. |

---

## 5. Goals

Each goal states an outcome as something a **named person can do**, acceptance criteria that are checkable by a human at a screen, and explicit non-goals. "Done" requires all three of: tests pass · a human reaches it in a browser and watches it change something · it survives a demo to a sceptical owner.

---

### G1 — Exhibition and everyday capture (LIVE for exhibitions; extension planned)

**Outcome:** *Ramesh* photographs a visiting card, speaks one line, and a complete lead record exists — with zero typing, in under 15 seconds, on no network. **And:** *Sunil* does the same thing in a car park after a customer visit, and *Mahesh* does it after a service job, against an existing customer rather than a new lead.

**Acceptance**
- A collector handed the phone with no training captures their first lead in under 30 seconds.
- 300 leads across one exhibition day, zero lost captures, verified against the IndexedDB queue count.
- A field debrief spoken in mixed Marathi/Hindi/English attaches to the correct existing customer, extracts next step and date, and flags any commitment made — with the verbatim mixed-language transcript preserved beside the English normalisation.
- Every extracted field is correctable in one tap and shows its source evidence on hover.
- No extracted quantity, price or date is committed anywhere without a confirming tap.

**Non-goals:** product dropdowns in the capture flow (resolution happens later at the desk); mandatory anything; a capture KPI; native apps.

---

### G2 — CRM core: a customer graph, not an event-scoped lead list

**Outcome:** *Prachi* opens one customer and sees one history, regardless of which of that customer's eight phone numbers the message arrived on or which of the four Tally ledger names the accountant used.

**Blocking structural fact:** `leads.eventId` is `notNull` and references `events`. The schema therefore *cannot represent a customer who was never met at an exhibition*. Every goal below is blocked on fixing this.

**Acceptance**
- `customers`, `contacts`, `phone_numbers`, `sites`, `machines` exist; a lead is a *source of* a customer, not the customer itself.
- Number → person → account resolves many-to-one at each hop; all numbers normalised to E.164 at the boundary (`+91XXXXXXXXXX`, `0XXXXXXXXXX` and bare 10-digit must not become three customers).
- GSTIN exact match, then PAN prefix (GSTIN chars 3–12) for branches of one legal entity, then normalised-name + phone. Ambiguous pairs go to a review queue; a human confirms; the mapping persists permanently.
- An **Unresolved** queue is a first-class screen, not an error log. At an exhibition it will be the busiest screen in the product.
- The domain is modelled as customers · sites · machines · conversations · promises · orders · dispatches · invoices. **Not** Account/Contact/Opportunity/Task.

**Non-goals:** custom objects; a configurable pipeline; importing a Salesforce object model.

---

### G3 — Sales spine: Tally reconciliation

**Outcome:** *Anjali* puts CardDesk and Tally side by side and they agree, because CardDesk defines *won* as the existence of a Tally sales voucher, not as a dropdown a salesperson picked.

**Architecture, non-negotiable:** Tally is a Windows process on the client's LAN exposing XML-over-HTTP on port 9000. A Cloudflare Worker cannot dial into it. The only viable shape is a small Windows service on the Tally box that polls locally and pushes outbound over HTTPS with an org token. No inbound path, no port forward, no static IP.

**Acceptance**
- Party ledgers (with GSTIN, credit period, credit limit), stock items with UQC and godown quantities, sales/purchase/receipt/credit-note vouchers with line detail (`STOCKITEMNAME`, `BILLEDQTY`, `RATE`, `AMOUNT`), and bill-wise outstandings with due dates land in D1.
- Receipt vouchers' `BILLALLOCATIONS` are preserved, because that is what makes per-party median days-to-pay and actual-vs-promised lead time computable.
- Incremental pulls by `SVFROMDATE` watermark; dedupe on Tally voucher GUID + line index.
- Every Tally-derived figure renders with `as of`. If the poller has not run, the screen says so rather than showing yesterday's number as today's.
- A GST e-invoice JSON importer exists as the no-install path and as a cross-check. *Why:* the IRP's accessibility window is six months from IRN generation — history not harvested now is permanently gone, and it gets line-level data on the screen before anyone installs software on the client's machine.

**Non-goals in v1:** writing to Tally. *Why:* the moment CardDesk can create a voucher it becomes accountable for the client's books and the accountant becomes an adversary — for a capability nobody asked for. Revisit only after the read path has run clean for a quarter.
**Also non-goals:** ODBC (deprecated from TallyPrime 4.0); treating Tally as live for order status (vouchers are entered in batches before the 11th, so it lags by up to a week).

---

### G4 — WhatsApp desk

**Outcome:** *Prachi* sees a customer's order, payment screenshot, dispatch photo and complaint threaded on that customer's timeline, and replies from inside CardDesk — and *Vinod* keeps using WhatsApp exactly as he does now.

**Acceptance**
- Onboarding uses **Coexistence** (Embedded Signup, 5–15 min; ~4–6 hr background sync of up to six months of 1:1 history + contacts), with `smb_message_echoes`, `smb_app_state_sync` and `history` webhooks subscribed. The owner's Business App keeps working on the same number.
- Ingestion is idempotent on message id; media stored immutably; matching by sender phone is exact, and unknown numbers go to the Unresolved queue rather than being guessed.
- Outbound defaults to the free/cheap path: free-form service replies inside the customer-initiated 24-hour window, then utility templates. Marketing templates are ~7.5× utility in India (≈₹0.86 vs ≈₹0.12) and degrade the number's quality rating.
- Per-message approval, showing exactly what will go out and to whom.
- The client is told plainly, in writing, what is **not** captured: conversations on salespeople's personal numbers.

**Non-goals:** onboarding a salesperson's personal number to the API (it permanently disables the consumer app on that number and there is no history backfill); auto-reply; broadcast/marketing campaigns.
**Judgement:** personal-number conversations are captured by *forwarding* into a CardDesk number — a two-tap gesture reps already perform dozens of times a day.

---

### G5 — Conversation intelligence (phone calls)

**Outcome:** *Vinod* settles a dispute about what was agreed by opening one page with playable audio and original-language text, and *Sunil* gets his order form pre-filled from the call he just had.

**Architecture, non-negotiable:** Google banned Accessibility-API call recording from the Play Store in May 2022; only a device's preloaded dialer can record, and iOS is closed. Capture is via Indian cloud telephony (Exotel / MyOperator / Ozonetel / Knowlarity / Tata) with a virtual number bridging to the rep's mobile. The telephony leg is also where the consent announcement plays, which is the point, not a workaround.

**Acceptance**
- Every recording carries a consent artefact: which announcement version played, in which language, at what second. An opted-out contact routes on a non-recording trunk — never recorded-then-deleted.
- A rep-controlled **"personal — do not process"** toggle exists per call. *Why:* a system that silently hoovers up a salesperson's calls is the surveillance failure mode in its purest form and will be sabotaged internally long before a regulator looks at it.
- Transcription produces a diarised, timestamped verbatim transcript in the original code-mixed language, with translation rendered alongside and clearly labelled — never replacing it.
- A named Indian numeral and trade-unit lexicon (`dedh` 1.5, `dhai` 2.5, `sava` +0.25, `paune` −0.25, lakh/crore scaling, `nag`/`peti`/`bora`/quintal) is implemented with a regression suite. *Why:* `paune do lakh` is 175,000; a naive pipeline emits 2 lakh, and this is exactly where ASR error lands on money.
- No numeral reaches any record without a playable audio span attached and a human tap.

**Engine choice:** Sarvam Saaras v3 for the verbatim diarised transcript with word timestamps (₹30/hr, ₹45/hr diarised; 8kHz telephony and Hinglish are its target); Gemini for reasoning over that text. *Why:* Gemini's audio path is cheaper but yields prose diarisation without reliable utterance-level segmentation or word timestamps — and evidence spans are the entire product. **Do not use Whisper:** ~1% of segments carry wholly fabricated phrases, triggered by silence, and phone calls are full of silence.
**Cost sanity:** 60 calls/day × 7 min ≈ 7 hr/day ≈ ₹8,000/month fully diarised. Cost is not a design constraint here; do not summarise-and-discard to save it.

**Non-goals:** talk-ratio, monologue length, "patience", interactivity scores, or any Gong scorecard (calibrated on 30–45 min US SaaS discovery calls; this client's modal call is a 4-minute reorder where the correct rep behaviour is to say almost nothing); sentiment as a headline; call scoring before calls can be correlated to outcomes; any leaderboard.

---

### G6 — Quotation and order management (the document chain)

**Outcome:** *Prachi* turns an enquiry into a numbered quotation in two minutes, an accepted quotation into an Order Acknowledgement the customer confirms on WhatsApp, and that OA into a Proforma Invoice with one click — with revisions tracked, not overwritten.

**Domain fact this goal exists to serve:** the real chain is eight artefacts — enquiry → quotation (with revisions) → negotiation → order (formal PO or a WhatsApp "ok, go ahead") → **Order Acknowledgement** → **Proforma Invoice** → advance receipt → dispatch bundle (tax invoice + IRN, e-way bill, packing list, MTC, LR/POD). Tally reliably holds only the last three. Items 1–5 plus the follow-up between every pair of steps are CardDesk's territory. The OA is the single most important defect-prevention document and is the one most frequently skipped.

**Acceptance**
- Documents are first-class objects with their own numbers, revisions and state transitions — **not** a generic `stage` enum.
- GST computation is deterministic and correct (CGST+SGST vs IGST by state code); document numbering series per type per FY.
- An **open-order desk** shows every live order with the step it is stuck at and how many days it has been stuck: awaiting PO · awaiting advance · in production · ready but unpaid · dispatched no POD · delivered within credit · overdue.
- A **spec-diff guard** highlights every field differing from the quotation and from the customer's last shipment before the OA is sent: grade, size, rating, drawing revision, customer part number, UOM, quantity, brand. The model extracts; the diff is field comparison. **316 and 316L stay different until a human says otherwise.**
- Quotation validity expiry is an automatic, deterministic trigger for a follow-up or a formal lost-reason.

**Non-goals:** Prospecting/Qualification/Proposal/Closed-Won stages; ATP/CTP or capacity planning (the deterministic 80% — stock on hand, quantity committed on open orders, and median actual lead time for this item to this party over the last three orders — changes behaviour more than any capacity engine); treating a WhatsApp payment screenshot as payment.

---

### G7 — Promise ledger

**Outcome:** *Sawant* and *Anjali* can see every commitment anyone in sales made to a customer — delivery date, discount, extended credit period, free spare, sample — with the timestamp, the author, and the audio or message where it was made.

**Acceptance**
- A promise row is `{direction, party, obligation, value, dueDate, authorUserId, sourceEvidenceId, verbatimSpan, status}`. **A promise with no quotable verbatim span is not created.**
- The model detects and proposes; the author confirms before any clock starts.
- Kept/broken is deterministic: promised date vs actual delivery voucher date; promised credit period vs actual receipt date; promised callback vs the call log.
- Relative dates ("by Friday", "agle hafte") resolve against the utterance timestamp, and the resolution is shown before confirmation.

**Non-goals:** promises as a performance metric; auto-created promises; a promise that cannot be traced to a playable source.

---

### G8 — Receivables and collections desk

**Outcome:** *Anjali* opens an overdue bill and the file already contains the PO number, the POD photo, the person who actually releases payment, the credit period as it was actually promised, the dispute history, this party's payment behaviour, and the salesman's last conversation.

**Acceptance**
- A `paymentTerms` object carries an explicit **start event** — invoice date vs GRN date vs bill-booking date. *Why:* customers routinely argue the clock starts at material receipt or at bill booking, 10–20 days later, and a single hard-coded assumption makes every number wrong and destroys trust in the module.
- Short-payments and deductions are a first-class record type (TDS, freight, damage, rate difference, retention), so the receivable reconciles rather than merely being wrong.
- Customer debit notes are tracked against our credit notes, and the **un-credited-debit gap** is surfaced continuously instead of at the March ledger-confirmation ritual.
- Ageing, days-to-pay median, exposure and trend are computed from Tally vouchers; the model drafts the reminder in the right language and register, approval-gated.
- **Section 43B(h)** — 45-day breach date and interest at 3× the RBI bank rate — appears **only** if the client is genuinely Udyam-registered as micro or small. Gated on a verified org setting, defaulting to off. *Why:* a wrong statutory claim in a collection call is embarrassing, legally hollow, and buyers have begun steering orders away from vendors who invoke it aggressively.
- Nudges are suppressed on the 11th and the 20th and escalated in March. A follow-up list that ignores the Indian calendar looks naive to the owner in week one.

**Non-goals:** auto-sending reminders; a collections leaderboard; escalation to MSME Samadhaan from inside the product.

---

### G9 — Inventory analyst

**Outcome:** *Vinod* opens one screen on Monday, sees the parts that need ordering grouped by supplier with a quantity, the evidence behind each, the assumptions he can change in place, and what it costs him if the recommendation is wrong in either direction.

**Acceptance**
- Reorder point uses the **combined-variability** safety stock: `SS = Z × √(LT_avg·σ_D² + D_avg²·σ_LT²)`. Dropping the lead-time term understates the trigger by ~23% on a typical part and is the silent error that makes an owner stop trusting software. `σ_LT` is measured per **(product, supplier)** pair from Tally PO→GRN dates and is never pooled across suppliers or parts.
- Service level is **derived, not asked**: newsvendor critical ratio `CR = Cu/(Cu+Co)`, with `Cu` = gross margin per unit (raised where lost-reason evidence shows a stockout costs the account) and `Co` = unit cost × carrying rate × expected months of excess ÷ 12. The carrying rate is built up on screen (working capital ~11%, storage ~4%, insurance ~0.5%, obsolescence ~5%, handling ~2%), not assumed.
- Cycle service level and **fill rate** are labelled distinctly and both shown. `Fill = 1 − σ_DLT·G(k)/Q`.
- SKUs are classified by ADI (cut 1.32) and CV² of non-zero sizes (cut 0.49). **Smooth/erratic with ≥26 weeks take the parametric path; intermittent and lumpy take a bootstrap** — empirical lead-time draw, two-state Markov walk for burst clustering, empirical size draw with jitter, B=2,000 — and ROP is the empirical quantile at the critical ratio. Normal safety stock on a lumpy SKU is mathematically illegal and most of this catalogue will be lumpy.
- A **sufficiency gate** refuses honestly: with `n_pos` non-zero demand periods you cannot estimate a quantile beyond ~`1 − 1/(n_pos+1)`, so 8 demand months cannot support 95%. Returns `INSUFFICIENT_DATA` per I7.
- Every recommendation renders four blocks: **RECOMMEND** (rounded to the binding constraint — MOQ, pack multiple, price break, truckload) · **BECAUSE** (3–5 clickable measured facts) · **ASSUMING** (editable in place; the number moves) · **IF THIS IS WRONG** (two-sided rupee downside from the same bootstrap).
- ABC ranks on **gross-margin rupees or GMROI**, not revenue. Turns = COGS ÷ average inventory *at cost*. The identity `GMROI = turns × GM%/(1−GM%)` is shown so the owner can check it in his head.
- Dead stock is a three-state ladder (slow → excess → obsolete), and the obsolete test is gated on: no open enquiry lines, no quote lines in 12 months, and no same-month movement in any prior year. Headline is cash — "recover ₹18.4 L" — not a SKU count.
- Exhibition-attributed enquiries are **excluded from baseline demand** and modelled separately as a pulse with a conversion factor learned from the client's own prior events.

**Non-goals:** an EOQ screen (compute it, round to the constraint, show the rounding penalty in rupees; the cost curve is flat — 25% penalty at 2× optimum — so the constraint matters more than the formula); bin-level WMS; a seasonal index fitted on 18–24 months (use event-anchored comparison with the observation count printed next to every claim).

---

### G10 — Customer analyst (leaks, gaps, wallet)

**Outcome:** *Vinod* asks where the leaks are and gets a ranked list of named customers with the arithmetic beside each, and *Sunil* gets that list as his morning call list.

**Acceptance**
- **Account decay** replaces "deal risk": per-customer median inter-order interval and MAD, `overdue_ratio = days_since_last / median_interval`, flag at 1.5, alarm at 2.5, with the raw interval history shown as numbers the salesperson can overrule at a glance. **Customers with fewer than four orders are unscored and say so.**
- **No BG/NBD or Pareto/NBD.** They fail to converge under ~100 customers and are poorly identified when the window is short relative to inter-purchase time — which describes this client exactly.
- **No quintile RFM.** The practical floor is ~500 customers; below that quintile boundaries are noise, and they are relative, so in a shrinking year everyone still looks fine. Use absolute thresholds the owner sets ("a big account is above ₹8 lakh a year").
- **Price-band analysis:** realised unit price = `AMOUNT/BILLEDQTY` per line, P10/P50/P90 per item with ≥8 invoices in 12 months, band width `(P90−P10)/P50`. The money cut is customers in the bottom price decile who are *not* in the top volume decile. Credit notes with no corresponding inward stock movement are retrospective discounts and **must** be folded back into realised price, or the bands look tighter than they are. The recoverable figure is labelled an upper bound in the same font size as the number.
- **Basket/adjacent products:** roll SKUs to families first (400 → ~25 multiplies every cell count 10–20×). Gate at **≥25 co-occurring invoices, lift ≥1.5, and a one-sided Fisher exact test p<0.05**. A hand-authored affinity map (150–200 rows: `family_a, family_b, REQUIRES|CONSUMABLE_FOR|UPGRADE_FROM|COMPETES_WITH, typical_lag_days`) is authoritative; the miner **audits** it in both directions and presents disagreements as questions to the sales head, never corrections of him.
- **Share of wallet** from the Wallet Allocation Rule: `SOW = (1 − rank/(N_b+1)) × (2/N_b)`, from two dropdowns a field engineer can just ask. Stored with a date and the name of who said it; never allowed to silently age past a year.
- The system cannot distinguish "we never ask" from "they buy it elsewhere" and must say so, letting the salesperson mark which.

**Non-goals:** a churn score on a thin account; confident dealer/channel analytics built on primary sales only (label the blind spot); a discount-drift leaderboard by salesperson (quotes would move to WhatsApp and Excel and stop entering the system at all).

---

### G11 — Sales enablement

**Outcome:** *Sunil*, standing in a security queue with no signal, reads one card that tells him everything he needs before walking in — and afterwards speaks for 60 seconds and drives away.

**Acceptance**
- **Gate Card** is pre-cached at 6am on home wifi with a visible "as of 06:12" stamp and works fully offline: last 3 orders with the rates given, outstanding and age of the oldest bill, open quotes and whether they have expired, open complaints, outstanding promises, and who to ask for at reception.
- **Call brief** is one A4 readable in 40 seconds and printable/shareable to the rep's own WhatsApp: the numbers · the last three things this customer *actually said*, quoted with date and source · one specific ask (named product, quantity, price from the price-list table) · this customer's own past objections with what was answered and whether an order followed within 60 days · two things not to raise (the open complaint, the disputed invoice) · an explicit "what we don't know" section.
- **Objection ledger** stores `{customerId, date, objection_verbatim, category ∈ {PRICE, LEAD_TIME, QUALITY, PAYMENT_TERMS, INCUMBENT_SUPPLIER, NO_BUDGET, SPEC_MISMATCH}, sourceAssetId, response_verbatim, order_within_60d}`. Categorisation is the model's job; quotes, dates and the 60-day join are arithmetic.
- **Rate memory / quote guard:** last rate given to this party for this item, when, and by whom, with a warning before quoting below it or below the floor.
- **My Numbers:** each rep sees their own orders, collections and incentive computed live with each line of the formula displayed. *Why:* ~62% of reps keep a private commission spreadsheet; showing the formula removes its main reason to exist and buys the right to ask for capture.
- Every line carries a "this is wrong" control that files a `WRONG_DATA` record.

**Non-goals:** a teleprompter script a 15-year veteran is expected to read aloud; generic battlecards keyed on trigger phrases; any model-generated rupee figure, quantity, date or price in a brief.

---

### G12 — Financial analyst (SPECULATIVE — scoped, not committed)

**Outcome:** *Vinod* sees where cash is going, not just where revenue came from: gross margin by customer and product family after freight and discounts, working-capital cycle (DSO/DIO/DPO), and which supplier payment can slip this week.

**Acceptance (provisional)**
- Every figure traces to a Tally voucher. GMROI is the bridge metric already computed by G9, so the module starts with a headline number on day one.
- Nothing is committed until G3 has run clean for a quarter and G9/G10 are in daily use.

**Non-goals:** cash-flow forecasting; any advice framed as financial recommendation; touching the client's books.
*Why speculative:* the client named it as "in future", the inputs are entirely downstream of the sales spine, and committing to it now would pull effort from the modules that feed it.

---

## 6. Module map

| ID | Module | Owns | Depends on | Primary users | Status |
|---|---|---|---|---|---|
| M0 | **Platform core** | Orgs, users, sessions, role scopes, screen manifests, audit trail, rate limits | — | all | **partial** — auth/roles live; roles are `collector\|manager` only, needs the everyone-seat scope table |
| M1 | **Capture surfaces** | Exhibition capture, field debrief, service job capture, offline queue, media upload | M0, M2 | Ramesh, Sunil, Mahesh | **partial** — exhibition capture live; field and service surfaces planned |
| M2 | **Evidence store** | Immutable photo/audio/transcript/message rows, provenance, confidence, consent artefacts, retention classes, erasure | M0 | all (invisible) | **partial** — assets stored in KV, immutability by convention; provenance/consent/retention planned |
| M3 | **Extraction layer** | Gemini card extraction, transcription, translation, intent classification with evidence phrases, corrections + few-shot loop | M2 | invisible | **live** for cards/voice; corrections loop planned |
| M4 | **Identity & resolution** | Customers, contacts, E.164 numbers, sites, machines, GSTIN/PAN matching, Unresolved queue, merge | M0 | Prachi, managers | **partial** — lead-level duplicate detection + merge live; the customer graph does not exist |
| M5 | **Product catalogue** | Products, UQC/alternate units, confirm-once alias table, product families, HSN | M0, M4 | Prachi, Vinod | **planned** |
| M6 | **Tally relay + sales spine** | Windows relay service, Tally XML pull, GST e-invoice JSON import, invoices, invoice_lines, credit notes, receipts, stock snapshots, supplier lead times | M4, M5 | Anjali (installs once), everyone (invisible) | **planned** — highest-leverage item on the roadmap |
| M7 | **WhatsApp desk** | Coexistence onboarding, webhook ingestion, threading, media, 24-hour window state, approval-gated outbound, template registry | M2, M4 | Prachi, Sunil, Vinod | **planned** |
| M8 | **Conversation intelligence** | Cloud telephony integration, consent announcements, call records, Sarvam transcription/diarisation, numeral lexicon, FTS5 index, tracker ledger | M2, M4 | Vinod, Prachi, managers | **planned** |
| M9 | **Promise ledger** | Commitment extraction, due-date arithmetic, kept/broken reconciliation against dispatch/receipt/call log | M6, M7, M8 | Sawant, Anjali, Vinod | **planned** |
| M10 | **Document chain** | Quotation (+revisions), Order Acknowledgement, Proforma Invoice, sales order, spec-diff guard, numbering series, GST computation | M4, M5, M6 | Prachi | **planned** |
| M11 | **Enquiry & quote intelligence** | Enquiry lines, lost-reason capture, stockout cost ledger, quote-to-order conversion by SKU, silent-quote ageing | M3, M5, M10 | Prachi, Vinod | **planned** (the silent-ageing half is shippable off the existing `leads` table) |
| M12 | **Customer analyst** | Account decay, price bands, basket/affinity audit, share of wallet, credit-note early warning | M6, M11 | Vinod, Sunil | **planned** |
| M13 | **Inventory analyst** | Demand statistics job, ADI/CV² classification, bootstrap ROP, critical ratio, dead/slow/excess, stock confidence + cycle counting | M5, M6, M11 | Vinod, purchase | **planned** |
| M14 | **Sales enablement** | Gate Card (offline pre-cache), call brief, objection ledger, rate memory, My Numbers | M6, M9, M12 | Sunil, Mahesh | **planned** |
| M15 | **Grounded query & narration** | Fact-bundle builders, query IR + whitelisted executor, **numeric guard**, narration prompts, answer log | all data modules | Vinod, all | **partial** — `/api/ask` already does model→validated-filter→SQL; the guard, fact bundles and answer log are planned |
| M16 | **Give-back / today's list** | Ranked action list per role, deterministic scoring with in-app weights, status ledger, undo | M9, M11, M12 | Sunil, Prachi, Anjali | **partial** — `TodayBrief` exists on leads only |
| M17 | **Receivables desk** | Collection file, payment-terms start event, deductions, debit-vs-credit-note gap, payment behaviour, 43B(h) gate | M6, M9 | Anjali, Vinod | **planned** |
| M18 | **Dispatch desk** | Dispatch brief, packing/marking instructions from voice, deliverability check, IRN/e-way bill/LR/POD checklist | M6, M9, M10 | Sawant | **planned** |
| M19 | **Recommendation ledger** | Frozen-input recommendation rows, one-tap disposition, 20% holdback, +60-day outcome join, precision reporting | M12, M13, M16 | Vinod | **planned** |
| M20 | **Service & installed base** | Machines/serials, warranty & AMC, complaint register linked to invoice line + lot, job cards, Engineer's Ear | M4, M6 | Mahesh, service coordinator | **planned** |
| M21 | **Design system** | Tokens, typography, motion, table craft, evidence edge, Indian numeral formatting, status ledger | — | all (invisible) | **partial** — tokens and one theme live; craft signatures planned |
| M22 | **Financial analyst** | Margin after freight/discount, working-capital cycle, supplier payment priority | M6, M13 | Vinod | **speculative** |

**Honest ratio today: 3 modules live or nearly so, 19 planned or partial.** The repo's own rule applies — do not build a backend module without the screen a human reaches it through.

---

## 7. Feature catalogue

Effort: **S** ≤3 days · **M** 1–2 weeks · **L** 3–5 weeks · **XL** 6+ weeks, one engineer-equivalent.
Value: **critical** (a goal fails without it) · **high** · **medium**.
The **AI/deterministic split** column states what the model may touch. Where it says *none*, no model call exists in the path.

### M0 · Platform core

| ID | Feature | Value | Effort | AI / deterministic split |
|---|---|---|---|---|
| P-1 | Role scope table + per-role screen manifests (warehouse, accounts, service, inside-sales, field, owner) | critical | M | none |
| P-2 | Everyone-seat rollout: logins for all ~21 staff with no seat concept anywhere in schema | critical | S | none |
| P-3 | Audit trail: who recorded/changed/approved what, immutable | high | S | none |
| P-4 | Narrow owner-editable operating parameters — **named lists, weights and thresholds only** (stage names, ranking weights, price floors, supplier lead times, lost-reason list, carrying rate) | medium | M | none. Explicitly *not* a custom-object or form builder |

### M1 · Capture surfaces

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| C-1 | Exhibition capture: photo + one spoken line, offline queue, idempotent retry | critical | — | **LIVE** |
| C-2 | Full-photo inspection for handwritten notes outside the card edges | high | — | **LIVE** (night release) |
| C-3 | **90-Second Debrief** — field visit voice capture against an existing customer, one big button, works offline | critical | M | AI: transcription, translation, account matching, next-step/date extraction, commitment detection with evidence phrases. Deterministic: storage, timestamps, contact matching by phone, SKU string matching |
| C-4 | Owner's voice memory — 15 seconds spoken about a customer becomes a permanent attributed note surfaced whenever anyone opens or quotes that account | high | S | AI: transcribe/translate only. These are human-authored standing facts and must be visually distinguished from anything inferred |
| C-5 | Service job capture: nameplate photo, parts consumed, closing voice note | high | M | AI: nameplate OCR, transcription, parts extraction into a confirmable list |
| C-6 | **Engineer's Ear** — one 15-second question at job close, "anything worth telling sales?", producing a lead with the recording attached | high | S | Pure AI extraction reusing the existing intent classifier. Output is explicitly a tip with a recording, not a fact |
| C-7 | Bidirectional offline cache: extend IndexedDB from outbound queue to cached reads with a visible staleness stamp | critical | M | none |

### M2 · Evidence store

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| E-1 | **Migrate media KV → R2.** KV caps a value at 25MB, has no lifecycle model and the wrong cost curve for a growing audio corpus. R2 at 7 min Opus ≈ 840KB → 15,000 calls/yr ≈ 13GB ≈ $0.19/month | critical | M | none |
| E-2 | Provenance on every extracted field: `{source ∈ PHOTO\|VOICE\|WHATSAPP\|CALL\|HUMAN, evidenceId, spanOrBbox, confidence, extractorVersion}` — captured **at write time**; retrofitting bboxes and audio offsets later is expensive | critical | M | Deterministic storage of what the extraction call returned |
| E-3 | Three-clock retention: audio 90 days (R2 lifecycle) · verbatim transcript 3 years (Limitation Act 1963, contract claims) · derived facts indefinite. **Plus pinning:** anything attached to a live order, open complaint or flagged dispute is exempt until the parent closes | critical | M | none |
| E-4 | Consent objects: per-contact state, announcement version + language + timestamp, per-call do-not-process flag, erasure path with audit log | critical | M | none. The gate lives in code — the model never sees audio lacking a consent record |
| E-5 | Corrections table + few-shot injection + **"Learned from you"** panel with individually removable entries | high | M | Deterministic: counts, list, removal. AI consumes corrections as examples; never authors or ranks the list |

### M4 · Identity & resolution

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| ID-1 | Customer graph: `customers`, `contacts`, `phone_numbers` (E.164, many-to-one), `sites`, `machines` | critical | L | none |
| ID-2 | **Remove `leads.eventId NOT NULL`.** A lead becomes a source-of-record for a customer; event attribution moves to a nullable column carried onto enquiry lines | critical | S | none |
| ID-3 | GSTIN → PAN-prefix → normalised-name+phone resolution over Tally ledgers | critical | M | Deterministic matching. Model proposes merges only in the ambiguous band, human confirms |
| ID-4 | **Unresolved queue** as a first-class screen | critical | S | AI proposes an account from a caller's opening self-identification ("XYZ Engineering se Prakash bol raha hoon"); one human tap makes the mapping permanent |
| ID-5 | Merge preserving both original evidence trails | high | S | none |

### M5 · Product catalogue

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| PR-1 | `products` (canonicalName, normalizedKey, brand, mpn, hsn, baseUqc, shelfLifeDays nullable, tallyStockItemName, tallyGuid) + `product_uom` | critical | M | none |
| PR-2 | **Confirm-once alias resolver.** Pipeline: canonicalise → extract numeric-with-unit signature (M8×40 → {thread:M8, length:40mm}) → block candidates → trigram/Jaro-Winkler → model adjudicates only the ambiguous band → human confirms → alias row written → all future occurrences resolve with **zero model calls** | critical | L | Deterministic everywhere except the ambiguous band. **The model never writes an alias row.** The alias table is the client's most valuable proprietary asset after lead history |
| PR-3 | Product families (400 SKUs → ~25 families) | critical | S | AI proposes the initial grouping of messy Tally names; the sales head corrects it |
| PR-4 | `batchNo` + `expiryOn` as **nullable columns from the first migration**, and shelf-life-capped days-of-cover | medium | S | none. *Why:* two nullable columns now vs a migration on live tenant data later |

### M6 · Tally relay + sales spine

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| SP-1 | **Windows relay service**: polls Tally XML on `localhost:9000`, normalises, POSTs outbound over HTTPS with an org token, long-polls for work. Nightly full Stock Summary; incremental Day Book by `SVFROMDATE` watermark; dedupe on voucher GUID + line index | critical | L | none. No model anywhere in this path |
| SP-2 | `invoices`, `invoice_lines`, `credit_notes`, `receipts` (with `BILLALLOCATIONS`), `bills_outstanding`, `stock_snapshots`, `supplier_lead_times`, `suppliers` | critical | M | none |
| SP-3 | GST e-invoice JSON importer (six-month rolling IRP window; B2B only — cash/counter sales are invisible; pull e-invoice JSON, **never GSTR-1**, which is aggregated to rate level) | high | M | none |
| SP-4 | `as of` stamping and staleness surfacing everywhere Tally data appears, including a "the poller has not run" state | critical | S | none |
| SP-5 | Relay health monitoring: run log, watermark, row counts, last-success, "the PC was switched off" state | high | S | none |
| SP-6 | Supplier lead-time observatory: measured mean/σ/n and last five actuals per (product, supplier), with MEASURED vs ASSERTED flagged wherever used | high | S | Deterministic. Supplies `σ_LT` — the input that most improves reorder accuracy per unit of build effort |

### M7 · WhatsApp desk

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| WA-1 | Coexistence onboarding + 6-month history sync + `smb_message_echoes` / `smb_app_state_sync` / `history` webhooks | critical | M | none |
| WA-2 | **Forward Inbox** — anyone forwards a message, PO photo, voice note or chat export to a CardDesk number and it threads onto the right customer | critical | M | Deterministic: phone matching, threading. AI: entity/intent extraction, dedupe proposal |
| WA-3 | Webhook → validate → persist raw → **enqueue** → return. Transcription and extraction run in a Cloudflare Queues consumer with retries | critical | M | none. Doing work inline drops webhooks irrecoverably under load |
| WA-4 | 24-hour service-window state machine + template registry with correct categories | critical | S | none |
| WA-5 | Approval-gated outbound showing the exact rendered body and recipient | critical | S | AI drafts; deterministic gate |
| WA-6 | Group-order attribution at **message level**, not thread level (a dealer group where a price list is dropped and orders come back as replies) | medium | M | AI proposes which item a reply refers to; human confirms |

### M8 · Conversation intelligence

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| CI-1 | Cloud telephony integration: virtual numbers, click-to-call, recording webhooks, CDRs including ring-no-answer | critical | L | none |
| CI-2 | Consent announcement per language with version, plus non-recording trunk for opted-out contacts | critical | M | none |
| CI-3 | Sarvam Saaras v3 diarised transcript with word timestamps; verbatim preserved; translation alongside and labelled | critical | M | AI: transcription/translation. Deterministic: storage, diarisation output, playback offsets, confidence banding that visually marks low-confidence numerals |
| CI-4 | **Indian numeral + trade-unit lexicon with regression suite** (`dedh`/`dhai`/`sava`/`paune`, lakh/crore, `nag`/`peti`/`bora`/quintal) | critical | M | Deterministic parsing. This is the guard that stops a demo-perfect pipeline from being wrong about money in production |
| CI-5 | **Voice-note / photo order → draft order**, every quantity carrying a play button that jumps to the four seconds it came from | critical | L | Deterministic: numeral/unit parsing, exact part-number match, fuzzy description match, top-three candidates ranked by this customer's history, all line arithmetic. AI: utterance segmentation, resolving "the usual", flagging vague quantities. **The model never emits a number absent from the transcript** |
| CI-6 | D1 **FTS5** transcript index + client-authored tracker term list (competitor names, objection phrases in Hindi/Marathi/Gujarati/English, SKU families), reported as counts and trends with drill-down to the audio span | medium | S | Deterministic counts. AI only proposes phrasings to expand the term list, which a human curates. **Report counted events, never a mood** |
| CI-7 | Missed-callback / unreturned-inbound detection | critical | S | Deterministic: inbound under a duration threshold with no outbound to that contact within N hours. AI contributes only spoken callback promises from M9 |
| CI-8 | Last meaningful exchange — filter out acknowledgements, stickers and forwards; show the substantive one | critical | S | Deterministic filtering and timeline assembly. AI: a two-line summary rendered *above* the verbatim, never replacing it |
| CI-9 | Dispute pack: every exchange about one order, in sequence, playable, exportable, with retention pinned | high | S | Deterministic selection and export. AI: a neutral chronology cover page where every claim carries a citation |
| CI-10 | Order-call confirmation checklist — was quantity, rate and delivery date each read back? | medium | S | AI detects read-back; deterministic binary checklist and comparison against the committed order. Binary and auditable, surfaced as a coaching prompt, **never a leaderboard** |
| **⚠** | **D1 cannot export a database containing virtual tables.** The backup path must drop and recreate the FTS5 table. Write this into the ops runbook when CI-6 lands | — | — | — |

### M9 · Promise ledger

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| PL-1 | `promises` table + extraction with mandatory verbatim span + author confirmation | critical | M | AI: extraction and relative-date resolution. Deterministic: due-date arithmetic, overdue detection, status transitions, aging buckets |
| PL-2 | Kept/broken reconciliation against delivery vouchers, receipt vouchers and the call log | critical | S | none |
| PL-3 | Weekly promise screen: ours and theirs, who owes what by when | high | S | Deterministic ranking; AI writes the "why this one" line only |

### M10 · Document chain

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| DC-1 | Quotation with revisions (Rev-1, Rev-2), validity, standard terms (GST extra, freight, P&F, payment terms, lead time) | critical | M | Deterministic generation, numbering, GST and totals. AI drafts the covering message and summarises what changed between revisions |
| DC-2 | Order Acknowledgement, customer-confirmable over WhatsApp | critical | M | Deterministic |
| DC-3 | Proforma Invoice generated from the OA with bank details, GSTIN, HSN | critical | S | Deterministic |
| DC-4 | **Spec-diff guard** on OA and dispatch | high | M | Deterministic field comparison. AI extracts spec fields from WhatsApp text, PO PDF or a drawing title-block photo and **never normalises a grade** |
| DC-5 | **PO photo → draft sales order**, shown side by side with the image, line by line | critical | L | Deterministic: item-master match ranked by this customer's history, price from the price list, all arithmetic. AI: OCR, line segmentation, per-line candidates. Nothing posts to Tally without an explicit human commit |
| DC-6 | Open-order desk with per-step clocks and days-stuck | critical | M | Deterministic arithmetic; AI ranks and writes one "why this one first" line |
| DC-7 | Rate memory + quote guard (last rate this party paid, when, who approved, floor warning) | high | S | Fully deterministic; AI optionally explains why the previous rate was lower, from the linked note |
| DC-8 | Deliverability check before a promise: stock on hand, quantity committed on open orders, median actual lead time for this item to this party over the last three orders | high | S | Fully deterministic. Explicitly not ATP/CTP. No model at all |

### M11 · Enquiry & quote intelligence

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| EQ-1 | **Silent enquiry/quote ageing ledger** — shippable off the existing `leads` table before Tally exists | critical | S | Deterministic date subtraction and stage checks. The rupee figure is AI-extracted quantity × current price-list rate, labelled **"value discussed"**, never "revenue at risk" |
| EQ-2 | `enquiry_lines` — products extracted from conversations already being captured, with `rawMention`, `quantityRaw` (verbatim, immutable), nullable `quantityValue` and nullable `quantityUnit`, `resolutionStatus`, `evidenceSpan`, denormalised `eventId` | critical | M | AI extends the existing insight pass to emit product mentions with evidence spans. Deterministic: alias resolution, unit parsing, all aggregation |
| EQ-3 | **Lost-reason capture** — closed list, one tap, mandatory at the LOST transition (the one exception to I9), plus competitor name and free-text note | critical | S | Deterministic enum and gate. AI may pre-select a reason from the last note; always human-confirmed |
| EQ-4 | **Stockout cost ledger** — Σ(qty × margin) over `NOT_IN_STOCK` and `LEAD_TIME_TOO_LONG`, feeding `Cu` in the critical ratio | critical | S | Fully deterministic. This is T5 realised |
| EQ-5 | Quote-to-order conversion by SKU with a ≥8-closed-quotes sufficiency gate | high | S | Deterministic. AI writes the diagnosis paragraph and, where the dominant reason is PRICE with a named competitor, drafts the script |
| EQ-6 | Enquiry-leading-indicator board: enquiry lines/week vs shipments/week, with exhibition-attributed enquiries excluded from baseline | high | M | Deterministic aggregation, trailing mean/σ, surge threshold, observed lag **with observation count printed** |
| EQ-7 | Post-exhibition demand digest: products asked about, by how many, at what quantities, against conversion factors from the client's own prior events | high | M | Deterministic counts and factors (clearly labelled ASSUMED prior for the first two shows). AI: the narrative and per-customer follow-up drafts |

### M12 · Customer analyst

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| CA-1 | Account decay / overdue-reorder radar with raw interval history shown | critical | M | Deterministic: median, MAD, ratio, thresholds, unscored below four orders. AI: one sentence naming the likely cause, citing a specific call |
| CA-2 | Price band + pocket-price leak report, with no-goods-return credit notes folded into realised price | critical | M | 100% arithmetic. AI may draft a three-sentence explanation of one band, phrased as questions to a human |
| CA-3 | Credit-note / return early warning (per item and per customer), and credit notes with no inward stock flagged as retrospective discounts | high | S | Deterministic thresholds. AI classifies free-text narration into QUALITY / SHORT_SUPPLY / WRONG_SPEC / COMMERCIAL_ADJUSTMENT, original narration shown beside it |
| CA-4 | Hand-authored affinity map + gated miner as auditor (≥25 co-occurrences, lift ≥1.5, Fisher p<0.05, family level) | high | M | Arithmetic throughout. The model never authors an affinity relationship |
| CA-5 | Attach-rate gap → named call list with rupee estimate, and an explicit "we never ask vs they buy it elsewhere" distinction the salesperson marks | high | M | Deterministic gap detection. AI writes the script; approval-gated |
| CA-6 | Share of wallet from two dropdowns, stored with date and reporter, never silently aged past a year | medium | M | Pure formula, no model. AI only prompts for a refresh and flags disagreement with the peer-percentile proxy |
| CA-7 | Consumable reorder clock with an unpredictability gate (SBA on smooth/intermittent only; erratic and lumpy show "ordering pattern is irregular, no due date") | high | M | Deterministic classification and forecast. AI writes the sentence the engineer says and explains the classification on tap |

### M13 · Inventory analyst

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| IA-1 | Nightly demand-statistics job on a Cron Trigger, chunked to stay inside CPU limits (bootstrap ≈1–3 ms/SKU, so 2,000 SKUs is seconds) | critical | M | none |
| IA-2 | ADI/CV² classification and routing (parametric vs bootstrap) | critical | M | none |
| IA-3 | Bootstrap lead-time-demand distribution + quantile at the critical ratio + 10th–90th percentile interval | critical | L | none |
| IA-4 | Critical-ratio screen: the owner's own margin and built-up carrying rate deciding service level, editable in place | critical | M | none. *This is the most persuasive screen in the product* — every input is a number from his own P&L |
| IA-5 | Reorder recommendation card in the four-block shape, grouped by supplier, rounded to MOQ/pack/price-break with the rounding penalty in rupees | critical | L | Deterministic: every figure including both downside sides. AI: ordering, grouping, the sentence a human reads — bound by the numeric guard |
| IA-6 | Cash-stuck screen (dead/slow/excess) with the **enquiry gate** on the obsolete test and a rupee headline | critical | M | Deterministic ladder and totals. AI drafts the liquidation/repurpose note, approval-gated |
| IA-7 | Turns / days-of-cover / GMROI with the identity shown and the trailing window stated | high | S | none |
| IA-8 | Stock confidence + cycle counting (`stock_assertions`, variance stored not overwritten, COUNTED_RECENTLY / TALLY_ONLY / DISPUTED, ABC-driven schedule) | high | M | Deterministic. Only AI touch: reading a count written on paper from a photo — proposed, never committed |
| IA-9 | Sufficiency gates on every metric, returning the typed refusal with a remedy and a sensitivity range | critical | M | none. Refusing well is the cheapest trust-building mechanism available |

### M14 · Sales enablement

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| SE-1 | **Gate Card**, pre-cached, offline, with `as of` | critical | M | Every number from the Tally mirror. AI writes a 3-line relationship summary and 2–3 talking points, each with a tappable citation |
| SE-2 | One-page call brief (60% quoted facts / 40% judgement), printable and shareable to the rep's own WhatsApp | critical | M | All facts and quotes retrieved with tap-through. AI orders the sections and writes the framing sentence and the "what we don't know" block |
| SE-3 | Objection ledger with the 60-day outcome join | high | M | AI: category + verbatim span, never a paraphrase. Everything else arithmetic |
| SE-4 | **My Numbers** — incentive computed live with each line of the formula displayed | high | M | Entirely deterministic; the visibility is the whole point. An AI-generated commission number would defeat the feature |
| SE-5 | One-Answer Lookup ("kab aayega" box): party or item → price, stock, open orders, pending dispatches, outstanding, credit hold | critical | M | 100% deterministic answers. AI only parses the question and says "I'm not sure which party you mean" rather than guessing |

### M15 · Grounded query & narration

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| GQ-1 | **Numeric guard**: extract every numeral from model output, assert membership in the facts bundle (allowing `18,40,000` / `18.4L` variants), block + log + fall back to a deterministic template on failure | critical | S | The mechanism that makes I1 a property rather than a promise. Demo the guard *firing*, and keep the blocked-generation audit table — no competitor has that artefact |
| GQ-2 | Typed fact-bundle builders per question class (**not** free SQL generation) | critical | M | Deterministic routing and arithmetic |
| GQ-3 | Answer log: `{question, factsBundleHash, factsBundleJson, answerText, numericGuardPassed, blockedNumerals, modelVersion, latencyMs}` — every figure re-derivable later | critical | S | none |
| GQ-4 | **The answer is a view, not a paragraph**: one hero figure, the chosen filter as removable chips, the matching rows beneath. Removing a chip re-runs the deterministic query | critical | L | The model's only job is plain English → validated filter. It returns a filter, never a count |
| GQ-5 | Provenance classes on every figure: MEASURED / DERIVED (with formula id + inputs) / ESTIMATED (with interval + method) / ASSUMED (owner-set, editable) | high | M | none |

### M16 · Give-back / today's list

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| GB-1 | Ranked "your list for today" per role, with the score formula stored in D1 and tunable in-app: `w1·days_overdue_promise + w2·(days_since_contact / customer_median_interval) + w3·log(account_value) + w4·(stage_age > stage_median)` | critical | M | Deterministic ranking in full. AI: the one-line "why now", quoting captured evidence, plus a draft opener |
| GB-2 | **Owner's Morning Line** — one WhatsApp-shaped message at 7:15am: yesterday's dispatch value, cash collected, today's expected collections, top five overdue, orders won/lost, and the one unusual thing; every number tappable through to vouchers | critical | M | Every figure a query result. AI chooses the single anomaly worth mentioning and writes one sentence citing the figures |
| GB-3 | Status ledger: persistent single-line undo log, optimistic writes, inline retry on failure — **not** stacked toasts | critical | M | none |
| GB-4 | Weekly leak sheet for the owner: quotes gone silent, accounts overdue, price outliers, attach gaps, return spikes — each naming a customer and a person | high | S | All arithmetic. AI chooses what goes above the fold; enforced by GQ-1 |

### M17 · Receivables desk

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| RC-1 | Collection file per overdue bill (PO evidence, POD photo, releasing contact, promised credit period, dispute history, salesman's last conversation) | critical | M | Ageing and days-to-pay computed. AI drafts the reminder in the right language; nothing sends without approval |
| RC-2 | `paymentTerms` with explicit start event (invoice / GRN / bill-booking) | critical | S | none |
| RC-3 | Deduction and short-payment record type | high | S | none |
| RC-4 | Un-credited customer debit-note gap, surfaced continuously | high | S | none |
| RC-5 | Payment behaviour score shown to sales **before** the next order (median days-to-pay, worst bucket, trend, credit-limit usage) | high | S | Entirely deterministic with the formula visible. AI writes only the one-line summary and may not invent a risk category |
| RC-6 | 43B(h) computation behind a verified Udyam-status org flag, default off | medium | S | Deterministic. Off unless the client genuinely qualifies |
| RC-7 | Calendar awareness: suppress on the 11th and 20th, escalate in March, respect Diwali/Ganesh/monsoon | high | S | none |

### M18 · Dispatch desk

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| DS-1 | Dispatch brief: item/grade/qty, packing and marking instructions **in the salesman's own recorded words with the audio attached**, findable address + consignee mobile, part-shipment allowed?, GST/e-way details, promised date and who promised it, credit-hold flag | high | M | Master data unmodified. AI extracts free-text packing instructions; the storekeeper can always play the source |
| DS-2 | Compliance checklist gating "dispatched": IRN present · e-way bill generated with Part B where required · LR number · packed-material photos | high | M | All gating is rules: ₹50k interstate / ₹1L Maharashtra intrastate thresholds, Part-B-not-required under 50 km, validity 1 day per 200 km, 30-day IRP reporting window at AATO ₹10 Cr+. AI only composes the WhatsApp bundle message |
| DS-3 | Three-button warehouse screen (dispatched / short-shipped / damaged, with photo) | high | S | none |
| DS-4 | Credit-note 30-November cliff warning (declare by 30 Nov following the FY of the original supply or the output tax reduction is lost permanently) | medium | S | none |

### M19 · Recommendation ledger

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| RL-1 | Every surfaced recommendation is a row with **frozen deterministic inputs as JSON**, plus one-tap disposition: Acted / Not now / **Already handled outside the system** / This is wrong | critical | M | none |
| RL-2 | Random 20% holdback flag set at generation time, disclosed to the owner up front | critical | S | none |
| RL-3 | +60-day outcome job joining back to invoices; quarterly precision and held-back-vs-surfaced comparison with the confidence interval shown | critical | S | Deterministic. AI may summarise dismissal reasons into themes |
| — | **Power arithmetic, stated up front:** detecting a lift from 30% to 45% at 80% power needs ~150 accounts per arm. At ~300 alerts/quarter with a 20% holdback you accumulate ~60 held-back accounts per quarter and cannot claim anything credible for two to three quarters. Say this before the first alert ships, not at month nine | — | — | — |
| — | **Hard rules:** dismissal is one tap with no mandatory justification; dismissal rates are never shown per salesperson and never enter a review. A high dismissal rate may mean the rep is right and the model wrong | — | — | — |

### M20 · Service & installed base

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| SV-1 | Installed base: machine, serial, customer, site, install date, warranty/AMC end (**does not exist in the current schema**) | high | M | none |
| SV-2 | Service Visit Card: machine history, last three complaints and what was done, spares consumed, credit-hold, gate-pass/PPE, contact mobile | high | M | Record data. AI transcribes the closing note and flags AMC-renewal or spares opportunity with an evidence phrase |
| SV-3 | Complaint register linked to invoice **line** and lot/serial, tracking customer debit note vs our credit note and the FOC replacement challan | high | M | Gap arithmetic and the 30-Nov cliff deterministic. AI classifies complaint type and drafts the acknowledgement |
| SV-4 | Complaint detection routed from sales calls and WhatsApp to service as a draft ticket with audio attached | high | M | AI detects and classifies; deterministic ticket creation on human confirmation, routing, SLA timers. A false positive costs a dismissal tap |

### M21 · Design system

Rationale for including UI work in scope: the client's owner judges the product in ten seconds, and the current dashboard reads as generated. These are the specific, cheap changes that fix it.

| ID | Feature | Value | Effort | Split |
|---|---|---|---|---|
| UI-1 | **Hierarchy surgery**: one 44px hero figure (leads/accounts needing action now), other summary segments demoted to a single line of 12px chips. Hold a ≥5:1 weight ratio between the dominant element and everything else | critical | S | Six equal 36px numerals is not hierarchy; it averages to none |
| UI-2 | **Indian numeral house style**: `Intl.NumberFormat('en-IN')` → 12,45,678; ₹12.46L / ₹1.24Cr; ₹ at 0.8em muted; unit at 0.62em; fraction at 0.78em muted; tabular figures in columns, proportional in prose; literal zero as a muted en dash. One `<Figure>` component + `formatINR()` | critical | S | 100% deterministic — I1 satisfied by construction |
| UI-3 | **Evidence edge**: a 2px left edge on every AI-derived value coloured by source; hover opens the cropped card region, the audio clip, or the verbatim phrase with the evidence phrase underlined; one click corrects. **No sparkle icon anywhere in the product** | critical | L | Deterministic lookups over immutable evidence. Requires E-2's bboxes and audio offsets to be stored at write time |
| UI-4 | **Confidence hatch** — 45° 1px hatch at 6% opacity behind low-confidence values instead of a percentage or a badge | high | S | Model emits confidence; threshold comparison and rendering deterministic; the hatch never changes a stored value |
| UI-5 | Table craft: fixed 40px rows vertically centred, sticky header, numeric headers right-aligned to match their values, reserved 3px state gutter, keyboard row cursor (↑↓/jk, Enter, Space, Shift-range, `/`, Esc), click-to-edit cells with pixel-identical typography | critical | L | none |
| UI-6 | Motion tokens: `--ease-out cubic-bezier(0.16,1,0.3,1)` for entrances, asymmetric hover (0ms in / 120ms out), 0ms route changes, animate only transform/opacity/colour. Currently every transition falls back to Material's symmetric default | high | S | none |
| UI-7 | Typeface correction: Instrument Sans for UI; Newsreader figures at weight 400, tracking −0.008em, `font-variation-settings: 'opsz' 20`; a monospace confined to identifiers (GSTIN, phones, ids) so a transposed digit is visible | high | S | none |
| UI-8 | Determinate pipeline feedback — a named per-stage checklist ("Read card ✓ · Transcribed ✓ · Classifying…"), never an indeterminate spinner | high | M | Stage list fixed and deterministic; never a model-authored stage sentence |
| UI-9 | Arrivals announce, never insert: a sticky "3 new leads — show" pill; nothing moves under the pointer | high | S | none |
| UI-10 | Resolve the doubled hairline: `shadow-card` (a ring shadow) and a literal `border` are both applied to the same surfaces | medium | S | none |

---

## 8. What we will deliberately not build, and why

| Not building | Why |
|---|---|
| GPS beat-tracking, geo-fenced attendance, a manager's live map | The canonical study: 454 salespeople, two firms, positive perceptions at training, widespread rejection at six months with significant increases in absenteeism and voluntary turnover. Every Indian field-sales product leads with this. Not shipping it costs nothing and is a competitive advantage. |
| Activity leaderboards, call counts, "CRM hygiene" scores | Any metric a rep can lift by working harder for an afternoon measures willingness, not effectiveness. Measure activity counts and you get five-second empty voice notes — which destroys the evidence quality that is the entire differentiator. |
| A voice-debrief KPI | The moment "one voice note per visit" is counted, it stops being a tool and becomes a tax to evade. |
| Mandatory fields (one exception: lost-reason at LOST) | Forced fields that do not apply get filled with "N/A" and "0", converting a gap in knowledge into a false record. |
| A configuration layer, custom-object builder, or form designer | This is what forces Salesforce and Dynamics customers into consultant dependency at 1.5–3× licence cost. Bespoke means the config screen is a git commit. |
| Feature gating of any kind | No upsell lever exists. Unlimited users, pipelines, contacts, evidence. The only ceilings are D1 rows, R2 bytes and model tokens, managed by retention and model-tier policy. |
| An AI chat sidebar as the primary surface | Agentforce sits at ~8% production deployment among eligible customers; Zia is described as "wooden". A sidebar demands the user know what to ask, trust the answer, and act on it — three failure points, fed by data the entry tax guarantees is missing. |
| Talk ratios, monologue ceilings, "patience", interactivity scores | Calibrated on 30–45 min US SaaS discovery calls. This client's modal call is a four-minute reorder where saying almost nothing is correct behaviour. |
| Sentiment as a headline number | Most demo-friendly, least actionable output in the category; degrades badly on accented, code-switched speech; one wrong "negative" badge on a valued customer costs more credibility than the feature earns. |
| Handset-side call recording | Google blocked Accessibility-API recording from the Play Store in May 2022; Android 10+ removed the audio path; iOS is closed. Any roadmap assuming this is dead on arrival. |
| Onboarding personal WhatsApp numbers to the Business Platform | Permanently disables the consumer app on that number, with no history backfill. Use Coexistence on the company number and forwarding for the rest — and tell the client plainly what is not captured. |
| WhatsApp marketing templates | ~7.5× utility cost in India and they degrade the number's quality rating, damaging the transactional messages that actually matter. |
| Writing to Tally in v1 | The moment CardDesk can create a voucher it owns the client's books and the accountant becomes an adversary. |
| Replacing or shadowing Tally as the source of financial truth | Credibility with the owner and accountant comes from agreeing with Tally. A CardDesk number that disagrees and cannot explain why ends trust in all of it. |
| ATP/CTP, MRP, capacity planning | The deterministic 80% — stock on hand, committed quantity, and median actual lead time for the last three shipments of this item to this party — changes behaviour more than a capacity engine nobody maintains. |
| An EOQ screen | The cost curve is flat (25% penalty at 2× optimum). Compute it, round to the binding constraint, show the rounding penalty in rupees. |
| Bin-level warehouse management | Tally is the ledger. Every hour on pick paths is an hour not spent on the thing no competitor can build. |
| BG/NBD, Pareto/NBD, quintile RFM | Both fail structurally at this customer count and window length. Per-customer interval ratios and owner-set absolute thresholds are more accurate here and explainable in one sentence. |
| Association rules gated only on support and lift | Apriori prunes low-support itemsets together with the high-lift supersets that matter, and lift is violently unstable at small counts. Require an absolute co-occurrence floor, a significance test, and family rollup — or do not ship it. |
| Product dropdowns in the exhibition capture flow | The hall network is bad and a visitor is waiting. Resolution happens at the desk where someone has time and a keyboard. |
| A logins-for-everyone rule extended to the storekeeper and driver | They interact through WhatsApp only. A login used twice a day is a login never used. |
| Whisper for this client's audio | ~1% of segments carry wholly fabricated phrases, triggered by silence. Fabricated text in an order pipeline is a direct I1 violation. |
| Hard deletion of anything | Archive with a restore view. The product's thesis is immutable evidence. |
| Answering a new manager question by adding a field to the field rep's screen | That accretion is the precise mechanism by which every good capture flow in history rotted into an eight-tap form. Answer from inference over evidence already captured, or ask a desk role. |

---

## 9. Sequencing rationale

The ordering is forced by four hard dependencies, then by one adoption rule.

**Hard dependencies**
1. **Identity before anything per-customer.** A "lost customer" alert about someone the rep speaks to weekly is the fastest way to lose that rep permanently, and it is caused entirely by duplicate Tally ledgers. M4 precedes M12/M13/M14.
2. **The sales spine before every analytic.** The current schema has no `invoice_line`. A leak dashboard built first must be seeded with fabricated data, and the first demo on real Tally data would expose it as a mockup. M6 precedes M12/M13/M17/M22.
3. **Product normalisation before demand statistics.** One unconfirmed alias becomes a duplicate product, which splits demand history in half, understates every reorder point and double-counts stock — a silent failure that is nearly impossible to detect afterwards and fatal to trust when it is. M5 precedes M13.
4. **Evidence provenance before the UI that renders it.** Bounding boxes and audio offsets must come back from the extraction call and be stored at write time. Retrofitting them is expensive. E-2 precedes UI-3.

**The adoption rule:** *lookup ships before logging, and rep give-back ships before manager analytics.* Every failed CRM in the research is one where value flowed one way — rep effort in, manager report out. If the owner's dashboards ship first, the team supplies data only under pressure and the dashboards are built on fiction.

### Ordered phases

| Phase | Contents | Why here | Unblocks |
|---|---|---|---|
| **0 — Harvest now, decide later** | SP-3 (GST e-invoice JSON pull) | The IRP window is six months and rolling. History not pulled this month is permanently gone. It is also the only line-level dataset available before anyone installs software. | CA-2 price bands can be prototyped on real data before M6 exists |
| **1 — Unblock the schema** | ID-2, ID-1, ID-3, ID-4, ID-5, E-1, E-2, E-3, E-4 | `leads.eventId NOT NULL` structurally forbids a customer who was never met at an exhibition. Retention and consent cost almost nothing in the first migration and become a schema migration under a compliance deadline if deferred (penalties commence 13 Nov 2026). | everything |
| **2 — Cheap wins that need no integration** | EQ-1, EQ-3, EQ-4, GQ-1, GQ-3, UI-1, UI-2, UI-5, UI-6, GB-3 | EQ-1 runs on the `leads` table today and produces the demo moment: three enquiries the client's own team took at a January exhibition where nobody ever sent a quotation. GQ-1 must exist before the first narrated number ships, not after. | the credibility to ask for a Tally install |
| **3 — The spine** | SP-1, SP-2, SP-4, SP-5, SP-6, PR-1, PR-2, PR-3, PR-4 | Everything numeric downstream is blocked on this, and the relay is real client-premises software with its own uptime and "the PC was switched off" failure mode — start it early enough to run it for a quarter before anything depends on it being fresh. | M10, M12, M13, M14, M17 |
| **4 — Give-back before dashboards** | SE-5 (One-Answer Lookup), SE-1 (Gate Card), C-7 (bidirectional offline cache), C-3 (90-second debrief), GB-1 | SE-5 subtracts work at the desk on day one; SE-1 answers what a rep would otherwise phone the office for. C-3 ships *after* those two, because lookup is what buys the right to ask for logging. | rep adoption, which is the input to everything after |
| **5 — The desk** | DC-1, DC-2, DC-3, DC-6, DC-7, DC-8, DC-4 | Prachi is the hub and the only role where software unambiguously subtracts work. Rollout is a conversation with 2–4 people, not a change programme. | M9, M18, and real order data |
| **6 — WhatsApp** | WA-1, WA-3, WA-2, WA-4, WA-5, DC-5, WA-6 | Coexistence has no adoption tax and arrives with six months of backfill, so the first screen has real history instead of being empty for a quarter. Ingestion is free; only outbound is metered. Sequenced after the desk so an extracted order has a document to become. | M9, CI-8, and half of M14's content |
| **7 — Promises and receivables** | PL-1, PL-2, PL-3, RC-2, RC-1, RC-3, RC-4, RC-5, RC-7, RC-6 | The promise ledger needs both an evidence stream (phases 4 and 6) and a system of record to check against (phases 3 and 5). This is the pair of modules with no competitor equivalent. | M18, and the collections conversation |
| **8 — Analysts** | IA-1..IA-9, CA-1..CA-7, EQ-2, EQ-5, EQ-6, EQ-7, GQ-2, GQ-4, GQ-5, GB-2, GB-4 | Deliberately late. These are exactly the kind of work that produces impressive untested backend modules nobody can see, and they are worthless without phases 3 and 5. GB-2 (Owner's Morning Line) ships here because it is the owner's reciprocity moment and every figure in it must already be reconcilable. | M19, M22 |
| **9 — Calls** | CI-1, CI-2, CI-4, CI-3, CI-5, CI-6, CI-7, CI-8, CI-9, CI-10 | Last of the major streams, because it carries a number-migration dependency (customers must learn a new number, or existing published numbers get ported/forwarded) that WhatsApp does not, and because the numeral lexicon (CI-4) must be regression-tested before any transcript feeds an order. Consent (CI-2) ships before the first recording, never after. | M14's richest content, M9 on phone conversations |
| **10 — Measurement, then the rest** | RL-1, RL-2, RL-3, SV-1..SV-4, DS-1..DS-4, C-4, C-5, C-6, UI-3, UI-4, UI-7..UI-10, P-4 | RL-* should ideally be built alongside phase 8's first recommendation — building the ledger from day one costs one table, retrofitting throws away the history that would have answered "is this making us money" at month nine. Treat its position here as a floor, not a target. | M22 (G12), which stays speculative |

**Two ordering notes worth arguing about later.** First, C-3 (the voice debrief) is the most exciting feature in the product and it is deliberately in phase 4 rather than phase 1 — *why:* shipping capture before lookup reproduces the exact one-way value flow that kills CRMs, and this client's reps will not forgive a second attempt. Second, M8 (calls) is last despite being the client's stated next step — *why:* it is the only stream with a hardware and number-portability dependency outside our control, and every one of its outputs (promises, disputes, briefs, objection ledger) works on WhatsApp evidence first at a fraction of the integration risk.
