# CardDesk

CardDesk is an offline-tolerant exhibition CRM. A collector photographs a visiting
card, optionally records a voice note or includes a handwritten requirement in the
same photo, and continues to the next visitor. The server preserves original media,
extracts contact details and sales intent with Gemini, and presents an actionable CRM
record to managers.

Production runs on Cloudflare Workers with D1 for structured CRM data and KV for
private media. The application is multi-tenant at the organization boundary.

## Start here

- [Documentation index](docs/INDEX.md)
- [Current goal and release status](docs/PROJECT_STATUS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Codebase map](docs/CODEBASE_MAP.md)
- [Opus 5 continuation brief](docs/OPUS5_HANDOFF.md)
- [Agent rules](AGENTS.md)
- [Deployment guide](DEPLOYMENT.md)

## Local setup

Prerequisites: Node.js, npm, Git, and a local `.env.local` containing development
secrets. Never commit environment files.

```powershell
npm ci
npm run dev
```

Local URL: `http://localhost:3000`.

## Verification

```powershell
npm test
npm run typecheck
npm run build
npm run cf:build
npm audit --omit=dev
```

Agents must prefix shell commands with `rtk`; commands above remain plain for human
copy/paste.

## Important behavior

- Capture enters IndexedDB before network synchronization.
- Each capture has a device UUID used as an idempotency key.
- Photo/audio upload precedes D1 lead creation; queue retries recover from poor halls.
- Gemini card extraction and audio transcription run concurrently.
- Voice/collector notes and handwriting visible in the photo feed sales-intent analysis.
- Managers see original evidence, extracted fields, commercial intent, next action,
  review/duplicate state, and CRM activity.
- Nothing sends automatically. Goal 2 currently creates editable drafts only.
- Deleting a lead deliberately deletes its D1 history and associated KV media.

## Stack

- Next.js 15 App Router, React 19, TypeScript
- Tailwind CSS 3
- Cloudflare Workers via OpenNext
- Cloudflare D1 + Drizzle ORM
- Cloudflare KV for private photo/audio storage
- IndexedDB (`idb`) for offline capture queue
- Gemini via `@google/genai`
