# File ownership — who may touch what

Exclusive. If a path is not listed under your work package, you do not create or edit
files there. Needing a change elsewhere is a `BLOCKED.md` entry, not an edit.

## Frozen — integrator only, nobody else edits

```
src/types/index.ts
src/lib/db/schema.ts
src/app/globals.css
tailwind.config.ts
package.json                     (adding a dep = BLOCKED.md entry with a reason)
docs/**
```

## WP0 — Foundation (integrator)

```
app/ scaffold, next.config.ts, drizzle.config.ts, .env.example
src/lib/db/index.ts
src/lib/api/{respond,guard}.ts
src/components/ui/**             shadcn primitives
src/app/layout.tsx
scripts/seed.ts
```

## WP1 — Auth, data layer, admin

```
src/lib/auth/**
src/app/api/auth/**
src/app/api/users/**
src/app/api/events/**
src/app/api/leads/route.ts               GET list + POST create
src/app/api/leads/[id]/route.ts          GET + PATCH
src/app/api/leads/[id]/{retry,merge,activities}/route.ts
src/app/api/uploads/**
src/app/api/stats/**
src/app/api/team/**
src/lib/storage/**
src/lib/leads/queries.ts
src/app/login/**
src/middleware.ts
```

## WP2 — Collect Mode + offline + PWA

```
src/app/(collect)/**
src/components/capture/**
src/lib/offline/**
src/lib/media/**                 camera, downscale, blur check, audio recording
public/manifest.json, public/sw.js, public/icons/**
```

## WP3 — AI pipeline

```
src/lib/ai/**
src/app/api/process/**
src/app/api/leads/[id]/draft-followup/route.ts
scripts/ai-smoke.ts
```

## WP4 — Desk Mode UI

```
src/app/(desk)/**
src/components/desk/**
src/lib/format.ts
```

## WP5 — Intelligence, review, export

```
src/lib/ask/**
src/app/api/ask/**
src/app/api/export/**
src/app/api/report/**
src/components/ask/**
src/components/review/**
src/app/(desk)/ask/**            ← coordinate: WP4 owns the (desk) shell and nav.
                                   WP4 leaves a placeholder route; WP5 fills the page.
```

## The one shared seam

WP4 owns the Desk Mode layout, navigation and shell. WP5 owns the Ask and Review
*pages* inside it. WP4 must ship a stub page at each of `/ask` and `/review` so WP5 has
somewhere to land, and must not touch those two files afterwards.

## Collision protocol

Two workers wanting the same file means the split is wrong, not that one should give
way. Log it in `BLOCKED.md` and let the integrator re-cut the boundary.
