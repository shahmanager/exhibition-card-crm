# C03.2 — Twenty Company/Person projection and sync status

Branch: `codex/c03-2-twenty-projection`
Base: `codex/c03-1-capture-ingestion` (stacked; depends on C03.1)
Head: `24a7ac466d7f8f352dc86b643b82bb372ea8f706`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/4 (draft, base codex/c03-1-capture-ingestion)
Status: done, not deployed

## Changed

- New `app/src/lib/crm/twenty-adapter.ts`: typed `TwentyPort` (`upsertCompany`/`upsertPerson` over Twenty REST via `fetch`; Bearer from env; no SQL anywhere) + `fakeTwentyPort` for tests.
- New `app/src/lib/crm/project.ts`: `decideMatch` (unique/none/ambiguous), `buildProjection`, `projectCapture` (ambiguous → deferred, zero adapter calls), `nextSyncState` (failure → `SYNC_FAILED` with attempts+1; success → `SYNCED`; no deletes).
- New `app/src/lib/db/crm.ts` + `app/migrations/0005_crm_outbox.sql` (additive; `crm_outbox` UNIQUE per capture, `crm_sync_state` PK per capture; rollback DROP TABLE).
- `POST /api/leads` enqueues outbox + `SYNC_PENDING` state in the same atomic `db.batch` as lead + assets + receipt.
- New `app/tests/twenty-projection.test.ts` (5 tests): ambiguity never attaches, typed-adapter-only projection, failure stays visible/retryable, atomic batch pin, additive-migration pin.

## Proof

- `npx tsx --test tests/twenty-projection.test.ts`: 5 pass, 0 fail.
- `npm run typecheck` clean.

## Contract for next slice (C04.1)

- `crm_sync_state.status` is the retry/read surface; evidence tables attach per `lead_id`/`client_lead_id`.

## Limitations

- No live Twenty call made; `TWENTY_REST_BASE_URL`/`TWENTY_API_KEY` unset here. Projection worker/retry route not yet wired — outbox rows accumulate `PENDING` until C04.3/next work claims them.
- Migrations 0004/0005 unapplied remotely.
