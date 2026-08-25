# CardDesk exhibition deployment

Live URL: https://carddesk-exhibition.devam-vantage.workers.dev

## Current production shape

- Cloudflare Workers Free hosts the Next.js application.
- D1 stores organisations, users, events, leads and CRM activity.
- KV stores downscaled card images and voice notes for seven days.
- Gemini 3.5 Flash Lite is primary; Gemini 3.1 Flash Lite is fallback.
- Goal 2 creates approval-gated WhatsApp and email drafts. It does not send.
- No paid Cloudflare feature is enabled.

## Deploy

```powershell
npm test
npm run typecheck
npm run cf:build
npx opennextjs-cloudflare deploy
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

The important practical ceiling is KV's 1,000 writes/day on Free. A lead with
one card image and one voice note uses two writes, so plan for roughly 500 such
leads/day. Structured CRM rows remain in D1; temporary media expires after seven
days. Upgrade only if Cloudflare reports that the free quota is actually stopping
captures.

## Goal 2 client configuration

Before client-facing use, replace the generic client values with the approved
client name, catalogue summary and business outcomes. Keep sending disabled until
the selected Google, Microsoft or SMTP connector is configured and tested. Every
message should continue to require manager approval.
