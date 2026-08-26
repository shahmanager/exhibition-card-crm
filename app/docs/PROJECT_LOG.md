# Project log

Append newest entries first. Each code/config change records reason, proof, deployment
state, and continuation context. Commit ids may be filled after commit when necessary.

## 2026-08-26 — Desk Mode design foundation + shell/dashboard slice (A1 + A2)

- Branch: `codex/desk-redesign-foundation` (from `codex/project-docs-handoff`)
- Change: replaced the Desk Mode token system, shell and dashboard. Goal 6 slices A1 and
  A2 only; the lead workspace (A3) is untouched.
- Reason: the dashboard was the anti-pattern list in `SPEC_DESIGN` almost item for item —
  four KPI tiles, a row of uppercase filter pills that filtered by the same things the
  tiles counted, then 200 identical rounded-16 white cards with drop shadows. Nothing
  aligned, so nothing could be compared, which is the only reason to have a list of 200.

### What changed

- **Tokens** (`globals.css`, `tailwind.config.ts`): warm paper canvas and warm ink; one
  deep cobalt accent at 7.3:1; status colours re-cut so every one clears 4.5:1 — the old
  amber used for "Needs review" was at 3.0:1, i.e. the label a manager must not miss was
  the least readable text on the page. `shadow-card` became a 1px hairline ring, which
  converted all 36 existing call sites from floating cards to quiet panels without
  touching them. New: `display`/`section`/`body-sm`/`meta`/`overline` type, `--surface-3`,
  `--border-strong`, `--accent-soft`, row tokens, `shadow-lift`/`shadow-pop`, one
  `.focus-ring` utility, `max-w-desk-wide`.
- **Theme**: automatic `prefers-color-scheme` dark palette removed, `color-scheme: light`
  declared, Tailwind `darkMode: 'class'`, single `themeColor`. See ADR-005 and D13.
- **Shell**: 240px sidebar carrying workspace identity (org) and grouped navigation;
  command bar carrying the active event and the one primary action; mobile navigation is
  a disclosure with `aria-expanded` and Escape-to-close instead of six horizontally
  scrolling tabs, of which only three were reachable at 390px. The day report is in the
  navigation for the first time — it had been built and unreachable.
- **Dashboard**: the summary strip *is* the view selector (Needs action / Orders / Hot /
  Review / All), so the number read is the button that shows the rows behind it. One
  dominant table on ≥1024px in SPEC column order, the same rows as list items below it,
  card/table toggle removed. Designed empty, loading, capped, and failed states; the
  failure banner surfaces the server's own message and says the captured data is safe.
- **Query behaviour**: unchanged server-side. View filtering moved into the browser over
  the loaded page (`lib/leads/views.ts`, D14) because `intentType` sits in unindexed JSON;
  search still hits the server because `q` also searches transcripts and insight. Net
  effect on the free tier is fewer requests, not more.
- **Removed**: `components/desk/StatTile.tsx`, `components/desk/FilterChips.tsx` (dead).
- **Added**: `components/desk/SummaryStrip.tsx`, `lib/leads/views.ts`, `lib/desk/workspace.ts`.

### Proof

- `npx tsc --noEmit` clean; `npm test` 54/54 (10 new in `tests/desk-dashboard-views.test.ts`,
  three of which were red before the components existed); `npm run build` 21 routes;
  `npm run cf:build` bundle generated.
- Browser, local dev at 1440/768/375 against a 200-lead local fixture:
  - every view's strip count equals its table row count and the live-region text
    (all=200, needs action=168, orders=51, hot=70, review=32);
  - sort by person/captured/score/stage works; stage change persists (verified in D1,
    including its activity row) and reverts the row on a non-OK response;
  - no horizontal body scroll at any width; the table scrolls inside its own container;
  - `Tab` gives a visible 2px accent outline on nav, views, search, sort, row links and
    the stage select; mobile disclosure opens with 7 links and closes on Escape;
  - 200 rows → 10,330 DOM nodes, ~57ms view switch, ~29ms sort. The table and the list
    are both in the DOM (CSS switching); measured as acceptable and preferred over a
    media-query hook that would risk a hydration mismatch. Revisit above 200 leads.
  - review, Ask, team, settings, day report, lead detail and Collect Mode all render;
    Collect Mode targets still measure 64px.
- **Not verified**: no screenshots. The Browser pane was not displayed in this session, so
  every visual check above is DOM and computed-style evidence, not a picture. The
  screenshot review at 390/768/1440 that `SPEC_DESIGN` asks for before multiplying the
  pattern still has to happen with a human looking at it.
- **Not verified**: nothing was run against the deployed Worker.

- Deployment: **not deployed. Not pushed.** Local branch only.
- Data: no schema change, no migration, no backfill, no production data touched. The
  200-lead fixture exists only in the local miniflare D1 file.

```text
STATE: partial — A1 and A2 complete and locally verified; A3 not started; not deployed
CHANGED: Desk Mode token system, shell, dashboard; dark mode removed; two dead components deleted
PROOF: 54/54 tests, typecheck, Next + OpenNext builds, DOM/computed-style browser checks at 3 widths
NEXT: human screenshot review of the dashboard at 390/768/1440 before starting A3
RISKS: no visual review yet; legacy uppercase labels remain on six screens; API responses
       still send no `Cache-Control: no-store` on authenticated JSON (not reproduced as a
       defect, but worth closing before a shared-cache environment)
ROLLBACK: `git checkout codex/project-docs-handoff` — the branch is unmerged and unpushed
```

## 2026-08-26 — Agent context and Opus 5 handoff

- Branch: `codex/project-docs-handoff`
- Implementation commit: `26e42b2`
- Change: added root agent/Claude rules, human README, indexed architecture/API/AI/design/security docs, Goals 1–6 status, Opus work packages, decision records, and learning loop.
- Reason: long conversation and missing/stale internal specs made new agents repeat
  mistakes, misstate deployment status, and lack a clear plan for Goals 2–5/design.
- Files: `AGENTS.md`, `CLAUDE.md`, `README.md`, `DEPLOYMENT.md`, `docs/**`, package metadata comment.
- Verification: all relative links resolved across 21 Markdown files; stale
  retention/work-package reference scan clean; `npm test` passed; TypeScript passed;
  Next production build (including lint/type validation) passed; Git diff check passed.
- Deployment: not deployed; documentation branch only.

```text
STATE: complete documentation candidate; production untouched
CHANGED: durable context system and Opus 5 execution plan
PROOF: 21-file link scan + full tests + typecheck + Next production build
NEXT: commit documentation branch; merge only after the frozen night release lands
RISKS: dated production ids/quotas must be rechecked before deployment
```

## 2026-08-26 — Night security + written-sales-intent release candidate

- Branch: `codex/night-security-sales-intent`
- Commits: `89b4454`, `bbd520c`, `4f6dcf5`, `4a40b0c`, `2e1b872`
- Change: extract handwritten notes from whole photo, combine with voice, classify order/enquiry type, show prominent needs/next action/evidence, add dashboard fallback and soft security hardening.
- Reason: real client writes orders/interests below visiting cards; previous model/UI could
  miss commercially critical information. Live app required compatible security fixes.
- Verification: targeted and full tests passed; TypeScript passed; Next production build
  passed; OpenNext Cloudflare bundle passed; automated Edge flow passed; production
  dependency audit reported zero vulnerabilities.
- Deployment: not deployed when recorded. Frozen release branch retained for night rollout.
- Data: no D1 migration. New captures after deploy receive new fields; existing leads need
  explicit reprocessing. KV media remains without automatic TTL.

```text
STATE: complete release candidate, not deployed
CHANGED: full-photo notes, sales intent, CRM prominence, tenant/media/security boundaries
PROOF: tests + typecheck + Next/OpenNext builds + Edge flow + audit
NEXT: low-traffic approved merge/deploy and post-deploy smoke
RISKS: OCR remains probabilistic; existing leads do not backfill automatically
```

## Earlier reliability recovery — summarized

- Repaired Worker-incompatible CommonJS `require()` paths in AI/auth processing.
- Added bounded KV read-after-write behavior and permanent media retention.
- Added queue drain mutex and bounded network waits.
- Prevented one batch voice note from being copied to every lead.
- Restored manager deletion, lead detail navigation, transcript/insight visibility,
  broader card fields, and browser login/navigation behavior.
- Added regression tests around Worker, browser, storage, login, capture, CRM, and model
  configuration boundaries.

This summary is historical context; inspect Git commits/tests for exact implementation.
