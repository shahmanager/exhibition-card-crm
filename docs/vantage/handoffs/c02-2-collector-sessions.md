# C02.2 — Scoped collector sessions/credentials

Branch: `codex/c02-2-collector-sessions`
Base: `codex/c02-1-exhibition-lifecycle` (stacked; depends on C02.1)
Head: `7738cfcdece4f5f5f39937470e9f529a16d6618e`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/2 (draft, base codex/c02-1-exhibition-lifecycle)
Status: done, not deployed

## Changed

- New `app/src/lib/auth/collector-scope.ts`: `CollectorDenial`, `assertSessionUsable` (expired/revoked → `UNAUTHENTICATED`, disabled → `FORBIDDEN`), `assertCollectorForExhibition` and `assertExhibitionScope` (cross-org/missing exhibition → `FORBIDDEN`).
- `POST /api/leads` resolves the active event with its `orgId` and pins the exhibition scope through the helper; a scope mismatch becomes 403, never a mis-attributed capture.
- New `app/tests/collector-sessions.test.ts` (6 tests): expired denied, revoked denied, disabled forbidden, wrong-exhibition denied, live scoped pass, guard deny-by-default static pins.

## Proof

- `npx tsx --test tests/collector-sessions.test.ts`: 6 pass, 0 fail.
- `npm run typecheck` clean.

## Contract for next slice (C03.1)

- Scope helpers are the denial vocabulary capture ingestion reuses; replay/cross-org `clientLeadId` keeps its existing 409 contract.

## Limitations

- Session expiry itself is still enforced in `getSession` (`gt(sessions.expiresAt, …)`); the lib pins the decision table so future callers cannot invent their own codes.
- No migration, no deployment.
