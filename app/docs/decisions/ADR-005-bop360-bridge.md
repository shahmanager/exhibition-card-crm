# ADR-005: BOP360 bridge via server-side forward on the collector session

## Status

Accepted (branch `codex/bop360-bridge`, not deployed)

## Date

2026-09-12

## Context

BOP360 already ingests CardDesk-shaped captures replay-safely and links them
to Twenty Company/Person server-side, but its HTTP layer only accepted Twenty
Bearer tokens — which the CardDesk edge does not have. CardDesk already
processes leads idempotently on `clientLeadId` (ADR-002) with bounded retries.

## Decision

- BOP360 accepts its own event-scoped collector session on
  `POST /vantage/v1/captures` only; workspace comes from the session row.
- CardDesk forwards each DONE lead server-side with `clientLeadId` as
  `captureUuid`, records SENT/LINKED/FAILED per lead, and never rewrites
  processing status. Media bytes stay in CardDesk KV; references cross.
- CRM linking stays inside BOP360 on Twenty credentials, exactly once per
  capture (claim + idempotency key + LINKED short-circuit).

## Alternatives considered

- CardDesk calls BOP360 with a Twenty admin/API token: rejected; admin
  credential on the edge, widest blast radius.
- BOP360 accepts collector sessions on every route: rejected; widens the
  exception beyond the single route that needs it.
- Duplicate extraction/CRM state in CardDesk: rejected; two truths for one
  visitor.

## Consequences

- Collector session issuance/rotation/revocation is a BOP manager operation;
  CardDesk stores the session as a server secret.
- A second delivery replays the original capture (no duplicate
  Company/Person/lead/evidence) by construction on both sides.
- Live proof (synthetic capture → one linked capture) needs the staging
  instance; tests prove mapping, replay, denial, and fail-closed behavior.
