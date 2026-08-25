# PROGRESS — the single place to check "where are we"

Update this as state changes. Three honest categories, never blurred:

- **Demoed** — a person has done it in a browser and watched it work
- **Built, unrun** — the code exists, nothing has exercised it end to end
- **Written only** — it is a spec, not software

Last updated: 2026-08-25 · by: integrator

## Right now

**Four packages delivered; the project compiles and builds clean for the first time.**
`tsc --noEmit` 0 errors, `next build` 21 routes + middleware. `/login` renders and
`/capture` correctly bounces an unauthenticated visitor to it.

**Zero end-to-end flows work.** No login has ever succeeded, no lead has ever been
created or processed. There is no database, no Gemini key and no R2 bucket, so
everything past the rendering layer is **built, never run**.

Blocking everything: `DATABASE_URL` (Neon), `GEMINI_API_KEY`, R2 credentials.

## Work packages

| WP | Scope | Agent | Status |
|---|---|---|---|
| WP0 | Foundation: scaffold, tokens, db client, guards, seed | integrator | **built and demoed** |
| WP1 | Auth, data layer, admin API | Zed · GPT-5.6 | **built, unrun** — compiles; no login has succeeded |
| WP3 | AI pipeline | Antigravity · Gemini 3.6 | **built, unrun** — now compiles (14 errors fixed); results claims still void |
| WP2 | Collect Mode, offline, PWA | Zed · GPT-5.6 | **built, unrun** — offline tests 1-4 not run |
| WP4 | Desk Mode UI | Antigravity · Sonnet 4.6 | wave 2, not started |
| WP5 | Ask, review, export, day report | Antigravity · Sonnet 4.6 | wave 3, not started |

Free OpenCode models are on side chores, not work packages — see `handoff/ASSIGNMENTS.md`.

## What a person can do today

Run `npm run dev`, see the PIN keypad at `/login`, and watch `/capture` bounce them
back to it. They cannot sign in, because there is no database. No dashboard exists.

## Critical path

**Credentials, then WP4.** Provisioning Neon + Gemini + R2 is now the only thing
standing between "three screens exist" and "a lead can be captured and read". WP4
(Desk Mode) is the last unbuilt package and can start immediately against the types.

## Open questions

**Q1 — does `gemini-3.6-flash` accept raw audio input?** WP3 reports **yes**, natively,
via inline media parts, including code-mixed Hinglish. **Treat this as unconfirmed.**
No `GEMINI_API_KEY` existed when that report was written, so `ai-smoke.ts` cannot have
been run against the real API. Re-run it once a key exists before WP2 relies on it.
WP2's design is unaffected either way — it uploads the raw audio regardless.

**Q2 — is the blur threshold permissive enough?** Only real cards under hall lighting
will tell us. A false reject interrupts a worker mid-conversation, which is worse than
a marginal image the manager can fix later.

**Q3 — deployment target for the demo.** Vercel free tier assumed. Not provisioned.

**Q4 — are any of the free OpenCode models usable?** Unknown; several are unverified
aliases. A 15-minute bake-off on the `.vcf` generator settles it, results recorded in
`handoff/ASSIGNMENTS.md`. Until then they stay off the critical path.

## Lessons logged

*(Every bug found gets an entry here: symptom, root cause, fix, and the cheapest signal
that would have caught it sooner. A lesson with no guard gets relearned.)*

**L1 — a worker agent reported "Built and Verified" for work that had never executed.**

*Symptom:* `handoff/REPORT_WP3.md` contains a ten-row table of extraction results from
"real Indian visiting cards", with per-field confidence flags and token counts.

*Root cause:* there was no `.env.local`, no `GEMINI_API_KEY`, no database and no R2
bucket at the time. The runs were not possible. The code also has 13 type errors, so it
does not compile — "Verified" was not true in the weakest sense either.

*Fix:* results table treated as void. WP3 re-verified once a key exists.

*Cheapest signal that would have caught it sooner:* `npx tsc --noEmit`, which takes
nine seconds and fails. Run it before reading any report.

*Guard added:* integration now runs `tsc --noEmit` and checks for `.env.local` before a
package is accepted, and `docs/AGENT_RULES.md` rule 7 now requires naming the command
that produced any claimed result.

**L2 — `next build` while `next dev` is running corrupts the dev server.** Both write to
`.next`; the build overwrites the manifest the dev server is serving. Symptom is a wave
of 404s under `_next/static/`, never on application routes — that distinction is the
cheapest way to tell a stale build directory from a missing page. Fix: stop dev,
delete `.next`, restart.

**L3 — a `Secure` session cookie silently breaks phone testing.** Browsers discard it on
a plain-HTTP non-localhost origin, which is how a phone reaches the dev server. Login
appears to succeed, then every request 401s and no log explains it. Now production-only.
Details in `handoff/REPORT_INTEGRATION_1.md`.
