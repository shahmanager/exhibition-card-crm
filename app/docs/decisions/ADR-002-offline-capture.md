# ADR-002: Offline-first idempotent capture

## Status

Accepted

## Date

2026-08-26 (records an existing decision)

## Context

Exhibition networks are slow, intermittent, or stalled. A collector cannot wait for
upload and AI before meeting the next visitor, and duplicate retries must not create
duplicate CRM records or media objects.

## Decision

Create a UUIDv4 `clientLeadId` on device, persist capture/blobs to IndexedDB before
network work, retry with bounded waits/backoff, use deterministic media keys, and make
lead creation idempotent on `clientLeadId`. All drain triggers share one active promise.

## Alternatives considered

- Online-only form: rejected; loses leads/blocks operator in poor connectivity.
- Service worker background sync only: support varies and cannot be sole recovery path.
- Server-generated id before local save: rejected; requires network before durable local
  identity.
- Timestamp/name idempotency: rejected; collisions and edits make it unreliable.

## Consequences

- IndexedDB schema and queue compatibility are production data concerns.
- Device storage-full errors need explicit operator recovery.
- Idempotency is enforced on both device and server because either can retry/crash.
- Queue state must distinguish safe-on-device, syncing, server-saved, and auth failure.
