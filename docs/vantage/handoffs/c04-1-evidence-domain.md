# C04.1 — Immutable card/photo/voice/written-note evidence

Branch: `codex/c04-1-evidence-domain`
Base: `codex/c03-2-twenty-projection` (stacked; depends on C03.2)
Head: `d93f3fb175bce64152728ab9aa3b53285655542b`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/5 (draft, base codex/c03-2-twenty-projection)
Status: done, not deployed

## Changed

- New `app/src/lib/evidence/items.ts`: `EvidenceKind` (`CARD_PHOTO`/`VOICE`/`WRITTEN_NOTE`), blob-rejecting `parseEvidenceRef`, `dedupeEvidenceRefs`, `assertSingleCaptureScope` (a conversation cannot attach to another capture).
- New `app/src/lib/db/evidence.ts` + `app/migrations/0006_evidence.sql` (additive; UNIQUE per `storage_key`; no BLOB; rollback DROP TABLE).
- `POST /api/leads` writes deduplicated, scope-checked evidence rows in the same atomic batch; replay path still returns before any insert.
- New `app/tests/evidence-domain.test.ts` (6 tests): voice/note separation, keys-not-blobs, replay dedup, single-conversation scope, write-once static pin, additive-migration pin.

## Proof

- `npx tsx --test tests/evidence-domain.test.ts`: 6 pass, 0 fail.
- `npm run typecheck` clean.

## Contract for next slice (C04.2)

- `evidence_items` rows are the provenance refs extraction/proposal records cite; corrections never edit these rows.

## Limitations

- `WRITTEN_NOTE` rows from AI-spotted handwriting are not yet written (pipeline-owned); lib + table ready.
- Migration 0006 unapplied remotely.
