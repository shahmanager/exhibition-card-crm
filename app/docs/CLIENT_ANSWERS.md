# CLIENT_ANSWERS.md — what the client has actually confirmed

**Status:** authoritative. Where this file and a platform document disagree, this file wins.
**Audience:** anyone about to implement from `PLATFORM_ROADMAP.md` or `PRODUCT_SCOPE.md`.

The four platform documents carry 32 open questions. This file records the answers as
they arrive, with the date and what each one unblocks or kills. An unanswered question
stays unanswered here — absence of a row is not a "no".

---

## Answered 2026-08-27

### 1. Tally runs on a PC the client owns — **not** TallyPrime Cloud Access

**Unblocks:** the entire relay design (`SP-1`), and with it Phases 1, 4, 5 and 6 of the
roadmap. This was the single largest architectural risk in `PLATFORM_ARCHITECTURE.md`;
Cloud Access would have voided the design outright.

**Still needed before building it:** whether more than one Tally company is open on that
PC — the relay exports whichever is active unless the company is named in the XML request
header, an unresolved gap flagged in `PLATFORM_REVIEW.md` §1. Uptime is answered in §7
below: office hours only.

### 2. No cloud telephony. Call recordings come off the salespeople's phones

**Kills:** every cloud-telephony feature — virtual numbers, IVR, server-side recording,
call metadata from a provider webhook, and the provider-side "missed call" signal.

**Replaces it with:** phone-recorded audio synced to Google Drive, which CardDesk polls.
This is a genuinely different ingestion path with different failure modes, and it is
**not** what `PLATFORM_ARCHITECTURE.md` §5 specifies. That section must be rewritten
before implementation. See `CALL_INGESTION_DRIVE.md` for the design and its limits.

**The material differences from cloud telephony:**

| | Cloud telephony | Phone → Drive |
|---|---|---|
| Who is recorded | Every call on the virtual number | Only calls on phones that support and enable recording |
| Coverage guarantee | Complete | **None** — depends on handset make, OS version, and region |
| Direction / duration / ring time | Structured, from the provider | Inferred from the filename, or absent |
| Caller number | Structured | Usually in the filename, format varies by OEM |
| Missed calls | Captured | **Invisible** |
| iPhone | Works | Effectively does not work |
| Latency | Seconds | Minutes to hours, and only on Wi-Fi if configured that way |
| Cost | Per-minute | Zero |
| Customer-facing change | Must learn a new number | None |

### 3. Recording consent is settled — internal tool, announcement already made

Recordings are also wanted as **burden of proof** in commercial disputes.

**Unblocks:** Phase 7 conversation intelligence in full.

**Changes the retention design.** `PRODUCT_SCOPE.md` proposed 90 days for call audio.
Evidence held for burden of proof must survive the dispute, and a commercial dispute in
India can run past the three-year Limitation Act window for contracts. **Do not implement
the 90-day audio clock.** Retention needs re-proposing against the proof requirement, and
still needs the owner's explicit sign-off before anything auto-deletes — deleting evidence
the owner assumed was permanent is unrecoverable.

### 4. No commission model. Sales is not the only user

Users are field sales, inside sales/operations, accounts, and the owner.

**Kills:** `SE-4` "My Numbers", every incentive calculation, and every rep leaderboard or
ranking feature in the catalogue.

**Confirms invariant I4** (everyone gets a login) as the correct instinct rather than a
generous one: the product is an operations tool used across four functions, not a sales
performance system. Features should be scoped by *role need*, not by who is on quota.
Anything phrased as "rep performance" should be reread as "where is work stuck".

---

## Answered 2026-08-27 (second round)

### 5. The client is Bright Office Products / Batch Coding Solutions

Source: `bopsolutions.in`, read 2026-08-27. Contact on site: +91 99674 80780,
brightofficeproducts@gmail.com.

**They sell industrial batch-coding equipment and — far more importantly — its
consumables.**

| Line | Detail |
|---|---|
| Handheld / mini TIJ printers | 12.7 mm and 1-inch (25.4 mm) print heights; BENTSAI B10; Logal W108 industrial |
| Ink cartridges | Solvent, aqua (water-based), UV-curable |
| Cartridge brands | HP (2510, 2590, 2580, 1918, 2531), General (IQ800, IQ880, IQ314s, IQ130), Rynan |
| Spares and accessories | Handheld printer displays, inkjet printer spares |
| Industries served | Furniture and woodworking, FMCG, pharmaceuticals, logistics and e-commerce, smart cards, corrugated/secondary packaging |
| Positioning | Genuine original TIJ cartridges, same-day dispatch, warranty support |

**This reorders the entire roadmap, and it is the most consequential thing learned so
far.** The platform documents were written against a generic "industrial SME" and
assumed the analytics layer was a late-phase luxury. It is not. This is a razor-and-blades
consumables business:

1. **A printer sold is a cartridge annuity.** Every machine in the field consumes a
   specific cartridge type — solvent, aqua or UV, at a specific print height, for a
   specific printer model. The installed base *determines* the reorder catalogue.
   `PRODUCT_SCOPE.md` promised a `machines` table in the identity spine and
   `PLATFORM_ARCHITECTURE.md` dropped it entirely (flagged in `PLATFORM_REVIEW.md` §2B).
   **That table is not optional here — it is the spine of the commercial product.**
2. **Reorder-interval modelling is the core feature, not phase eight.** Consumables have
   a measurable rhythm: a customer running one shift on one printer burns cartridges at a
   predictable rate. A customer whose reorder interval slips is either running less or
   buying elsewhere, and both are worth a phone call the week it happens. This is the
   single highest-value thing CardDesk can compute, and it needs only order history and
   an installed-base link.
3. **Cross-sell is concrete and hand-mappable.** Printer model → compatible cartridge
   types → substrate-appropriate ink (solvent for non-porous, aqua for corrugated) →
   spares (displays, print heads). The 150–200 row affinity map the roadmap asks for is
   not an abstract exercise; it is this company's actual compatibility matrix, and it
   probably already exists in someone's head or in a PDF.
4. **SKU count is likely low hundreds, not thousands.** Good news: hand-curated product
   aliases and affinity are tractable in an afternoon, and analytics thresholds will be
   reached far sooner than the documents assumed.
5. **Industry segment is a real analytic dimension.** Pharma, FMCG, furniture and
   corrugated buy different ink chemistries for different substrates. Segment-level demand
   is answerable and useful, which the generic plan never considered.

### 6. Both dealers and end customers

**Confirms the channel blind spot as real.** CardDesk will see what shipped *to* a
dealer, never what the dealer resold. Any customer analytic must label that gap rather
than imply completeness — a dealer's reorder rhythm measures the dealer's stocking
policy, not end demand.

Practical consequence: `parties.channel_type` must be populated from day one and every
demand metric must be reported per channel, never pooled. Pooling dealer and direct
volumes produces a demand curve that is wrong in both directions.

### 7. Tally PC is on daily, during office hours only

**Not always-on.** The relay design must therefore:

- treat the PC as an intermittent peer, not a server — every sync is resumable and
  idempotent, and a missed window is normal rather than an incident;
- run its heavy work during office hours, not at 2am, which inverts the usual nightly
  batch assumption in `PLATFORM_ARCHITECTURE.md` §6.3;
- surface "last synced at" on every Tally-derived figure (invariant I6 already requires
  this) and raise an operational alert only after the PC has been absent for longer than
  a working day — not after a few hours.

### 8. The team uses **both Android and iPhone**

**The call-recording coverage hole is real and it is not an edge case.**
`CALL_INGESTION_DRIVE.md` §4 warned that iPhones cannot be covered by any recorder; that
is now a confirmed, live gap rather than a hypothetical.

Consequences that must be designed for rather than discovered:

- The handset audit is now the **first** task for call ingestion, and it produces a
  number — how many of the team are actually capturable — that the client should see
  before any of this is built.
- Every interaction timeline must state **which contacts are covered by recording**. An
  iPhone salesperson's calls are invisible, and invisible must never render identically
  to "no calls were made".
- Options for the iPhone half, none of them free: issue an Android handset to
  field staff who do most of the phoning; accept iPhone users as manual-entry only; or
  revisit cloud telephony for that subset alone. **This is a decision for the client, and
  it should be put to them with the coverage number attached.**

---

## Still open — blocking

Ordered by how much they change the plan.

| # | Question | Blocks |
|---|---|---|
| 1 | Retention for call audio and transcripts, given the burden-of-proof requirement | Any auto-deletion; Phase 7 storage sizing |
| 2 | **Which specific handsets**, and what to do about the iPhone half — issue Android, accept manual entry, or cloud telephony for that subset? | Whether call ingestion covers the team or a subset |
| 3 | How many years of Tally history, how many active parties and SKUs? | Every analytics sufficiency gate; whether Phase 8 ships as data or as "insufficient data" |
| 4 | What are the real pipeline stages this business uses? | `leads.stage` is a SQLite CHECK enum; changing it later needs a table rebuild |
| 5 | Who authors the product alias table and the 150–200 row affinity map? | Product normalisation has no ground truth without a named person |
| 6 | Is more than one Tally company open on that PC? | Relay correctness — it exports whichever is active |
| 7 | Roughly what share of volume is dealer vs direct? | How prominently the channel blind spot must be labelled |
| 8 | Is the client Udyam-registered, and as micro or small? | Whether the 43B(h) 45-day payment line exists at all |
| 9 | Which WhatsApp number, and does the client accept that personal-number threads are not capturable? | Phase 3 scope |
| 10 | Is there a service/AMC arm with engineers visiting sites? | Whether Phase 8 is worth building at all |
