# CardDesk exhibition deployment

Live URL: https://carddesk-exhibition.devam-vantage.workers.dev

## Current production shape

- Cloudflare Workers Free hosts the Next.js application.
- D1 stores organisations, users, events, leads and CRM activity.
- KV stores private downscaled card images and voice notes with no automatic TTL.
- Gemini 3.5 Flash Lite is primary; Gemini 3.1 Flash Lite is fallback.
- Goal 2 creates approval-gated WhatsApp and email drafts. It does not send.
- No paid Cloudflare feature is enabled.

## Deploy

Production is client-used. Confirm a low-traffic window and explicit approval first.
Record current Git commit and Worker version for rollback. Use normal Git; GitHub CLI
is not required.

```powershell
npm test
npm run typecheck
npm run cf:build
npm run cf:deploy
```

Apply new D1 migrations before a deployment:

```powershell
npx wrangler d1 migrations apply carddesk-exhibition-db --remote
```

Upload or rotate secrets without placing them in `wrangler.jsonc`:

```powershell
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put SESSION_SECRET
npx wrangler secret put INTERNAL_TOKEN
npx wrangler secret put MANAGER_PASSWORD
npx wrangler secret put BOOTH_PASSWORD
```

## Exhibition capacity and retention

Recheck current Cloudflare and Gemini console limits before each exhibition; quotas
change. A card + voice capture writes two media objects. With the user-provided
500-request/day quota snapshot, normal primary calls are approximately: one for card
only, two for card plus written requirement, and three for card plus voice. That means
rough theoretical ceilings of 500, 250, or 166 leads before retries, Ask, and drafts.

Structured CRM rows remain in D1. Media currently persists in KV until the lead is
deleted or an intentional cleanup/migration runs. Signed access URLs expire, not the
stored objects. Upgrade only when measured free limits are stopping required work.

## Goal 2 client configuration

Before client-facing use, replace the generic client values with the approved
client name, catalogue summary and business outcomes. Keep sending disabled until
the selected Google, Microsoft or SMTP connector is configured and tested. Every
message should continue to require manager approval.

## Post-deploy

Run the critical smoke flow in `docs/SECURITY_OPERATIONS.md`. Confirm login, dashboard,
one test capture, D1 persistence, authorized media retrieval, processing, CRM display,
logout, and logs. Delete only the test lead. Record deployed commit/Worker version in
`docs/PROJECT_LOG.md`.
