# WP4 — Desk Mode UI

**Assigned:** Antigravity · Sonnet 4.6 (wave 2) — strongest available model on visual polish, and this is
the package the client’s first impression rests on.
**Depends on:** WP0 scaffold, WP1 read APIs. Build against `src/types/index.ts` — you
do not need WP1 finished, only its contract.

## Read before you start

`docs/SPEC_DESIGN.md` — follow it literally, it is not advice ·
`docs/AGENT_RULES.md` (rules 3 and 6 especially) · `docs/SPEC_API.md` ·
`src/types/index.ts`

## What a person can do when you are finished

The owner opens a laptop at 8pm, sees 140 leads captured today with 22 marked hot, taps
the Hot filter, opens the top lead, reads that they want 200 units by Diwali, fixes a
mis-read phone number in one tap, moves them to Contacted, and taps WhatsApp to message
them. It looks like a product they would pay for.

## The bar

The client judges this in ten seconds. Linear / Raycast / Stripe Dashboard: calm,
generous whitespace, almost no borders, one accent colour, nothing decorative. Use the
tokens in SPEC_DESIGN. **Do not introduce a colour, a font size, or a second accent.**

## Screens

**Shell.** Sidebar (or top bar under 768px): Dashboard · Review · Ask · Team · Settings.
Max content width 1200px, centred. Full dark mode via `prefers-color-scheme`.

**You must ship stub pages at `/ask` and `/review`** so WP5 has somewhere to land — then
do not touch those two files again. That is the only seam between your package and
theirs.

**Dashboard.** A row of stat tiles across the top: total today, hot count, needs review,
leads per hour. Big tabular number, small muted label, no chart junk, no gauges.

Below: filter chips (All · Hot · Warm · Cold · Needs follow-up · Review), a search box,
and the lead list. Each lead card shows name, company, temperature pill, the one-line AI
summary, and relative capture time. A toggle switches to a dense sortable table with
inline editing.

Poll `/api/leads` and `/api/stats/today` every 15s while the tab is visible. Pause when
hidden — a laptop left open overnight should not hammer the free tier.

**Lead detail.** Every field editable inline in one tap — extraction *will* be wrong
sometimes and correcting it must be trivial. The card photo, tappable to zoom. The
original note in the spoken language plus the English translation plus the AI's
structured read, visually distinguished from each other. Pipeline selector
New → Contacted → Qualified → Won / Lost. An append-only timestamped activity timeline.
Action buttons: Call (`tel:`), WhatsApp (`wa.me` pre-filled), Email (`mailto:`),
Save Contact (`.vcf`), and Draft follow-up (WP3's endpoint) shown in an editable box
with a Copy button — **nothing sends automatically**.

**Team.** Live lead count per collector, last sync time, and a clear alert when someone
has not synced in 30 minutes. Phrase it as a problem to act on: *"Ramesh's phone hasn't
sent anything since 2:40pm — check his network."*

## The state that will crash your code

A lead can exist with a photo and audio but **no name, no company, no score** — normal
for its first ten seconds, permanent if extraction failed (D5). Every card, cell,
sorted column and detail field must render sensibly.

Show it as a skeleton row with a small `Reading card…` label while `PENDING`. For
`FAILED`, show the card photo, the note, an honest `Couldn't read this card` and a
Retry button — plus the real error text, because this is Desk Mode and the manager is
allowed to see it (rule 4).

A crash on `lead.fullName` being null is the single most likely bug in this codebase.
Guard every access.

## Empty states

Designed, not blank: muted 40px line icon, one real sentence, primary action. The
zero-lead dashboard is what the client sees first — it must look intentional and
inviting. *"No leads yet. Hand a phone to your team and start capturing."* Never
"No data".

## Motion

150ms taps, 250ms transitions, 30ms list stagger capped at 10 items. Skeletons, never
spinners, never a blank screen. Respect `prefers-reduced-motion`.

## Definition of done

Every screen verified at 375px, 768px and 1280px, in **both** light and dark, with:
zero leads · one PENDING lead · one FAILED lead · 200 leads. Screenshots of the 375px
dark-mode dashboard and the lead detail page in `handoff/REPORT_WP4.md`.

Those four data states are where this package breaks. Do not report done without
having looked at all four.
