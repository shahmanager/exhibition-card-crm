# ADR-001: Cloudflare Worker, D1, and private KV media

## Status

Accepted

## Date

2026-08-26 (records an existing decision)

## Context

CardDesk needs a low-operations web deployment for short exhibitions and occasional
ongoing CRM use. Capture must remain available without a laptop server. Structured data
is relational; photo/audio should not be stored inside relational rows.

## Decision

Run Next.js through OpenNext on Cloudflare Workers. Use D1 for tenant/auth/event/lead/
activity data and private KV binding `CARD_MEDIA` for photo/audio bytes. Serve media only
through short-lived HMAC-signed application routes.

## Alternatives considered

- Vercel + hosted Postgres: viable, but current Cloudflare deployment and free-tier
  fit reduce immediate operations and migration risk.
- Supabase/Neon: stronger relational platform for future scale, but adds another vendor
  and network boundary before current exhibition need proves it.
- R2: better long-term object-storage semantics and scale; deferred until measured KV
  limits/retention/backup needs justify migration.
- Media in D1: rejected because large binary data harms relational storage/query use.

## Consequences

- Worker runtime compatibility is a release gate; Node-only patterns can fail.
- D1 schema/migrations and KV object lifecycle require separate backups/cleanup.
- KV keys are private server data, not public URLs.
- Current media has no automatic TTL; explicit deletion removes lead and attempts media
  cleanup.
- Future R2/Postgres migration must preserve stable storage/database interfaces.
