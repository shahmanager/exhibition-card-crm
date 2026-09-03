# C04.2 — Structured extraction, needs and commercial-intent proposals

Branch: `codex/c04-2-commercial-proposals`
Base: `codex/c04-1-evidence-domain` (stacked; depends on C04.1)
Head: `788204fe5a9c7193a0a08a056ffd05419003b567`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/6 (draft, base codex/c04-1-evidence-domain)
Status: done, not deployed

## Changed

- New `app/src/lib/commercial/proposals.ts` (zod): full proposal schema (identity, address, website/domain, printed vs handwritten vs voice, products, quantities, both commitment sides, `ENQUIRY`/`QUALIFIED_NEED`/`HOT_SOFT_ORDER`/`CONFIRMED_ORDER_PROPOSAL`, confidence, evidence refs); `validateExtractionOutput` (null/empty → `EMPTY`, never success); `correctProposal` (new version, provenance retained, original untouched); fixture `ExtractionProvider` + `runExtraction` (no live model).
- New `app/src/lib/db/proposals.ts` + `app/migrations/0007_proposals.sql` (additive; `extraction_runs` + versioned `commercial_proposals`; rollback DROP TABLE).
- New `app/tests/commercial-proposals.test.ts` (7 tests): invalid schema rejected, missing output never successful, enquiry vs hot soft-order distinct, correction with provenance, fixture end-to-end, no-execute static pin, additive-migration pin.

## Proof

- `npx tsx --test tests/commercial-proposals.test.ts`: 7 pass, 0 fail.
- `npm run typecheck` clean.

## Contract for next slice (C04.3)

- Proposal payload shape is the CRM presentation source: summary, products wanted, commitments, enquiry vs soft-order classification.

## Limitations

- Fixture-tested only; no live Gemini run claimed. Proposal persistence wiring (worker writing runs/versions) is still open — tables + validation ready.
- Migration 0007 unapplied remotely.
