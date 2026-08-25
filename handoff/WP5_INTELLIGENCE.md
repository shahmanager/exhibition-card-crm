# WP5 — Ask Your Leads, review queue, export, day report

**Assigned:** Antigravity · Sonnet 4.6 (wave 3) — reasoning-heavy, and it depends on the other packages landing first.
**Depends on:** WP1 queries, WP3 model client, WP4's stub pages at `/ask` and `/review`.

This package holds the feature the client actually reacts to. The dashboard is
table stakes; asking a database a question in English and getting a real answer is the
thing that gets repeated to another business owner.

## Read before you start

`docs/SPEC_AI_PIPELINE.md` §4 · `docs/SPEC_DESIGN.md` · `docs/AGENT_RULES.md` ·
`src/types/index.ts`

## What a person can do when you are finished

The owner types "who should I call first tomorrow and why" and gets a short written
answer naming four real leads with reasons, the matching cards listed underneath, and a
line showing how the question was interpreted. They clear 12 flagged leads in under a
minute. They export a CSV and screenshot a day report to send to their sales head.

## 1. Ask Your Leads

**Three steps, and the split is the whole design.** Do not stuff lead rows into a
prompt and ask for an answer — it stops working past a few dozen leads and it invents
people who were never at the stand.

1. **Interpret** — the model turns the question into a structured filter (temperature,
   stage, city, date range, collector, free-text terms). Schema-bound structured output.
2. **Query** — run that filter as real SQL. **This is the source of truth.**
3. **Answer** — hand the model *only the returned rows* and ask for prose. Instruct it
   plainly: if the rows are empty, say nothing matched and suggest a broader question.
   It must never name a lead outside the rows it was given.

Return `interpretation` and render it under the answer. An answer the manager cannot
audit is one they will not trust a second time — and they will test you with a question
they already know the answer to.

Must handle at least: *who are the hot leads from Pune* · *everyone who asked about
pricing* · *which leads want delivery this month* · *summarise today* · *who should I
call first tomorrow and why*.

**UI:** a prominent search-style bar — `Ask about your leads…`. Four tappable example
questions when empty. The answer in body text, then the matching `LeadSummary` cards
using WP4's existing card component. Streaming the answer is worth it here; it makes
the feature feel alive rather than slow.

## 2. Review queue

A lead lands here when any field came back LOW confidence, extraction failed, or a
duplicate was detected. Badge count in the nav.

Make it a fast swipe-through, not a form: card photo on top, only the uncertain fields
below highlighted in amber, each tap-to-fix, `Looks good` advances to the next.
**Target five seconds per lead.** If reviewing is slower than re-typing the card, the
feature has failed and nobody will use it.

Duplicates get their own layout: both leads side by side, phrased in human words —
*"Ramesh already saved this card at 11:04 today"* — with `Merge` and `Keep both`.

## 3. Export

`GET /api/export?format=csv` honouring the same filters as the lead list. Every
extracted and AI field, plus captured-by and timestamps. UTF-8 with BOM so Excel does
not mangle Devanagari names — a small detail that decides whether the client trusts the
export.

## 4. Day report

A page the owner will screenshot and forward: total leads, hot list with the reason for
each, top interests, leads per hour, and a suggested call order for tomorrow with a
one-line justification per lead. Lay it out to be readable as an image, not just on a
screen. Print stylesheet worth 20 minutes.

## Pitfalls

- Never let the answering model see leads the SQL did not return. That is the entire
  guard against fabrication.
- Scope every query to the session's `orgId`. An Ask query is still a query.
- The interpret step will sometimes read a question wrongly. That is acceptable **only
  because** `interpretation` is displayed. Do not hide it to make the UI cleaner.
- Cache nothing. A manager asking the same question twice expects the newer answer.

## Definition of done

Run all five example questions against a database of at least 50 varied seeded leads
and paste the actual question-and-answer pairs into `handoff/REPORT_WP5.md`. Include at
least one question whose correct answer is "nothing matched" and show that it says so
rather than inventing a lead. That negative case is the one worth proving.
