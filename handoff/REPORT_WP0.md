# REPORT WP0 — Foundation

**Status: built and demoed.** The dev server runs, the design tokens resolve in the
browser, and the role redirect works.

## What a person can do now

Run `npm run dev` and load `http://localhost:3000`. The app boots, resolves that there
is no session, and redirects to `/login`. That route 404s because WP1 owns it — which
is the correct state, not a bug.

## Verified in a browser, not just compiled

- Dev server starts on :3000 and serves.
- `/` → `/login` redirect fires (session resolves to null, as designed).
- Tailwind compiles and the token layer is live: `--bg` `10 10 10`, `--accent`
  `79 70 229`, `--hot` `220 38 38`.
- Dark mode via `prefers-color-scheme` is active and applying the dark palette.
- Inter loads; body computes to 15px, the SPEC_DESIGN body size.
- `npx tsc --noEmit` — **zero errors in WP0 files.**

One cosmetic note: on the 404 page the body background renders black rather than
`--bg`. That is Next's built-in error page injecting its own inline `body` rule, which
loads after ours. Our rule is present and correct in `layout.css`; the override
disappears as soon as a real page exists at that route. Not a defect, but worth knowing
before someone "fixes" the token.

## Delivered

```
app/
  next.config.ts  tsconfig.json  postcss.config.mjs  drizzle.config.ts  .gitignore
  tailwind.config.ts                 tokens mapped onto Tailwind — FROZEN
  src/app/globals.css                the design tokens — FROZEN
  src/app/layout.tsx                 font, viewport, theme colour
  src/app/page.tsx                   role router
  src/lib/db/index.ts                the single Drizzle client
  src/lib/api/respond.ts             ApiError envelope, status mapping, handle()
  src/lib/api/guard.ts               requireUser / requireManager / requireInternalToken
  src/lib/auth/session.ts            STUB — WP1 replaces this
  src/lib/utils.ts                   cn()
  src/components/ui/                 button · card · temperature-pill · skeleton · empty-state
  scripts/seed.ts                    demo org, users, event, leads
```

585 packages installed. No dependency added beyond the frozen list except `dotenv`,
needed because `tsx` does not read `.env.local` the way Next does.

## Notes for WP1 — read these, they are seams

1. **`src/lib/api/guard.ts` already exists and is WP0's.** Do not rewrite it. It calls
   `getSession()` from `@/lib/auth/session`.
2. **`src/lib/auth/session.ts` is a stub returning `null`.** Replace its body, keep its
   signature: `getSession(): Promise<SessionContext | null>`. Return `null` — never
   throw — for missing, unknown or expired sessions.
3. **The password/PIN hash format is fixed by the seed script:**
   `scrypt$<saltHex>$<hashHex>`, Node scrypt, `N=16384, r=8, p=1, keylen=64`.
   Verify against exactly this or the seeded accounts silently stop working.
4. `requireNumber()` in guard.ts rejects booleans where a number is expected. Use it.

## Not done, and why

- **`npm run db:push` and `db:seed` have not been run.** There is no `DATABASE_URL` —
  no Neon project exists yet. The schema and seed are therefore **built, unrun**.
- **`next build` has not passed.** It cannot: WP3's files currently have 13 type
  errors. WP0's own files are clean.
- No `.env.local` exists. `.env.example` documents every variable.

## Blocking the project

A Neon database and a Gemini API key. Until those exist, nothing beyond WP0 can be
verified against reality — including WP3, which has already been reported complete.
