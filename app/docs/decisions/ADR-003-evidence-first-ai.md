# ADR-003: Evidence-first AI and sales-intent taxonomy

## Status

Accepted

## Date

2026-08-26

## Context

Client evidence can be printed card text, handwriting in the same photo, collector text,
or voice. Salespeople need precise requirements and commitment level, while models can
misread handwriting or overstate vague interest.

## Decision

Preserve original media/verbatim text; label evidence sources; use schema-validated AI
outputs; retain null/unknown values; display evidence beside inference. Separate
commercial intent (`CONFIRMED_ORDER`, `SOFT_ORDER`, `HOT_ENQUIRY`, `ENQUIRY`,
`GENERAL_INTEREST`, `NO_CLEAR_INTENT`) from HOT/WARM/COLD priority.

## Alternatives considered

- One free-form summary: rejected; hard to audit, filter, or distinguish an order.
- One lead temperature: rejected; urgency and commitment are different.
- OCR cropped to card: rejected; misses handwritten order/interest below card.
- Delete raw evidence after extraction: rejected; removes review/reprocessing path.

## Consequences

- Prompts, schemas, shared types, storage, queries, and UI must evolve together.
- Existing leads need explicit reprocessing to receive new derived fields.
- OCR/classification remains probabilistic; UI must expose photo and evidence.
- Future analytics can aggregate intent only with version/freshness awareness.
