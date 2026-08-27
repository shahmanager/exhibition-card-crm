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

**Still needed before building it:** whether the PC is always-on, who owns its uptime,
and whether more than one Tally company is open (the relay exports whichever company is
active unless the company is named in the XML request header — an unresolved gap flagged
in `PLATFORM_REVIEW.md` §1).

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

## Still open — blocking

Ordered by how much they change the plan.

| # | Question | Blocks |
|---|---|---|
| 1 | Retention for call audio and transcripts, given the burden-of-proof requirement | Any auto-deletion; Phase 7 storage sizing |
| 2 | Which handsets does the field team carry — Android OEM mix, and any iPhones? | Whether call ingestion covers the team or a subset |
| 3 | How many years of Tally history, how many active parties and SKUs? | Every analytics sufficiency gate; whether Phase 8 ships as data or as "insufficient data" |
| 4 | What are the real pipeline stages this business uses? | `leads.stage` is a SQLite CHECK enum; changing it later needs a table rebuild |
| 5 | Who authors the product alias table and the 150–200 row affinity map? | Product normalisation has no ground truth without a named person |
| 6 | Is the Tally PC always-on, and is more than one company open in it? | Relay reliability and correctness |
| 7 | Does the client run a dealer/distributor channel? | Whether customer analytics are structurally blind to secondary sales |
| 8 | Is the client Udyam-registered, and as micro or small? | Whether the 43B(h) 45-day payment line exists at all |
| 9 | Which WhatsApp number, and does the client accept that personal-number threads are not capturable? | Phase 3 scope |
| 10 | Is there a service/AMC arm with engineers visiting sites? | Whether Phase 8 is worth building at all |
