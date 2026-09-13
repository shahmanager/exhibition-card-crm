# Learning log

Append reusable lessons from mistakes, escaped bugs, false assumptions, or surprising
platform behavior. Never delete history. Redact client data and secrets.

## L-010 — Deployment builds need an isolated checkout when agents share a repository

- Mistake: a production build ran in the shared checkout while another task switched to
  a design branch. The switch removed `.open-next`/Next trace artifacts mid-build, causing
  `ENOENT` before upload.
- Root cause: branch state and generated build directories are workspace-global even when
  conversations/tasks are logically separate.
- Rule: run production build/deploy from a dedicated Git worktree pinned to the pushed
  release commit. Other agents may continue safely in their own checkout/worktree.
- Recovery proof: isolated worktree at `760e41c` built and deployed Worker
  `d0088404-f0e2-47c5-8454-df8212cb40f0`; live smoke passed.

## L-001 — Browser/Node success does not prove Cloudflare Worker compatibility

- Mistake: CommonJS `require()` remained in ESM Worker paths. Errors were swallowed,
  so leads reached DONE with null extraction instead of obvious failure.
- Root cause: tests passed without executing the bundled Worker path; error handling
  converted a runtime crash into apparently empty AI output.
- Rule: no CommonJS `require()` in Worker code; run OpenNext build and exercise core
  Worker paths. Never swallow an error that changes DONE/FAILED truth.
- Regression: `tests/worker-boundaries.test.ts` and pipeline reliability tests.

## L-002 — Presence of a cookie is not authentication

- Mistake: stale session cookie could render a working capture screen while every API
  call returned 401, misleading collector that data was merely waiting to sync.
- Root cause: middleware/UI checked cookie existence, not a valid server session.
- Rule: protected pages and APIs use authoritative session validation; capture must
  distinguish unauthenticated from offline/queued.
- Regression: middleware/auth/login tests and server guards.

## L-003 — Serverless storage visibility cannot be assumed immediately

- Mistake: AI processing read KV immediately after upload and could permanently finish
  without the card image when first read returned null.
- Root cause: request lifecycle and storage visibility assumptions were stronger than
  platform behavior.
- Rule: bounded read-after-write retry and explicit failure/review; never treat a null
  first read as “model found nothing.”
- Regression: `tests/storage-reliability.test.ts`.

## L-004 — Network “online” is not the same as responsive

- Mistake: save awaited queue drain without timeout. A stalled hall network froze
  Collect Mode on “sending,” blocking next visitor.
- Root cause: only offline/rejected fetch was considered; hung fetch was not.
- Rule: local enqueue first, bounded abortable drain, return operator control promptly.
- Regression: `tests/capture-reliability.test.ts`.

## L-005 — Shared batch context can corrupt every record

- Mistake: one voice note could be attached to multiple selected cards, assigning one
  visitor’s conversation to several companies.
- Root cause: batch UI reused shared state without proving one-to-one ownership.
- Rule: batch photo capture disables voice; per-lead evidence needs explicit mapping.
- Regression: batch/capture reliability tests.

## L-006 — Concurrency can consume free-tier quota and duplicate side effects

- Mistake: save, interval, online, and focus triggers could drain IndexedDB concurrently,
  duplicating KV writes and API work.
- Root cause: independent recovery triggers had no shared in-flight mutex.
- Rule: all triggers join one active drain promise; idempotency remains required because
  mutex is device-local.
- Regression: queue source contract in capture reliability tests.

## L-007 — Security headers need real-browser compatibility proof

- Mistake: first CSP hardening blocked the application’s Google font resources.
- Root cause: policy was written from intended origins without inspecting actual browser
  requests.
- Rule: use narrow allowlists, then inspect console/network in a real browser after CSP
  changes. Do not loosen to `*` to hide mistakes.
- Regression: security header test plus automated Edge workflow.

## L-008 — Passing tests can miss the product’s core feature

- Mistake: an earlier suite passed while no test executed image upload → storage → AI →
  CRM persistence.
- Root cause: tests favored helpers/static contracts over a critical vertical flow.
- Rule: maintain unit/static tests, but release requires at least one vertical browser or
  integration proof for login, capture, persistence, processing, and CRM display.
- Prevention: release gate in `AGENTS.md`; browser test evidence in project log.

## L-009 — Documentation can become a data-loss bug

- Mistake: deployment guide still claimed seven-day media expiry after code removed TTL.
- Root cause: behavior changed without updating operations documentation.
- Rule: code/config changes update relevant docs in same commit; retention always gets an
  ADR/status update.
- Prevention: documentation contract and stale-string scans.

## L-010 — A scripted `.focus()` cannot prove a focus ring is visible

- Mistake: verified the new shared focus treatment by calling `element.focus()` from the
  console and reading `getComputedStyle().outlineColor`. Every control reported
  `rgba(0, 0, 0, 0)`, which looked like the whole accessibility gate had failed.
- Root cause: the ring is defined on `:focus-visible`. A programmatic focus after a mouse
  click does not match that pseudo-class, so the measurement was of the resting state,
  not the focused one. The ring was correct the entire time.
- Rule: prove focus states by pressing a real `Tab` key and reading `document.activeElement`
  plus `el.matches(':focus-visible')`. Never assert a focus style from scripted focus.
- Cost if believed: the "fix" would have been to move the ring from `:focus-visible` to
  `:focus`, which puts a persistent outline on every control a manager clicks — a visible
  regression introduced to satisfy a broken measurement.
- Prevention: browser accessibility checks in this project use key presses, not `.focus()`.

## L-011 — Verifying a mutation immediately after dispatching it reads the old row

- Mistake: changed a lead's pipeline stage through the UI, re-read `/api/leads` 1.8s
  later, saw the previous stage, and recorded it as a silent write failure with a masked
  error.
- Root cause: the read raced the in-flight `PATCH`. Querying the local D1 file directly
  showed the write had landed, with its activity row, at the expected moment.
- Rule: confirm a mutation against the datastore or against the mutation's own response,
  not against a separately-issued list request timed by a sleep.
- Prevention: this is why the dashboard's optimistic stage change reverts on a non-OK
  response rather than on a timeout — the response is the only reliable signal.

## L-012 — `cn()` silently deletes custom `text-*` font sizes

- Mistake: added `figure-xl/lg/md` as Tailwind `fontSize` keys and used them as
  `text-figure-xl` alongside a colour, e.g. `cn('figure text-figure-xl', 'text-accent')`.
  The 36px serif numerals — the entire point of the Ledger direction — rendered at the
  inherited 15px.
- Root cause: `cn()` is `twMerge`. tailwind-merge groups classes by prefix and resolves
  conflicts by keeping the last one. It cannot know that a CUSTOM `text-figure-xl` key
  is a font size rather than a text colour, so it treated it as conflicting with
  `text-accent` and dropped it. No error, no warning, no build failure, valid CSS.
- Rule: a custom design token that produces a `text-*` class is unsafe next to a text
  colour. Either register it with tailwind-merge's config, or — as here — declare it as
  a utility whose name does not start with `text-` (`.figure-xl`), which cannot enter
  that conflict group at all.
- Cheapest signal that would have caught it: reading `getComputedStyle(el).fontSize` in
  the browser instead of trusting the class list. It was found exactly that way.
- Regression: `tests/desk-day-brief.test.ts` — "figure sizes are standalone utilities,
  so tailwind-merge cannot drop them" asserts the utilities exist and that no component
  uses a `text-figure-*` class.

## L-013 — `setHours`/`getHours` on a Worker is UTC, and every number looked plausible

- Mistake: `/api/stats/today` and `/api/report/day` computed the day boundary with
  `new Date(); start.setHours(0,0,0,0)` and bucketed the hourly chart with `getHours()`.
- Root cause: both read the RUNTIME's local timezone. On a developer laptop in Mumbai
  that is IST and the code is correct; on Cloudflare it is UTC, and UTC midnight is
  05:30 IST. Consequences, all silent: leads captured between 00:00 and 05:30 IST were
  counted as yesterday; the printed day report handed to the client was stamped with
  the previous date; and a 14:00 IST capture was charted in the 08:00 column.
- Found by: comparing two screens. The day report said "26 August, 6 leads" while the
  brief — which computes its own IST day in the browser — said 27 August. Neither
  screen errored; they simply disagreed, and only one could be right.
- Rule: never derive a business day from `setHours`/`getHours` in server code. IST is a
  fixed +05:30 with no DST, so `lib/time/india-day.ts` is exact; every server route that
  needs "today" imports it.
- Regression: `tests/india-day.test.ts`, including a guard that no route under
  `src/app/api` uses `setHours(`/`getHours(` to decide a day.

## L-014 — Restraint is not taste; taste is a ratio, and mine averaged to zero

- Mistake: after the first "looks basic" verdict I removed everything loud — stripped the
  colour back, flattened the elevation, used one type scale — and shipped a page that was
  correct and characterless. Then I did it a second time: the Ledger direction rendered
  SIX 36px serif numerals in a row, each over a 12.5px label.
- Root cause: a 36:12.5 weight ratio applied six times in a row averages out to no
  hierarchy at all. Products that read as authored hold roughly 5:1 or greater between
  ONE dominant element and everything else, and hold it ruthlessly. I had confused
  "nothing shouts" with "one thing shouts".
- Second-order mistake in the same pass: the globals.css header itself named "three
  identical stacked rectangles with no focal point" as the diagnosis of the PREVIOUS
  build — and the rectangles were still there. Only their fill had changed. Writing a
  diagnosis down is not the same as acting on it.
- Rule: every screen promotes exactly ONE number or element to hero weight; everything
  else drops hard to 12–15px. If a second thing wants to be hero, the screen has two
  jobs and should be two screens.
- Regression: `tests/number-and-craft.test.ts` — "exactly one number on the summary is
  allowed to be loud" counts `size="hero"` occurrences and fails at two.

## L-015 — Source guards must scan code, not comments

- Mistake: added a guard asserting `align-top` no longer appears in `LeadTableRow.tsx`.
  It failed against a file that had already been fixed, because the doc comment
  EXPLAINING the fix contained the words `align-top`.
- Root cause: grepping raw file text cannot distinguish a rule from a sentence about the
  rule — and this repo deliberately carries dense explanatory comments, so the denser the
  documentation, the more false matches. The dangerous direction is the inverse: a
  `assert.match` guard that passes only because a comment mentions the thing.
- Rule: strip block comments before asserting on source. Every source guard in this repo
  now routes through a `code()` helper. CLAUDE.md already said "scan code, not comments"
  — the rule existed and I did not apply it.
- Regression: the `code()` helper in `tests/number-and-craft.test.ts`; reuse it in any
  new source guard.

## L-016 — A model was stating counts over a silently capped query, in production

- Mistake: `/api/ask` selected matching leads with `.limit(100)` and returned the model's
  prose verbatim. A manager asking "how many leads from Pune?" over 140 matches got a
  number the MODEL derived from the 100 rows it happened to be shown — confidently
  wrong, in prose, with nothing on screen to reveal the cap.
- Root cause: the cap and the narration were written at different times by different
  hands, and nobody asked what happens when the two meet. The platform's own first
  invariant — no user-visible number originates from a model — was asserted in three
  documents while the shipped product violated it.
- Found by: an adversarial review that read the drafts against the repository rather than
  against the drafts' claims about it. No test caught it and no user reported it, because
  a wrong count reads exactly like a right one.
- Rule: a model is never asked for and never permitted to state a count, total or
  percentage. Compute it in SQL, render it outside the narration, and share one WHERE
  clause between the count and the rows so they cannot describe different sets. Where a
  model sees a capped subset, the interface says how many of how many.
- Regression: `tests/number-and-craft.test.ts` — "Ask never lets a model produce a count,
  and admits when it saw only part of the set".
- Still open from the same review: a hard-delete endpoint exists while every document
  asserts "never hard-delete"; `lead_assets` and `lead_activities` carry no `org_id`;
  `leads_client_id_idx` is globally unique across organisations. See `PLATFORM_REVIEW.md`.

## L-017 — "Needs approval to migrate" is not the same as "blocked"

- Mistake: the client's whole ambition — CRM, operations, analytics, call transcripts on a
  customer record — was blocked behind a data model that did not exist. I flagged that
  correctly, said a live-database migration needed approval, and then treated the entire
  data model as unbuildable. Several sessions went into design polish and documents while
  the product stayed an exhibition tool, and the client eventually asked why.
- Root cause: conflating two very different operations. **Adding** a table cannot lose a
  row, cannot corrupt existing data, and rolls back with `DROP TABLE`. **Altering** an
  existing table can do all three. Only the second needed the approval I was waiting for.
- Rule: when a data-model change is the blocker, split it before deferring it. Additive
  work proceeds immediately against a local database; destructive work waits. Ship the
  additive half and say plainly which half is still gated.
- Cheapest signal that would have caught it: asking "what is the smallest schema change
  that unblocks a real screen, and is it additive?" — the answer was seven new tables and
  it took one session once actually attempted.
- Guard: `migrations/0002_commercial_spine.sql` opens with an explicit ADDITIVE ONLY
  statement naming what it does not touch, so the next migration author has the
  distinction in front of them.

## L-018 — A source guard must strip the comment syntax of the language it is reading

- Mistake: the guard asserting that migration 0003 alters nothing failed against a
  migration that alters nothing. Its header comment explains that the rollback is a
  `DROP TABLE`, and the helper stripping comments only knew `//` and `/* */`.
- Root cause: L-015 was fixed for TypeScript and the fix was assumed to be general. It
  was not — the same guard reading `.sql` needed `--` stripping too.
- Rule: a comment-stripping helper is per-language. When a guard starts reading a new
  file type, extend the stripper in the same change, not after it fails.
- Cheapest signal: the failure itself, on first run, before the code was committed —
  which is the argument for writing the guard at the same time as the migration rather
  than afterwards.
- Guard: `code()` in `tests/platform-setup.test.ts` now strips `--` as well, and its
  docstring records why.

## L-019 — A test that falls back to a benign fixture asserts nothing

- Mistake: the test proving that a connector marked CONNECTED with no credential must
  not report as working searched the registry for a connector that was both AVAILABLE
  and secret-bearing, and fell back to `CATALOGUE` when it found none. `CATALOGUE` needs
  no secret, so the fallback made the assertion vacuously pass the wrong way: it
  reported CONNECTED, which was correct for that connector and meaningless for the rule.
- Root cause: writing a test against whatever the registry happens to contain today.
  Every shipped connector is currently `PLANNED`, so the case the test existed for was
  unreachable through the public entry point.
- Rule: when the production data cannot yet express the case, fabricate the case and
  test the pure function directly. Never let a `?? fallback` choose the fixture.
- Cheapest signal: the test failing on its first run with `'CONNECTED' !== 'CONNECTED'`,
  which read as a broken assertion and was in fact a broken premise.
- Guard: `resolveStatus` is exported and driven with a synthetic connector, so the case
  is covered now and stays covered when Tally's sync lands.

## L-020 — A gate that reads the environment must not be prerendered

- Mistake: `/signup` gates itself on `SIGNUP_ACCESS_CODE` and Next marked it `○ (static)`
  in the build output. That evaluates the gate at BUILD time: a deployment built without
  the variable would answer 404 for ever, even after the secret was set on the Worker,
  and one built with it would keep serving the form after the variable was removed.
- Root cause: a server component that reads `process.env` looks dynamic and is not —
  Next prerenders anything with no request-time input it can see.
- Rule: any page whose behaviour depends on a runtime secret or binding declares
  `export const dynamic = 'force-dynamic'`. Read the ○/ƒ column of the build output; it
  is the only place this is visible.
- Cheapest signal: the build log, which stated it plainly and was nearly skimmed past.
- Guard: a test asserts the directive is present in `src/app/signup/page.tsx`.

## L-021 — Two correct rules can print a contradiction

- Mistake: the analytics screen reported Sharma Pharma Packaging under "2 customers have
  gone quiet" and, four lines below, under "Sharma Pharma Packaging is buying less —
  still ordering, so they have not left". Each rule was right in isolation. Together they
  printed a flat contradiction to a paying client.
- Root cause: a lapsed customer trivially satisfies the shrinking test, because having
  stopped buying is the extreme case of buying less. Neither rule knew the other existed.
- Rule: when two findings can describe the same row, decide which one outranks the other
  and suppress the weaker. The tests for each rule in isolation will never catch this —
  only rendering both together does.
- Cheapest signal: reading the actual screen. The unit tests were green and the page was
  wrong, which is the whole argument for the "reproduce before diagnosing" rule.
- Guard: `findLeaks` takes `lapsedNames` and skips them in the shrinking pass; a test
  asserts a name appearing in both is reported once.

## L-022 — An omitted category is a lie in a chart

- Mistake: the revenue chart skipped months with no orders, drawing June beside August.
  A reader sees an unbroken run of trading; the truth was a month with nothing in it.
- Root cause: grouping by month produces only the months that exist in the data. The
  absence is exactly the finding, and grouping discards it.
- Rule: any chart over a continuous axis fills its interior gaps with explicit zeroes.
  Fill only the interior — extending the series past the first and last data point
  invents a quiet period rather than showing one.
- Cheapest signal: looking at the rendered axis labels and noticing they were not
  consecutive.
- Guard: `fillMonthGaps`, with tests for an interior gap and for not extending outward.
