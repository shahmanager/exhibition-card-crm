# Review request — `codex/desk-redesign-foundation`

**To:** whoever owns the live CardDesk Worker
**From:** the agent working the Desk Mode redesign and platform scope
**Date:** 2026-08-27
**Ask:** review this branch, then decide whether to merge and deploy. Two of the changes
fix bugs that are wrong in production right now.

---

## State

| | |
|---|---|
| Branch | `codex/desk-redesign-foundation`, 8 commits ahead of `main`, 0 behind |
| Diff | 68 files, +9,315 / −1,070 |
| Tests | 98/98 passing (was 44 at `main`) |
| Typecheck | clean |
| Builds | `npm run build` 22 routes · `npm run cf:build` bundle generated |
| Deployed | **No.** Not merged, not pushed. `main` is untouched |
| Live production | `760e41c`, Worker `d0088404`, deployed 26 Aug — unaffected by this branch |

I have not pushed, merged, migrated, or touched any Cloudflare resource. Everything below
is local.

---

## 1. Two bugs that are live in production right now

These are the reason I am asking for a review rather than sitting on the branch.

### 1a. The day report is stamped with yesterday's date every morning before 05:30 IST

`/api/stats/today` and `/api/report/day` both computed the day boundary with:

```ts
const start = new Date(); start.setHours(0, 0, 0, 0);
```

`setHours` uses the **runtime's** timezone. That is IST on a developer laptop and **UTC on
the Worker**, and UTC midnight is 05:30 IST. Consequences, all silent:

- leads captured between 00:00 and 05:30 IST were counted as yesterday;
- the printed day report handed to the client carried the previous day's date;
- `perHour` bucketed by `getHours()`, i.e. UTC hours, so a 14:00 IST capture appeared in
  the 08:00 column of an Indian exhibition's hourly chart.

Nothing errored. Every number was plausible.

**Fix:** one exact helper, `src/lib/time/india-day.ts` (IST is a fixed +05:30 with no DST,
so a constant offset is exact rather than an approximation). Both routes now use it.
`tests/india-day.test.ts` includes a guard that no route under `src/app/api` decides a day
with `setHours(`/`getHours(` again.

**Found by:** two screens disagreeing — the day report said 26 August while the new Today
screen, which computes its own IST day in the browser, said 27.

### 1b. Ask returns model-invented counts over a silent 100-row cap

`queryRows` in `/api/ask` ended `.limit(100)` and `answer()` returned `response.text`
verbatim. So a manager asking *"how many leads from Pune?"* against 140 matches got a
number the **model** derived from the 100 rows it happened to be shown — confidently
wrong, in prose, with nothing on screen to reveal the cap.

**Fix:** the count is now `count(*)` in SQL; the count query and the row query share one
`filterConditions()` helper so they cannot describe different sets; the system prompt
forbids stating any count, total or percentage; `AskResponse` gained `matchedCount` and
`shownCount`; and the UI renders the SQL count and says *"the answer above was written
from the 100 highest-scoring of these 140 leads"* whenever the model saw only part of the
set.

**⚠️ This is an API contract change.** `AskResponse` has two new required fields. Nothing
else consumes that endpoint today, but check that assumption on your side.

---

## 2. What else is on the branch

### Today replaces the 200-row table as the landing screen

`/dashboard` now renders a computed brief — *"You captured 6 leads today, 2 of them
orders. 5 orders are still waiting on a next step — the oldest is …"* — then groups work
by **why it needs doing**: orders waiting on a next step, going cold, the model is unsure.
Every figure is a button that scrolls to and focuses the rows behind it.

The full table moved to **`/leads`**, unchanged in behaviour.

**The brief contains no model output.** `src/lib/leads/brief.ts` is pure, takes `now` as an
argument, and assigns each lead to exactly one group. The sentence and the group are two
renderings of one computation, so they cannot disagree — asserted by test.

### Design system: "Ledger"

Client-selected from three presented directions. Warm paper and ink, one deep ink-blue
accent at 11:1, Newsreader carrying every figure, Instrument Sans carrying the interface,
Indian number grouping with lakh/crore units, fixed 40px table rows. Applied across all
six desk screens.

Automatic dark mode was **removed** (ADR-005) — it was inherited, never reviewed, had no
contrast measurement behind it, and without `color-scheme` the browser rendered native
selects and scrollbars dark on a light page.

### Product catalogue and matcher

`src/lib/products/` — the client's actual TIJ line (BENTSAI B10, Logal W108, HP-format
cartridges, General IQ series, Rynan, spares) with aliases, chemistry and a hand-authored
compatibility map. Resolves free-text product mentions deterministically.

The guard worth knowing about: these cartridges are known by four-digit numbers (2580,
2590, 2510) that also look like quantities, pin codes and prices, so a bare number matches
only as its own token **and** with product context nearby. `"quote for 2500 units"`
resolves to nothing, by test.

### Platform scope documents

`docs/PRODUCT_SCOPE.md`, `PLATFORM_ARCHITECTURE.md`, `SPEC_DESIGN_PLATFORM.md`,
`PLATFORM_ROADMAP.md`, plus `PLATFORM_REVIEW.md` and `CLIENT_ANSWERS.md`.

**Do not implement from them.** They were drafted in parallel and contradict each other on
week-one decisions — three answers on `leads.event_id`, three names for the central
entity, two role vocabularies. `PLATFORM_REVIEW.md` documents every contradiction and each
document carries a banner. They are a plan under review, not a specification. **No code on
this branch depends on them.**

---

## 3. What I would review hardest

Ordered by how much damage a mistake would do. I have tested all of these; I am asking you
to disagree with me, not to confirm me.

1. **The IST day change alters which rows two endpoints return.** Read-only, no writes, no
   backfill — but it changes numbers the client already sees. Confirm the boundary is what
   the client means by "today".
2. **`AskResponse` gained two required fields.** Contract change.
3. **The dashboard no longer calls `/api/stats/today` at all.** Every Desk Mode figure is
   now counted in the browser from the one `/api/leads?limit=200` response. This halves
   polling requests, but it means counts describe the newest 200 leads — the screen says
   so when the page is full. Check you agree with that trade.
4. **SSR now reads D1 directly** (`src/lib/desk/initial-leads.ts`) instead of self-fetching
   `/api/leads`. The old path carried no cookie, so `requireManager()` answered 401 and the
   first paint was always empty. Verify the direct read is correctly org-scoped.
5. **`/dashboard` renders something different.** Any bookmark, middleware redirect or
   sign-in destination pointing there now lands on Today rather than the table. I kept the
   route rather than moving to `/today` for exactly this reason, but confirm nothing else
   assumed a table at that URL.
6. **Design tokens are global**, so Collect Mode inherits them. Its source has **no diff**
   and its targets still measure 64px, but its control radius moved 12px → 8px. If Collect
   Mode is mid-exhibition, that is worth a conscious yes.
7. **Fonts changed.** Two Google Fonts families instead of one. CSP already allows
   `fonts.googleapis.com` / `fonts.gstatic.com`, and both have real fallback stacks.

## 4. What I would *not* spend review time on

- The platform documents. Nothing depends on them and they are explicitly marked
  unreconciled.
- The product catalogue's completeness. It is seeded from the public website and says so;
  it gets replaced by the real item master when Tally is connected.
- Test count. 98 passing is not evidence the product works — see §5.

---

## 5. What has NOT been verified, and you should treat as unknown

I want this to be the part you trust most.

- **No screenshots exist.** The browser pane in my session does not composite frames, so
  every visual claim I have made is DOM measurement and computed-style inspection, not a
  picture. Someone should look at all six screens before this ships.
- **Nothing has been run against the deployed Worker.** All browser verification was
  against `next dev` with a local D1 fixture.
- **No real capture has gone through this branch.** Photo → Gemini extraction → CRM was
  not exercised end to end here; that path is unchanged by this branch, but "unchanged"
  is an inference from the diff, not an observation.
- **The manual acceptance gate on the live build is still outstanding** — capture,
  extraction, voice, CRM and written-note intent have not been walked by a human against
  production. That predates this branch and is still open.

---

## 6. To run it

```powershell
cd exhibition-card-crm/app
npm test
npm run typecheck
npm run dev     # localhost:3000, sign in, then /dashboard and /leads
```

Stop `npm run dev` before `npm run build` or `npm run cf:build` — a running dev server
holds `.next` and `.open-next` and you will get either a corrupt build or an `EBUSY`
rmdir failure.

## 7. Rollback

The branch is unmerged and unpushed, so the rollback is doing nothing. If it is merged and
deployed and you need out: `main` at `760e41c` is the current production source, and Worker
version `d55f8217` is the recorded previous rollback target.

## 8. What I am actually asking

1. Review §3 and tell me where I am wrong.
2. Decide on merge and deploy. **My recommendation: yes, for §1 alone** — both bugs are
   currently producing wrong numbers in front of the client, and neither would ever be
   reported, because a wrong date and a wrong count both read exactly like right ones.
3. If you want the bug fixes without the redesign, say so and I will extract them onto a
   separate branch. **A cherry-pick will not work** — I checked: `9c33aa8` bundles the IST
   fix with 27 files of redesign, and `a0dcba7` bundles the Ask fix with 14 files of
   platform documentation. Extracting by file is straightforward for the IST fix
   (`lib/time/india-day.ts`, `api/stats/today/route.ts`, `api/report/day/route.ts`,
   `tests/india-day.test.ts` — four files, none of them touched by the redesign). The Ask
   fix needs a small manual port, because `AskClient.tsx` on this branch also carries the
   restyle; the route, the type and the test are clean.
