# C03.1 — Replay-safe capture ingestion

Branch: `codex/c03-1-capture-ingestion`
Base: `codex/c02-2-collector-sessions` (stacked; depends on C02.2)
Head: `1d33d45c1e85903d2c704df9153ca8c9e4360740`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/3 (draft, base codex/c02-2-collector-sessions)
Status: done, not deployed

## Changed

- New `app/src/lib/captures/ingest.ts`: `isCaptureUuid`, `classifyReplay` (create/replay/conflict), `buildAssetKey`, `dedupeAssets`, `captureReceipt` (receivedAt vs device capturedAt, skew, IST server-day via C02.1).
- New `app/src/lib/db/captures.ts` (Drizzle table, mirrors migration; `schema.ts` untouched per additive-table pattern) + `app/migrations/0004_capture_receipts.sql` (CREATE TABLE only, no ALTER; rollback DROP TABLE).
- `POST /api/leads` uses the helpers; replay returns the existing lead before any insert (no duplicate evidence); single `db.batch` now writes lead + assets + receipt + sync stamp atomically.
- New `app/tests/capture-ingestion.test.ts` (6 tests): UUID idempotency key, concurrent-replay convergence, deterministic keys, receivedAt day attribution, atomic-batch static pin, additive-migration pin.

## Proof

- `npx tsx --test tests/capture-ingestion.test.ts`: 6 pass, 0 fail.
- `npm run typecheck` clean.

## Contract for next slice (C03.2)

- `capture_receipts.server_day` is the IST attribution source; Twenty projection outbox attaches in the same batch pattern.

## Limitations

- Migration 0004 not applied to any remote D1; local/CI only until integrator approves.
- True concurrent-DB race still resolves via the pre-existing UNIQUE `leads_client_id_idx`; second writer gets a constraint error, not a silent duplicate.
