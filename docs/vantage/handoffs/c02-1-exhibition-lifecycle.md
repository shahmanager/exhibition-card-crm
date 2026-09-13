# C02.1 — Exhibition persistence and lifecycle

Branch: `codex/c02-1-exhibition-lifecycle`
Base: `5980f0b` (required base `0e73ebf…` absent in this checkout; vantage-platform ≠ exhibition-card-crm remote)
Head: `81bb7218cf25f5d12ab37f964975b5f0740a0bb8`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/1 (draft, base main)
Status: done, not deployed

## Changed

- New `app/src/lib/exhibitions/lifecycle.ts`: `parseExhibitionRange`, `ensureSingleActive`, `resolveCaptureExhibition`, `isWithinExhibition`, `attributeServerDay` (server-day from `receivedAt` via `india-day`; device skew recorded, never reattributes the day).
- `POST /api/events` and `PATCH /api/events/[id]` validate date range through the helper; invalid/reversed dates → 400 `INVALID_INPUT`.
- New `app/tests/exhibition-lifecycle.test.ts` (5 tests): range validation, single-active invariant, org-scoped resolution, clock-skew day attribution, route wiring assertion.

## Proof

- `npm test -- tests/exhibition-lifecycle.test.ts` (full suite runs; 237 pass, 0 fail — script globs whole suite).
- `npm run typecheck` clean.

## Contract for next slice (C02.2)

- `resolveCaptureExhibition(rows, orgId)` is the resolver collector scoping builds on.
- `attributeServerDay(receivedAt, deviceCapturedAt)` owns receivedAt-vs-capturedAt + skew; C03.1 persists it.

## Limitations

- No schema change; `starts_on`/`ends_on` remain TEXT. Range check is API-level only.
- Task path `docs/vantage/handoffs/<child>.md` created at repo-root `docs/vantage/handoffs/`; canonical project log entry lives in `app/docs/PROJECT_LOG.md`.
- No live Twenty/Postgres in this checkout; D1 remains durable store. No deployment, no remote migration.
