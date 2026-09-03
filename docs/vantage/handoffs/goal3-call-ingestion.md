# Goal 3 — Call-recorder ingestion end-to-end

Branch: `codex/goal3-call-ingestion`
Base: `codex/goal6-finish-design` (stacked)
Head: `06755971a3e1f8b6f34da30b3b225aaf56311e9f`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/9 (draft, base codex/goal6-finish-design)
Status: done, not deployed

## Phone data plan

- Android: OEM always-record → Autosync/FolderSync Wi-Fi-only → per-salesperson Drive
  folder → `POST /api/calls/poll` (internal token) → KV immutable evidence +
  interaction (`sourceSystem: 'drive'`, idempotency `drive:<fileId>`).
- iPhone: no auto path exists; iOS 18.1+ manual record → manual conversation entry, or
  manager NOTE. Coverage registry marks `IPHONE_MANUAL`/`NONE` and the timeline says so.
- Handset audit checklist added to `CALL_INGESTION_DRIVE.md` §7; audit count goes to
  the client before coverage is promised (CLIENT_ANSWERS Q2 still open).

## Changed

- `src/lib/calls/drive.ts`: `DrivePort` (REST list/download, bearer from env) +
  fixture port, Samsung/Xiaomi/generic filename parsers, `pollFolder` with injected
  deps (oversize refused, unparseable queued, cursor always saved).
- `src/lib/calls/coverage.ts`: source labels, coverage sentence, 3-day stale alert.
- `src/lib/db/calls.ts` + `migrations/0008_call_sources.sql` (additive).
- `POST /api/calls/poll` (internal token), `GET`+`POST /api/calls/coverage`
  (manager-only, org-scoped source registry).
- Conversations screen: coverage sentence + stale-device alert banner.
- `tests/calls-drive-ingest.test.ts` (8 tests).

## Proof

- Full `npm test`: 281 pass, 0 fail (exit 0).
- `npm run typecheck` clean; `npm run build` clean (both new call routes compiled).

## Limitations

- No live Drive run: `DRIVE_ACCESS_TOKEN` unset; service-account flow out of scope.
- Fleet audit unperformed — coverage numbers are unknown until it is.
- Retention: nothing auto-deletes; owner sign-off still required.
- No remote migration apply, no deployment.
