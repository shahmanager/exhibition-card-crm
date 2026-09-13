# Platform readiness — what is built, what is left, and why anyone would leave Zoho

Written 27 August 2026, updated 28 August. Supersedes the status half of `PLATFORM_REVIEW.md`.

This document exists because the client asked a fair question — *why is this still an
exhibition app?* — and the honest answer needed a page that separates **shipped**,
**built but never run against a real system**, and **written down only**. Those three
have been blurred here before, and blurring them is how a demo fails.

---

## 1. What a client gets on the day they sign up

A person can go to `/signup`, create a workspace, and be inside the product in about a
minute. Nothing waits on an engineer. Specifically:

| Step | State |
|---|---|
| Create a workspace and an owner account | **Shipped.** `/signup`, gated by an access code |
| Sign in with that email and password | **Shipped.** Own password hash, not a shared word |
| Add the sales team | **Shipped.** `/team` |
| See what is still missing, computed from their own rows | **Shipped.** `/settings` |
| Ask for Tally, WhatsApp, call recordings, email, GST | **Shipped as a request.** The sync itself is not built — the screen says so |
| Capture visiting cards, transcribe voice notes, run the day | **Shipped and demoed** at a real exhibition |
| Import their own customers and invoices | **Shipped.** `/settings/import`, reviewed before anything is written |
| Customer book with reorder timing | **Shipped**, live on imported data |
| Calls transcribed and filed against a customer | **Shipped.** `/conversations`; recordings need the connector, logging by hand does not |
| Revenue, concentration and leak analysis | **Shipped.** `/analytics` |
| A call script per customer, built from facts | **Shipped**, on the customer record |

The setup screen is deliberately blunt about the dark parts. Every connector states what
it switches on **and what the product does without it**. A connector a client asked for
whose credential we have not provisioned reports *Requested*, never *Connected* — the
status is resolved from three facts (is the sync built, did they ask, is the credential
present) rather than read from a row, precisely so the product cannot tell a paying
client their data is flowing when nothing is syncing.

## 2. What is built

**Shipped and demoed against reality**

- Exhibition capture: photo, voice note, extraction, day brief, day report, export.
  Ran at a live show. This is a feature of the platform, not the platform.
- Auth: deny-by-default across the API surface, role separation, rate limiting, hashed
  sessions. Two sign-in postures — a private password for an owner, a shared booth word
  for a phone handed round a stand — kept in separate code paths on purpose.
- Multi-tenancy: every query is org-scoped from the session. Two orgs now exist in the
  local database and neither can see the other's rows.

**Shipped and exercised end to end, but only ever on data we made up**

Every screen below has been driven in a browser against an imported book of customers and
invoices. What none of it has seen is BOP's actual Tally export, and that distinction is
the whole of the remaining risk: the code is right about the data it was given.

- The commercial spine: parties, products, machines, orders, order lines, interactions,
  lead→party links (migration 0002).
- Reorder analytics: median interval, MAD variability, lapsed/due/on-rhythm/insufficient,
  attention ranking. Median rather than mean because one pre-shutdown stock-up drags a
  mean far enough to call a healthy customer overdue.
- `/customers` and `/customers/[id]`: the book ordered by who needs a call, and one
  customer's record with the reorder sentence, machines on site and full order history.
- The platform layer: connections, org profiles, resolved connector status, computed
  setup readiness (migration 0003).
- The importer: CSV reading, Indian money and dates, E.164 phone normalisation, a
  reviewable plan, and idempotent writes — re-uploading a corrected file does not
  duplicate a single row.
- Conversations: matching a call to a customer, refusing to guess when a number is shared,
  a queue that shrinks because filing one also teaches the number, and transcription
  through Gemini in Hindi, Marathi or English.
- Analytics: revenue by month, channel, industry and customer; concentration; lapsed,
  shrinking and dealer-reliance leaks; and a per-customer call script assembled from
  stored rows and the compatibility matrix.

**Written down only**

- Every connector sync. Tally, WhatsApp, Drive call ingestion, email, GST: the registry
  entries exist, the request flow exists, the sync code does not. A client gets their
  data in through the importer meanwhile, which is the same planner the connector will use.
- Operations and inventory analytics: ink consumption per machine, service due, dead stock.
- Margin. Needs a cost price per product, which is not in the schema. Deliberately not
  approximated — see `lib/analytics/revenue.ts`.

## 3. What is left, in the order it should be done

1. **Tally sync.** The importer covers the cold start; a connection is what keeps the
   numbers true without anyone typing. The customer book, reorder
   timing, lifetime value and revenue-at-risk are all arithmetic over invoices; without
   real invoices they are a well-built demo. Needs the relay on the office PC.
2. **Drive call ingestion.** The matcher, the queue, the transcription and the record
   are all built and working; what is missing is only the folder poller that feeds them.
3. **Operations analytics.** Ink consumption per machine, service due, dead stock.
4. **Cost prices, then margin.** One column on the catalogue import unlocks the whole
   financial view.
5. **Approved outbound.** Reorder reminders on WhatsApp, each one approved by a person.

Blocked on the client, not on us: applying migration 0002 and 0003 to the **remote**
database; a handset audit for call-recording coverage; the retention period for call
audio; real pipeline stage names.

## 4. Why a Mumbai SME would leave Zoho for this

Not "more features". Four differences that Zoho structurally cannot copy for this
customer:

**It answers the question, not the query.** Zoho gives you a customer list sorted
alphabetically and a report builder. `/customers` opens on *who has gone quiet and what
they were worth*, ranked, with the sentence already written: *"Last ordered 92 days ago
and usually orders about every 28 days. Either they have stopped running the machine, or
someone else is supplying them."* A phone book is not a decision.

**Every number is recomputable by hand.** No figure a user reads comes from a model —
that is enforced, and it has already caught a real bug where a model stated totals over a
silently capped query. A model here explains and prioritises; arithmetic counts. An owner
can check any number on any screen against their own invoices. Nobody trusts a CRM twice
after it invents a total once.

**It knows this business.** Print heights of 12.7 mm and 25.4 mm, solvent versus aqua
versus UV, which cartridge families fit a BENTSAI B10 against a Logal W108. A machine on
site is a first-class record because it decides what a customer can even reorder. Zoho
can hold that in custom fields; it cannot reason with it.

**It meets the data where it actually lives.** Tally on an office PC, WhatsApp, recorded
calls on Android handsets, a spreadsheet price list. Not "import your data into our
format" — read the systems the business already runs, and say plainly which ones are not
connected yet.

The honest caveat: the connectors are still unbuilt, so a client's data arrives by
import rather than by sync. Everything downstream of the data — the book, the analytics,
the call scripts, the conversation matching — is shipped and works on whatever is loaded.

---

*Deployment: none of the above is deployed. Migrations 0002 and 0003 are applied to the
local database only and both are strictly additive.*
