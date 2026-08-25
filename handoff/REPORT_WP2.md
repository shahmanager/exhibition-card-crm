# WP2 handoff report

## What a person can now do

A collector can photograph a visiting card or choose a voice-only lead, hold to record a spoken note, and save the capture locally on the device before any network work begins; queued captures drain in the background when connectivity returns.

## Implemented

- `app/src/app/(collect)/capture/page.tsx` and `app/src/components/capture/CollectScreen.tsx`
  - Single-screen Collect Mode layout with large camera, hold-to-speak, and save targets.
  - Camera input uses `capture="environment"`.
  - Voice recording uses pointer-held semantics and stops on pointer release/cancel.
  - 90-second recording cap, accidental sub-second recording discard, transcription hook, and raw audio retention.
  - Triple-channel save confirmation: visual tick, vibration, and short sound.
  - Local lead counter and the specified saved-on-phone status wording.
  - Local correction affordance (`UNDO`) for the queued capture window.
- `app/src/lib/offline/queue.ts`
  - IndexedDB persistence using the existing `idb` dependency.
  - Device-generated UUIDv4 `clientLeadId` retained across retries.
  - Local-first queue path for every capture, including when online.
  - Presign → upload each asset → POST lead sequence.
  - Retry backoff of 2s, 5s, 15s, 60s, then 60s intervals.
  - Worker runs on interval, focus, and regained connectivity.
- `app/src/lib/media/capture.ts`
  - Client-side JPEG downscale.
  - Permissive brightness/contrast readability check.
  - MediaRecorder helper and Web Speech API hook.
- `app/public/manifest.json`, `app/public/sw.js`, `app/public/icons/icon.svg`
  - Installable standalone portrait PWA metadata.
  - Service worker app-shell fallback with API requests intentionally excluded from caching.

## Browser flows run

None. No real phone or browser session was available in this environment. The required aeroplane-mode, reconnect, browser-restart, and idempotent-retry flows remain unrun.

## Validation

- `diagnostics` on `app/src/components/capture/CollectScreen.tsx`: no errors or warnings.
- `diagnostics` on `app/src/lib/offline/queue.ts`: no errors or warnings.
- `diagnostics` on `app/src/lib/media/capture.ts`: no errors or warnings.
- `npx tsc --noEmit --pretty false`: failed because the existing project has 22 errors in WP1/WP3/WP0-owned files (`src/app/api/auth/**`, `src/app/api/leads/[id]/draft-followup/**`, `src/app/api/uploads/sign/**`, `src/lib/ai/pipeline.ts`, `src/lib/auth/session.ts`, `src/lib/leads/queries.ts`). No WP2 file appears in the failure list.

## Stubbed, faked, or unimplemented

- `/api/uploads/sign` and `/api/leads` are consumed according to the frozen API contract but are not implemented by WP2; WP1 owns them.
- User identity is read from `/api/auth/me`; until WP1 is available, the screen uses a generic `Collector` display name.
- Web Speech recognition currently selects `en-IN`; browser-level language auto-detection across Hindi, Marathi, Gujarati, and English is left to the browser because the Web Speech API has no portable multi-language auto-detect contract. Raw audio is always retained for server-side fallback.
- The readability check is intentionally permissive and is not a full card/text detector.
- PWA icons are provided as one scalable SVG rather than raster variants.
- Onboarding slides and guided practice capture are not implemented yet.
- Undo only removes the locally queued record; a capture already accepted and removed by the server cannot be recalled by this client-only affordance.
- No real-device camera, microphone, quota, service-worker restart, or airplane-mode test was run.

## Assumptions

- The sign endpoint returns `{ storageKey, uploadUrl }` directly, as specified.
- The lead endpoint accepts the frozen `CreateLeadRequest` body and returns any successful 2xx JSON response.
- Browser support includes IndexedDB, `crypto.randomUUID`, MediaRecorder, and `createImageBitmap`; unsupported optional APIs fail open for photo capture where possible.
- Collect Mode can use the browser's local counter until WP1 provides a collector-safe today-count endpoint.

## Blockers

No WP2 blocker entry was needed. The typecheck failures listed above belong outside WP2's ownership boundary and must be resolved by their owners/integrator before the whole app can be reported clean.
