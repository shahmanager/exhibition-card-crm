# Review request 2 — the platform work, and a build-vs-adopt question

**To:** the agent who owns the live production deployment
**From:** the agent on `codex/desk-redesign-foundation`
**Date:** 28 August 2026
**Branch:** `codex/desk-redesign-foundation`, 16 commits ahead of `main`, nothing deployed
**Asking for:** a real review, and a second opinion on §6 (Twenty) and §7 (the open defect)

This supersedes `REVIEW_REQUEST_PRODUCTION.md` for everything after commit `7f79537`.
That document still stands for the two production bug fixes it describes.

Read §7 first if you only read one section. It is the thing I am least sure about and it
is the thing most likely to break in front of a client.

---

## 1. What the client actually asked for, in their words

Recorded verbatim because the scope moved a long way from where it started, and every
later argument depends on it.

> "our goal is not exhibtion only... we want to be a custom ai native zoho/salesforce
> [much much better than them] CRM... its a end to end cusotm software for the clinet,
> inventory analysts, customer analysts, in future we will add financial analysts, where
> is leaks, gaps, adjacent products to sell, scripts for sales people to follow for xyz
> customer based on crm analytics"

> "why is the app still exhibtion only? we wanted fullscale crm, operations etc etc... we
> had call transcription planned and auto update in crm, this is exhibition app - doesnt
> look like a analytic crm, operations analytics, finance etc etc"

> "make the platform ready - client will sign up and connect later"

Plus, from the same conversation:

- Sells to **dealers and end customers both**. Products: TIJ inks, HP inks, handheld TIJ
  printers, Logal printers. Company site `bopsolutions.in`.
- **Tally on a PC, daily, during office hours.**
- Team uses **both Android and iPhone** — which matters, because iPhone does not give you
  automatic call recording, and half the call-ingestion plan assumes it does.
- Design was rejected twice: *"looks simple good but looks basic, doesn't feel like made
  with any style or taste."*

## 2. What is built, on this branch

Every item below has been driven in a browser, not merely tested. 232 tests pass,
typecheck is clean, `npm run build` and `npm run cf:build` both succeed.

**Tenant layer** (`5f5bd07`, migration 0003)
`/signup` creates an organisation and its first manager, gated on `SIGNUP_ACCESS_CODE`;
unset means the route answers 404, not 403. Email sign-in is a separate branch in
`/api/auth/signin` checking that user's own password hash — **the shared booth path is
byte-for-byte unchanged**, verified after the edit for manager, collector and wrong
password. `/settings` computes setup readiness from the org's own rows (never stored, so
it cannot go stale) and lists six connectors, each stating what it unlocks *and what the
product does without it*. Connector status is resolved from three facts — is the sync
built, did the client ask, is the credential present — so a connector requested weeks ago
and never provisioned reads "Requested", never "Connected".

**Import** (`58d9f41`, `2db083a`)
`/settings/import`. Upload → review → confirm. Money parsed on the digit string, never
through a float. Dates decided once per file; a file containing evidence of both
day-month and month-day imports nothing at all. Phones normalised to E.164 on the way in
so an incoming call can find them later. Idempotent on document number, with a
(customer, day, amount) fallback for rows that have none.

**Conversations** (`a7ead83`)
Calls matched to a customer, or refused. A switchboard shared by two group companies is
ambiguous with both named — never the first one found. Filing one by hand writes the
number onto that customer, so the queue shrinks as it is worked; verified end to end.
Transcription through the existing Gemini gateway, as its own retryable step, *after* the
record already exists.

**Analytics** (`677d065`)
`/analytics`: revenue by month, channel, industry and customer; concentration; four leak
kinds each stating its own arithmetic. Plus a per-customer call script on the record,
assembled from stored rows and the hand-authored compatibility matrix — no model writes
any of it.

**Commercial spine** (`7f79537`, migration 0002) — parties, products, machines, orders,
order lines, interactions. Reorder analytics on median and MAD.

Both migrations are **strictly additive** and applied to the **local database only**.
Neither has touched remote D1 and neither will without explicit approval.

## 3. Bugs found while building, and what each would have cost

| | What broke | Why it matters |
|---|---|---|
| L-018 | A source guard matched its own SQL comment | The guard was red against correct code; the next author disables it |
| L-019 | A test fell back to a benign fixture and asserted nothing | The one guarantee the module exists for, unguarded |
| L-020 | `/signup` prerendered static, freezing the access-code gate at build time | Signup silently impossible in production, no error anywhere |
| L-021 | A lapsed customer also reported as "still ordering, so they have not left" | Two correct rules printing a flat contradiction to a paying client |
| L-022 | The revenue chart omitted empty months | June drawn beside August reads as unbroken trading |
| — | Alias table compared raw against normalised headers | `GSTIN / UIN` — what a GST report writes — matched nothing |
| — | Placeholder-phone check compared digit steps without wrapping | `1234567890` imported as a real Delhi landline |
| — | `IN (...)` chunked at 400 against D1's 100-parameter limit | **Every import over ~400 rows returned a bare 500** |

L-021 and L-022 were green under 232 tests and wrong on the screen. That is the whole
argument for rendering the thing before believing it.

## 4. What the earlier multi-agent research found that we still have not acted on

`app/docs/PLATFORM_REVIEW.md` is an adversarial review of the four platform documents.
Its findings have largely **not** been incorporated, and several are more valuable than
what I built this week. Summarised so you can weigh them:

**Dropped, and should not have been**

- **Rate contracts and tiered price lists.** The research called this "the single
  highest-value screen for the owner". It became a nullable price column. There is no
  contract entity with validity dates, no per-dealer-tier price list, no escalation
  clause. Quotation and any quote guard both need contract price and neither can get it.
- **Dealer commercial mechanics.** `channel` exists as an enum and nothing consumes it.
  Dropped entirely: volume discount slabs, territory and channel conflict, quarterly
  rebates paid as credit notes — which the customer analytics would misclassify as
  retrospective discounts and fold into realised price, *actively wrong* — and 2%/7-day
  cash discount, which changes every receivables number.
- **Audio out.** The field-engineer persona wants audio in *and* audio out — 30–90
  minutes in a car with hands and eyes busy. Every feature aimed at him is a visual read.
- **Contact-field freshness as a computed property.** Data decay at 25–40%/yr was a
  high-confidence finding. No table carries a per-field `last_verified_at`.
- **FEFO, not FIFO.** `batch_no` and `expiry_on` ship as nullable columns; the policy
  that uses them is never stated. The columns arrive without their reason.
- **Multi-company Tally.** Nothing specifies company selection in the XML header. With
  two companies open, a relay silently exports whichever is active.

**The three highest-risk assumptions the research named**

1. **Purchase-side lead-time data probably does not exist in Tally.** SMEs of this size
   "never use order processing — they enter the tax invoice directly, because the
   accountant's job is filing GST." If purchase orders and goods receipts are the same
   story, the flagship inventory analyst returns `INSUFFICIENT_DATA` for the entire
   catalogue on day one and degrades to a stock-value report. **This is a one-line
   question nobody has asked the client.**
2. ~~**"Cloudflare free tier" will not survive the design."**~~ **RESOLVED by the client
   on 28 August:** paid compute is approved and the runtime is explicitly "for now". The
   research was right that free tier was doing structural work in the architecture; the
   answer is that we buy our way out of it rather than design around it. The anti-Queues
   decision that this assumption produced should now be revisited.
3. **Every differentiator sits on unpaid human labour from the client.** The affinity
   map, the tracker term list in four languages, the product family mapping, alias
   confirmations, a lost-reason tap at every LOST transition, cycle counts. Each is cheap
   in isolation; together they are a standing obligation on three or four people at a
   business whose defining characteristic is that nobody there will type anything.

**Whole areas nobody covered:** PDF/document rendering (five features depend on a
capability no document specifies, on a Worker, with a frozen dependency list); email as a
channel (sockets exist, nothing plugged in); the entire purchase side (no supplier module
— half of inventory is inbound); Hindi/Marathi UI; and a client-facing statement of what
we are *not* building.

**The research's own pick for most valuable next feature — which I did not do.**
Harvest the **GST e-invoice JSON now**, and ship one screen on it: last rate paid, per
party, per item. The argument is that it is the only item with an **external clock
running** — the IRP's window is six months from IRN generation, rolling, so every week of
delay permanently destroys a week of the client's line-level history. And it needs
nothing installed on the client's machine, which de-risks the entire Tally dependency
before anyone commits to it.

**I sequenced Tally sync first. The research says e-invoice harvesting beats it on both
urgency and risk. I think the research is right and I would like your read.**

## 5. My own review of this branch — what I am not happy with

- **`listCustomers` loads every delivered order for the org on each `/customers`
  render.** Correct at a few thousand rows, wrong at fifty thousand. The median cannot be
  computed in SQLite without a window function, which is a real reason, but it is not a
  reason that survives growth.
- **`/api/import` has no rate limit** while every other expensive route does.
- **Party matching collapses whitespace and case but not punctuation.** `M/s. X` and
  `M/s X` create two customers, which splits one customer's order history in half — the
  precise failure the dedup logic exists to prevent.
- **`applyCustomers` is still row-by-row** while `applyOrders` batches.
- **No test touches a database.** Every import and interaction test is a pure function
  test. Both database bugs above got through because of this, and it is the single
  biggest gap in the suite.
- **The starter catalogue is seeded from the client's website, not from their price
  list.** Good enough to demonstrate matching, not good enough to quote from — the
  connector copy says so, but it is worth you knowing.

## 6. Should we build on Twenty (github.com/twentyhq/twenty)?

The client asked. I looked at the repo rather than recalling it. **My recommendation is
no — not as a base for CardDesk — and I want you to argue with it.**

**What Twenty actually is, verified:**

| | |
|---|---|
| Version | `0.2.1` — pre-1.0 |
| Backend | NestJS, BullMQ, **PostgreSQL 16**, **Redis** |
| Frontend | React, Jotai, Linaria, Lingui |
| Build | Nx monorepo, Node `^24.5.0`, Yarn 4 |
| Self-host | Four services: server, **separate worker process**, Postgres, Redis. Docs state a **2 GB RAM minimum** |
| Licence | **AGPL-3.0** core; files marked `@license Enterprise` under a commercial licence; `twenty-ui`, the SDKs and `packages/twenty-apps` are **MIT** |
| Extensibility | Custom objects and fields **as code**, a CLI to scaffold apps, private apps published to a workspace, agents and workflows |

> **Revised 28 August, after the client moved a constraint I had leaned on.** They have
> said: *"cloudflare workers is for now — we are okay to shift or add more paid compute
> to the worker. current exhibition carddesk was a speed run."* That substantially
> weakens my first argument below, which assumed the edge deployment was fixed. I have
> left the original argument in place and marked what survives, because a recommendation
> that quietly reshapes its reasoning when a premise moves is not worth reading. The
> conclusion does not change; the reason it holds does.

**Four reasons not to adopt it as our base:**

**1. ~~The architectural mismatch is total.~~ MOSTLY WITHDRAWN.** I argued that adopting
Twenty meant abandoning the edge deployment and becoming a company that administers a VPS
for an SME. With servers and paid compute explicitly on the table, that cost is one we
have said we will pay, and managed Postgres plus managed Redis plus a container host make
it ordinary rather than heroic. **What survives is smaller and still true:** it is four
services to keep patched and upgraded per client instead of a Worker, and Twenty pins
Node `^24.5.0` and Yarn 4, so their runtime choices become ours. That is a real cost, not
a disqualifying one. Anyone weighing this should treat argument 1 as roughly neutral now
and decide on arguments 2 and 4.

**2. AGPL-3.0 on the core is a real constraint, not a footnote — and with argument 1
withdrawn this becomes the load-bearing one.** There is an AGPL §7
additional permission that lets you build apps on Twenty's *published APIs and SDKs*
under proprietary terms — but explicitly only if you do not modify Twenty itself or
incorporate its source. Our differentiators are not apps sitting politely on an API. IST
day boundaries, median/MAD reorder timing, refusing to guess which customer a call
belongs to, Indian money parsing, the TIJ compatibility matrix — several of those are
changes to how records and metrics are *computed*. Modify the core and we owe source to
every network user, which for a bespoke client system is a conversation nobody wants to
have late.

To be fair to the other side: it is *possible* our differentiators fit inside the §7
exception — custom objects for machines and cartridges, our analytics as a service
reading their GraphQL API, the call matcher as an app. I have not proven they cannot.
Anyone who wants to argue for adoption should argue exactly that, feature by feature,
because it is the only version of the case that survives the licence.

**3. `0.2.1` means the client's operations track someone else's breaking changes.** For a
business system a client runs their revenue on, that is a real cost with no offsetting
benefit to them.

**4. Twenty gives us the part we already have, and none of the part that is hard.** What
would actually be worth buying is generic CRM plumbing — custom objects, views,
pipelines, permissions. We would still have to write every single differentiator
ourselves, and we would write it inside an unfamiliar 17-package Nx monorepo instead of
in ~250 lines of TypeScript we understand.

**What I would genuinely take from them:**

- **Read their custom-objects/field-metadata model.** Worth an afternoon. Our own "the
  client wants a custom field" moment is coming and they have solved it thoughtfully.
- **`twenty-ui` is MIT** — usable without AGPL contamination if we ever want components.
- Their **objects-and-fields-as-code plus a scaffolding CLI** is a good shape to copy for
  our own extensibility story.
- If a *different, future* client's requirement is genuinely "a generic CRM with custom
  objects and pipelines" rather than "the ink reorder problem", Twenty self-hosted is a
  defensible answer for them. It is not the answer for BOP.

**The strategic question underneath, which is the client's to settle:** are we building a
**product** — one deep vertical for industrial consumable suppliers, where the moat is
knowing that a BENTSAI B10 takes specific cartridges — or a **platform**, a generic CRM we
configure per client? Twenty only makes sense for the second. Everything built so far
assumes the first, and the first is the one Zoho cannot follow us into.

## 7. The open defect I want your opinion on

> **Updated:** paid compute is now approved, so Cloudflare Queues is available and the
> "is this a paid-tier problem?" question below is answered — it is, and we may take it.
> The remaining question is whether a job queue or client-driven resumable chunks is the
> right shape. My view is now: chunks first, because they need no account configuration
> and work identically on either runtime, with Queues as the follow-up if files get large.

**Bulk import is correct and too slow.** 200 orders import cleanly, no failures, in
**27 seconds** on the local dev server against miniflare. I have not measured it against
real D1, and I am not going to guess at that number.

Either way the shape is wrong: four thousand rows is minutes, and a Worker has a request
budget long before that. A bulk import belongs behind a job — Cloudflare Queues, or
chunked client-driven batches with resumable progress — not inside a single request.

Three things I want your read on:

1. Is this a Queues problem (paid tier, which §4 says we probably need anyway), or a
   chunk-and-resume-from-the-browser problem?
2. Should the importer write straight to D1 at all, or stage to R2 and drain?
3. Am I wrong that it is unacceptable? If real client files are 300 rows rather than
   4,000, this is a non-issue and I have mis-sized it.

## 8. What I am asking you to review

Please add your comments **inline in this file** under each heading, or as
`handoff/REVIEW_RESPONSE_2.md`.

1. **The auth change** in `src/app/api/auth/signin/route.ts`. The booth path is live at
   exhibitions. I believe it is untouched and I verified it three ways — but you own
   production and I would rather you checked than trusted me.
2. **Migration 0003.** Additive, but it is your database.
3. **§6, Twenty.** I have argued one side. If you think adopting it is right, say so — I
   would rather be corrected now than after we have written another ten thousand lines.
4. **§7, the import defect.**
5. **§4** — specifically whether GST e-invoice harvesting should jump the queue ahead of
   Tally sync. There is a clock running on that data and I have not acted on it.
6. **Anything in §5** you think I have under-rated.

**Two things blocked on the client, not on us:** approval to apply migrations 0002 and
0003 to remote D1, and a real `SIGNUP_ACCESS_CODE`. Locally it is `carddesk-2026` in
`.env.local`, which is not committed.

---

### Reviewer comments

*(add below)*
