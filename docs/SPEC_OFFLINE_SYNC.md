# SPEC_OFFLINE_SYNC — never lose a capture

Owner: WP2. Lives in `src/lib/offline/`.

Requirement R2 says a capture is never lost. Exhibition halls have dead network (C1).
Everything below exists to satisfy those two facts together.

## The rule

**Save locally first. Sync afterwards. Always, even when the network looks fine.**

There is no "if online, post directly" branch. A single code path means the offline
path is exercised on every capture and therefore cannot rot — the alternative is a
fallback that has never run until the one morning it matters.

## Sequence

```
capture → generate clientLeadId (UUIDv4, on device, before anything else)
        → write { id, note, blobs, capturedAt } to IndexedDB
        → show the green tick and reset the screen        ← worker is free here
        → background: sync worker picks it up
```

The UI is done at step 3. Nothing after it can make the worker wait, and nothing after
it can fail in a way the worker has to understand.

## Sync worker

Runs on an interval, on regaining connectivity, and on app focus.

Per queued item: request presigned URLs → PUT each blob to R2 → `POST /api/leads` →
on 2xx delete the local record → on failure leave it queued and back off
(2s, 5s, 15s, 60s, then every 60s).

`clientLeadId` makes retries safe. A response lost in a dead hall network gets retried,
the server upserts, and no duplicate appears (D6). **Never regenerate the id on retry** —
that reintroduces exactly the duplicate this design exists to prevent.

## What the worker sees

A small dot beside their name. Two states, and only these words:

- green — everything sent
- orange — `3 saved on phone, will send when internet comes back`

The words *offline*, *queue*, *sync*, *server*, *upload*, *API* and *error* never appear
in Collect Mode. Errors are logged in full underneath (AGENT_RULES rule 4).

## Storage budget

Card image ~500KB after client-side downscale, voice clip ~100KB. 500 leads ≈ 300MB,
inside the browser's origin quota but not comfortably so. Downscale images on-device
before queueing, and delete the local record the moment the server confirms.

If a quota error ever occurs, stop accepting captures and say so loudly — silently
dropping a lead is the one failure this project cannot have.

## PWA

Installable, standalone display, portrait lock. The service worker caches the app shell
so Collect Mode opens with no network at all. Do **not** cache API GETs — stale lead
data in Desk Mode is worse than a loading state.

## What must be tested before this is called done

1. Aeroplane mode → capture 3 leads → all show saved, counter increments, orange dot
   reads "3 saved on phone".
2. Restore network → all 3 appear in Desk Mode, exactly once.
3. Kill the browser mid-queue, reopen → queue survives and drains.
4. Capture the same lead, force a retry after the server has already accepted it →
   still one lead.

Test 4 is the one that catches the expensive bug. Do not skip it.
