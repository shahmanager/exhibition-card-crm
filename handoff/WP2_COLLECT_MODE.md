# WP2 — Collect Mode, offline queue, PWA

**Assigned:** Zed · GPT-5.6 (wave 2) — hardest UX judgement and the most browser-API nuance in the project.
**Depends on:** WP0 scaffold, and WP1's `/api/uploads/sign` + `POST /api/leads`.
You can build against those contracts before WP1 lands — mock them locally, do not
edit WP1's files.

## Read before you start

`docs/AGENT_RULES.md` · `docs/SPEC_DESIGN.md` (Collect Mode overrides) ·
`docs/SPEC_OFFLINE_SYNC.md` · `docs/PROJECT_BRIEF.md` (persona: Ramesh) ·
`docs/SPEC_API.md`

## What a person can do when you are finished

Ramesh opens the app on a phone in aeroplane mode, photographs a card, holds a button
and says "he wants 200 units by Diwali, asked for a quote", taps Save, and sees a green
tick with his counter going to 15 — in under 15 seconds, one-handed, having typed
nothing. Three more captures with no network. Network returns; all four appear in the
database exactly once.

## The screen

**One screen. Forever.** No menu, no bottom nav, no back button, no settings, no lead
list. A collector cannot navigate anywhere else — not because items are hidden, but
because nothing else renders for their role.

Top to bottom:

1. **Header** — first name and a live counter: `Ramesh · 14 leads today`. Beside it a
   sync dot: green = everything sent; orange = `3 saved on phone, will send when
   internet comes back`. Those exact words. The words *offline, queue, sync, server,
   upload, API, error* never appear in this mode.
2. **Camera button** — ~40% of viewport height, 24px radius, accent-filled, camera icon
   above the label `TAKE CARD PHOTO` with a smaller Hindi line beneath. Opens the camera
   directly (`capture="environment"`). After capture it becomes the thumbnail with a
   small `Retake` link.
3. **`No visiting card? Tap here`** — small text link, skips the photo for a voice-only
   lead. Plenty of visitors have no card; without this the worker improvises badly.
4. **Hold-to-talk** — large, labelled `HOLD TO SPEAK`.
5. **SAVE** — large, green, disabled until there is a photo or a recording.

## Hold-to-talk: get this exactly right

Walkie-talkie. Records while the finger is **held down**, stops on release.

Do **not** implement tap-to-start / tap-to-stop. It confuses people who are mid-
conversation and it produces ten-minute recordings that cost money and say nothing.

- `pointerdown` starts, `pointerup` **and `pointercancel`** stop. A finger sliding off
  the button must stop the recording, not leave it running forever.
- Live animated waveform plus a seconds counter while held.
- Under 1 second on release = treat as an accidental tap, discard, no error shown.
- Hard cap 90 seconds with a visible countdown from 75.
- On release show the transcribed text in a box with a `Record again` button.
- Request microphone permission on first use with a plain-language explanation. If
  denied, the photo path must still work perfectly.

**Transcription:** try the browser Web Speech API on-device with `lang` auto-detect
across `hi-IN`, `mr-IN`, `gu-IN`, `en-IN`. **Always upload the raw audio file too,
regardless of whether transcription succeeded** — if the browser gets it wrong or is
unsupported, WP3 can transcribe server-side and nothing is lost. This is the whole
safety margin on the voice feature; do not optimise it away.

## Photo quality check — do it at the booth

On capture, before save: reject blurry, too dark, or no-card-like-text images with a
large friendly `Can't read this card clearly — take the photo again?` and a big Retake
button.

This must happen while the visitor is still standing there. Discovering it at the desk
that evening is worthless — the lead is gone.

A variance-of-Laplacian check on a downscaled canvas is enough. Tune the threshold to
be **permissive**: a false reject annoys a worker mid-conversation, which is worse than
a marginal image the manager can fix later. When unsure, let it through.

## Save

Green tick full-screen with spring physics · short vibration (`navigator.vibrate`) ·
short confirmation sound audible in a noisy hall · `Lead 15 saved`. Auto-reset to a
blank capture screen after 2 seconds — the worker never navigates back.

`UNDO` visible for those 10 seconds. It is the only correction a collector can make.
They cannot edit, delete or view past leads.

## Offline

Implement `docs/SPEC_OFFLINE_SYNC.md` exactly. The headline: **save to IndexedDB first,
always, even when online.** One code path means the offline path is exercised on every
capture and cannot rot. Generate `clientLeadId` on the device before anything else, and
**never regenerate it on retry**.

## Onboarding

First login only: three full-screen slides — photo, speak, save — then one guided
practice capture. Under 30 seconds total. Reachable again by long-pressing their name
in the header, and nowhere else; it must not add a control to the capture screen.

## PWA

Installable, standalone, portrait-locked. Service worker caches the app shell so
Collect Mode opens with no network. **Do not cache API GETs.**

## Definition of done — run all four

1. Aeroplane mode, capture 3, all saved, counter right, orange dot correct.
2. Network back, all 3 in the database exactly once.
3. Kill the browser mid-queue, reopen, queue drains.
4. Force a retry after the server already accepted a lead → still one lead.

Test 4 catches the expensive bug. Report in `handoff/REPORT_WP2.md` which of these you
ran on a real phone versus a desktop browser with throttling — they are not equivalent
and the difference matters for the camera and microphone paths.
