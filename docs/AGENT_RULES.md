# Rules for every coding agent on this project

You are building one work package of a larger app. Other agents are building the others
**at the same time**. These rules exist so the pieces merge without conflict.

## 1. Stay inside your files

Your work package names the directories you own. Create and edit files **only** there.

If you believe you need to change a file you do not own — stop. Do not edit it. Write
the required change into `handoff/BLOCKED.md` under a heading with your work package
number, describe exactly what you need and why, and continue with everything else in
your package. The integrator resolves it.

The single most expensive thing you can do on this project is "helpfully" fix a file
outside your scope. It silently overwrites another agent's work.

## 2. The contracts are frozen

`src/types/index.ts`, `src/lib/db/schema.ts` and `docs/SPEC_API.md` are the contract.
Read them. Code against them exactly. **Do not modify them.** If a field you need is
missing, that is a `BLOCKED.md` entry, not an edit.

## 3. Build to the design spec, not to your taste

`docs/SPEC_DESIGN.md` gives exact type sizes, colours, spacing, radii and motion
timings. Use the tokens. Do not introduce new colours, new font sizes, or a second
accent colour. The visual consistency across four independently-built screens is the
whole point of having a spec.

## 4. Never mask an error

Surface the real cause. Distinguish, in the UI and in logs: offline · not signed in ·
not permitted · not found · invalid input · upstream model failure.

A login screen that says "session expired" when the PIN was simply wrong is a bug, and
it is the exact bug this project has already been burned by. Show what the server
actually said.

**Exception, and it is a hard one:** in Collect Mode the message shown to the worker is
plain human language with no technical terms — but the underlying error is still logged
in full. Simplify the display, never the log.

## 5. Nothing blocks the capture path

No network call, no AI call, no permission prompt, and no animation stands between the
worker and a saved lead. Write locally first, sync after. If you are unsure whether
something belongs in the capture path, it does not.

## 6. Handle the empty and in-flight states

Every lead can exist with a photo and audio but no extracted name, company or score —
this is normal for the first ~10 seconds of its life and permanent if extraction fails.
Every list, card, table cell and detail field must render sensibly in that state. A
crash on `lead.fullName` being null is the most likely bug in this codebase; guard it.

Every empty state is designed: a muted icon, one sentence, and the primary action.
No blank screens, no bare "No data".

## 7. Test what a person can do, not what the code contains

Before you report a package complete, run the app and perform the user action end to
end. "It compiles" and "types pass" are not completion. State plainly in your handoff
report which flows you actually exercised in a browser and which you did not.

Report honestly: **built and demoed** · **built, never run** · **written down only**.
An overstated status costs the integrator more than an unfinished feature.

**Name the command that produced every result you claim.** A table of extraction
results must say which script generated it and against which key; a passing test must
name the command. This is not bureaucracy — a previous package on this project
reported "Built and Verified" with a ten-row table of results from runs that were
impossible, because no API key or database existed at the time, and the code did not
compile. Reading that report cost more than the package saved.

Before you report anything, run `npx tsc --noEmit`. It takes nine seconds. If it fails,
your package is **built, never run** at best, whatever else you believe about it.

## 8. Comment the why

Explain the reason and the constraint, not the mechanics. `// drains the body before
replying because replying early reset the connection` earns its place. `// loop over
leads` does not. Where a decision in `docs/DECISIONS.md` forced the shape of your code,
cite it by number.

## 9. Secrets

Read from `process.env` only. Never commit a key, never log one, never send one to the
browser. Any variable exposed client-side must be prefixed `NEXT_PUBLIC_` and must
contain nothing sensitive. The Gemini key is server-side only — no client-side model
calls, ever.

## 10. Dependencies

The approved list is in `app/package.json`. Adding one requires a stated reason in your
handoff report. Prefer the platform: the browser has a camera, a microphone, IndexedDB
and a service worker. You very rarely need a library for those.

## 11. When you finish

Write `handoff/REPORT_WP<n>.md` containing:
- What a person can now do, in one sentence
- Which flows you ran in a browser and what you saw
- What is stubbed, faked, or unimplemented — be exhaustive here
- Every assumption you made where the spec was silent
- Anything you needed but could not touch (cross-reference `BLOCKED.md`)
