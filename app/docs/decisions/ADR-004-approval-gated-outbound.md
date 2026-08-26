# ADR-004: Approval-gated outbound and connector boundary

## Status

Accepted for Goal 2 foundation; sending connector not implemented

## Date

2026-08-26

## Context

Goal 2 drafts client follow-ups from visitor context, catalog, and research. Incorrect
claims, wrong recipient/context, or duplicate sends create direct commercial harm.
Different clients will use different catalog and communication providers.

## Decision

Generate editable drafts only from approved/evidenced context. Persist future draft,
approval, outbox, provider, and delivery states. Sending requires explicit manager
approval and idempotency. Keep client capability/policy in Vantage module configuration
and provider code behind adapters.

## Alternatives considered

- Automatic AI send: rejected; insufficient control/evidence.
- Browser-only mailto/WhatsApp as full integration: useful interim handoff but lacks
  delivery/audit/retry truth.
- Provider logic embedded in lead route/UI: rejected; couples core CRM to one client.

## Consequences

- Goal 2 needs persistent outbox/audit schema before production sending.
- Approved catalog/research sources and claims are required input.
- Goal 3/4 interaction records can later record replies and update CRM history.
- Feature flags cannot bypass approval policy.
