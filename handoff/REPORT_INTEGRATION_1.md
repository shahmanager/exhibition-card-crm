# Integration pass 1 — WP0 + WP1 + WP2 + WP3

**Result: the project compiles and builds clean for the first time.**
`npx tsc --noEmit` → 0 errors. `npx next build` → success, 21 routes + middleware.

## What was broken and what fixed it

### 1. `src/lib/ai/pipeline.ts` — 11 errors (WP3)

*Symptom:* `Property 'companyName' does not exist on type 'never'` on every read of
`cardExtraction` after the concurrent step.

*Root cause:* the extraction and transcription tasks were `Promise<void>` closures that
assigned to `let cardExtraction: CardExtraction | null = null` in the enclosing scope.
TypeScript's control-flow analysis cannot see assignments made inside a closure, so
after `await Promise.allSettled(...)` it still believed the variable was `null`, and
`null?.companyName` narrows to `never`.

*Fix:* each task now **returns** its result and the pipeline reads them from the settled
array. Same concurrency, same behaviour, and the types describe what actually happens.

*Note:* this was never a runtime bug — the code would have worked. It was a build
blocker, which is worse in one specific way: it hid behind a report that claimed the
package was verified.

### 2. `src/lib/ai/client.ts` + `draft-followup/route.ts` — 3 errors (WP3)

*Symptom:* `Property 'latencyMs' is missing`, then `'result' is of type 'unknown'` —
the second caused by the first, since a failed constraint kills generic inference.

*Root cause:* `executeAiCall` required every call site to supply an `AIUsageStats`
including `latencyMs`. Only the wrapper knows when the call started, and it spans
retries, so a call site can honestly report token counts and nothing else.

*Fix:* introduced `AICallUsage = Omit<AIUsageStats, 'latencyMs'>` for what a caller may
report; the wrapper measures latency and merges it in. Both `result` errors resolved
with it.

### 3. `src/lib/auth/session.ts` — latent, not a compile error (WP1)

`Secure` was set on the session cookie unconditionally. Browsers silently discard a
`Secure` cookie on a plain-HTTP non-localhost origin — which is exactly how a phone
reaches the dev server at `http://192.168.x.x:3000`. Login would have appeared to
succeed and every following request would have 401'd, with nothing in any log
explaining it.

WP2's definition of done requires capturing on a real phone, so this would have blocked
the next step and looked like an auth bug rather than a cookie-flag bug. Now
`Secure` is applied in production only. Production is HTTPS on Vercel.

## Verified in a browser

- `/login` renders: org field, 4-digit PIN keypad, PIN dots, "Manager sign in" toggle.
- `/capture` → redirects to `/login?next=%2Fcapture`. WP1's role middleware works, and
  an unauthenticated user cannot reach Collect Mode.
- Design tokens live: `--bg` `10 10 10`, `--accent` `79 70 229`, `--hot` `220 38 38`,
  dark mode active, Inter loaded, body 15px.
- Network clean after a dev restart — all 200s.

## NOT verified, and cannot be until credentials exist

No `.env.local`, no Neon database, no Gemini key, no R2 bucket. So:

- **No login has ever succeeded.** The PIN flow is built, never run.
- **No lead has ever been created, stored, or processed.** The capture path, the offline
  queue, the upload signing and the entire AI pipeline are built, never run.
- WP3's reported card-extraction results remain void (lesson L1).
- WP2's offline tests 1–4 have not been run.

Three screens exist. Zero end-to-end flows work. That is the honest state.

## Lesson logged

**L2 — `next build` while `next dev` is running corrupts the dev server.**

*Symptom:* a wave of 404s for `_next/static/chunks/*`; the page renders unstyled or
blank.

*Root cause:* both commands write to the same `.next` directory; the build overwrote
the manifest the running dev server was serving from.

*Fix:* stop dev, `rm -rf .next`, restart.

*Cheapest signal:* the 404s are all under `_next/static/`, never application routes.
Application 404s mean a missing page; `_next` 404s mean a stale build directory.
