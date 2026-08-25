# CardDesk

AI-native lead capture CRM for trade exhibitions. Photograph a visiting card, say one
line about the conversation, and the lead files itself into a CRM you can query in
plain English.

Built by several AI coding agents working in parallel against frozen contracts.

## If you are an agent picking up work

Read in this order, then open your work package:

1. `docs/AGENT_RULES.md` — how to work here without breaking anyone else
2. `docs/PROJECT_BRIEF.md` — who this is for and what it must do
3. `handoff/FILE_OWNERSHIP.md` — the files you may touch
4. `handoff/WP<n>_*.md` — your brief
5. `src/types/index.ts` + `src/lib/db/schema.ts` + `docs/SPEC_API.md` — the contract

The three rules that matter most: **stay in your files**, **the contracts are frozen**,
and **report status honestly** — built and demoed, versus built but never run, versus
written down only.

## Work packages

| WP | Scope | Status |
|---|---|---|
| WP0 | Foundation: scaffold, tokens, db client, guards, seed | integrator |
| WP1 | Auth, data layer, admin API | wave 1 — Zed · GPT-5.6 |
| WP2 | Collect Mode, offline queue, PWA | wave 2 — Zed · GPT-5.6 |
| WP3 | AI pipeline | wave 1 — Antigravity · Gemini 3.6 |
| WP4 | Desk Mode UI | wave 2 — Antigravity · Sonnet 4.6 |
| WP5 | Ask Your Leads, review, export, day report | wave 3 — Antigravity · Sonnet 4.6 |

Full rationale, wave order and the free-model chore list are in `handoff/ASSIGNMENTS.md`.
Live status lives in `docs/PROGRESS.md`. Blockers go in `handoff/BLOCKED.md`.

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind + shadcn/ui · Neon Postgres via
Drizzle · Cloudflare R2 · Gemini · deployed on Vercel. Everything on free tiers.
Reasoning for each choice, including what was rejected and why, is in
`docs/DECISIONS.md`.

## Running it

```bash
cd app
npm install
cp .env.example .env.local     # fill it in
npm run db:push
npm run db:seed
npm run dev
```

Seed creates one org, a manager, two collectors and an active event. Credentials are
printed by the seed script.

## Layout

| Path | Owns |
|---|---|
| `docs/` | Brief, decisions, frozen specs, progress |
| `handoff/` | Per-package briefs, ownership map, worker reports |
| `app/src/types/` | The shared contract — frozen |
| `app/src/lib/db/` | Schema and client — schema frozen |
| `app/src/lib/ai/` | Everything that talks to a model. Nothing else does. |
| `app/src/lib/offline/` | IndexedDB queue and sync worker |
| `app/src/lib/storage/` | Object-storage adapter |
| `app/src/app/(collect)/` | Collect Mode — the one screen booth staff see |
| `app/src/app/(desk)/` | Desk Mode — the manager's CRM |
| `app/src/app/api/` | HTTP surface, authenticated deny-by-default |
