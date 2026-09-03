# CALL_INGESTION_DRIVE.md — call recordings via phone → Google Drive

**Status:** design, not built. Supersedes the cloud-telephony connector in
`PLATFORM_ARCHITECTURE.md` §5, which is void — the client has ruled out cloud telephony
(`CLIENT_ANSWERS.md` §2).
**Written:** 2026-08-27.

---

## The question asked

> "Can we move recordings to Google Drive? Can we automate that from their phone to Drive?"

**Yes, on Android, with a real caveat about coverage.** The chain is:

```
OEM dialer's built-in call recorder   (writes .m4a/.mp3 to a phone folder)
        ↓  folder-sync app, Wi-Fi only
Google Drive folder, one per salesperson
        ↓  CardDesk polls the Drive API on a schedule
Transcribe → match to a party by phone number → interaction record
```

Every link works today. The weak one is the first, and it is weak for reasons outside
anyone's control.

---

## 1. Recording on the phone

**Third-party call-recorder apps are not an option.** Google changed Play Store policy on
11 May 2022 to prohibit apps from using the Accessibility API to capture remote call
audio. Apps that still claim to do it either record only the local microphone (useless —
you get your own salesperson and not the customer) or are sideloaded and will break.

**OEM built-in recorders do still work,** and this is the path. Samsung, Xiaomi/Redmi,
Vivo, Oppo, OnePlus, Realme and Motorola all ship call recording in their own dialer, and
those recorders are not subject to the Accessibility restriction. In the Indian market
that covers the large majority of handsets. Typically: Phone app → Settings → Call
recording → **Always record**, which is the setting that matters — per-call manual
recording will not survive contact with a working day.

**Known failure modes, all of which need answering before this is promised to anyone:**

- **Region and carrier gating.** Recording is disabled in some regions by policy and by
  some carrier/device combinations. Needs testing on the actual handsets.
- **iPhone effectively cannot do this.** iOS has no third-party call recording, and
  Apple's own call recording (iOS 18.1+) writes to Notes, is region-limited, and plays an
  audible announcement. **If any of the field team is on iPhone, they are not covered by
  this design at all.** That is a coverage hole, not a bug — and the product must say so
  rather than silently showing an incomplete history.
- **Missed calls are invisible.** There is no recording for a call that never connected,
  so "he did not call back" is not answerable from this source. Cloud telephony would
  have answered it.
- **Folder path and filename format vary by OEM.** Samsung writes
  `/Recordings/Call/`, Xiaomi `MIUI/sound_recorder/call_rec/`, others differ. Filenames
  usually carry the number and a timestamp — `Call recording <name>_<number>_<date>.m4a`
  — but the pattern is per-OEM and must be parsed per-OEM, with an unparseable-name queue.

## 2. Phone → Drive

**The Google Drive Android app does not auto-sync arbitrary folders.** It backs up app
data and photos, and a February 2026 update added the Downloads folder — none of which is
the call-recording folder. A dedicated sync app is required.

The workable options, in order of preference for this deployment:

| Option | Notes |
|---|---|
| **Autosync for Google Drive** (MetaCtrl) | Purpose-built one-way folder→Drive sync, Wi-Fi-only option, battery-aware, a paid unlock per device. The standard answer, and the one to pilot. |
| **FolderSync** | More configurable, more to get wrong. |
| **Syncthing** | No Google account involved and no per-device fee, but needs an always-on endpoint — which the client has, in the Tally PC. Worth considering as the second pilot. |
| **Automate / Tasker** | Only if a custom rule is genuinely needed. Fragile and unsupportable across a mixed fleet. |

Configure **one Drive folder per salesperson**, not a shared one. It makes ownership
unambiguous, it makes revocation a single permission change when someone leaves, and it
means a mis-parsed filename still has a known owner.

Set **Wi-Fi-only** upload. Audio on mobile data, all day, from a field team, is a
complaint waiting to happen — and it is the fastest way to have the app uninstalled.
The cost is latency: recordings arrive when the phone reaches Wi-Fi, which may be
evening. Nothing in the product may imply real-time call visibility.

## 3. Drive → CardDesk

A Google Cloud **service account** with domain-wide delegation, or per-user OAuth if the
client is not on Google Workspace. Poll with `files.list` filtered on
`modifiedTime > lastCursor` per folder, ordered by `modifiedTime`, storing the cursor per
folder. Drive's `changes.watch` push channel exists but needs a public webhook and expires
every few days; polling on the existing cron is simpler and this data is not real-time
anyway.

Per file: download, store the bytes as immutable evidence (invariant I2), record
`sourceSystem: 'drive'`, the Drive file id and its `modifiedTime` as `asOf` (I6), then
transcribe and diarise. The Drive file id is the natural idempotency key — the same
recording must never produce two interactions.

**Contact matching** comes from the number in the filename, normalised to E.164, matched
against `contact_channels`. An unmatched or unparseable number goes to a review queue and
is **never** silently attached to the nearest-looking party.

## 4. What this design cannot do, and must therefore say

Every one of these is a place where the product must show its limits rather than imply
completeness:

- It cannot guarantee that a call happened and was not recorded. A salesperson with
  recording switched off, or on an iPhone, or out of storage, produces silence that looks
  identical to "no calls today". **The interaction timeline must state which numbers are
  covered by recording and which are not** — otherwise an owner reads absence as evidence.
- It cannot see missed or unanswered calls.
- It cannot report call duration or direction reliably; both come from the filename where
  the OEM provides them.
- It gives no delivery guarantee. A phone that is lost, wiped, or never rejoins Wi-Fi
  takes its recordings with it. For a burden-of-proof use case that matters: the sync must
  be verified as working per device, and a device that has not uploaded in N days should
  raise an operational alert rather than fading quietly.

## 5. What to do first

1. **Audit the fleet.** Make, model, OS version, and whether call recording is available
   and enabled. This determines the coverage number, and there is no point designing
   further until it is known.
2. **Pilot one phone** end to end: enable always-record, install Autosync, confirm files
   land in Drive with a parseable filename, and confirm the number can be extracted.
3. **Then** build the Drive connector, because by that point the filename formats and the
   real coverage are facts rather than assumptions.

## 6. iPhone and Android data plan (built 2026-09-03)

The team uses both (CLIENT_ANSWERS §8), so one path cannot cover the fleet:

| Phone | Path | Latency | Coverage |
|---|---|---|---|
| Android (OEM dialer) | Always-record → Autosync/FolderSync, Wi-Fi-only → per-salesperson Drive folder → `POST /api/calls/poll` (internal token) → KV evidence + interaction | Hours | Automatic once audited |
| iPhone | No background recording exists. iOS 18.1+ manual record (announced, lands in Notes) → salesperson uploads through manual conversation entry; otherwise the manager logs a NOTE | Manual | `IPHONE_MANUAL` — timeline states it |
| Either, as fallback | Manager logs NOTE via the conversations screen | Manual | Always available |

Rules the implementation keeps:

- `call_sources` records per-collector source (`ANDROID_AUTO` / `IPHONE_MANUAL` /
  `NONE`), folder, poll cursor and last-seen time (migration 0008, additive).
- The conversations screen states the coverage sentence and alerts on a device silent
  for over 3 days. Silence never renders as "no calls were made".
- Drive file id is the idempotency key (`drive:<fileId>`); unparseable names land in
  the unmatched queue with the filename attached, never silently attached.
- Call audio never auto-deletes (burden-of-proof requirement, CLIENT_ANSWERS §3).
  Retention still needs the owner's sign-off; until then nothing expires.

## 7. Handset audit checklist (per device)

Make · model · OS version · dialer recorder present · always-record on · sync app +
Wi-Fi-only on · test file in Drive with parseable name · recorded source in
`call_sources`. The audit count goes to the client before coverage is promised.

---

Sources consulted 2026-08-27: [Google Play policy change on Accessibility API call
recording, May 2022](https://www.recordinglaw.com/how-to-record-phone-calls-on-android-devices/),
[OEM dialer recording availability by brand, 2026](https://voicit.com/en/blog/human-resources/how-to-record-calls-on-android/8106/),
[phones with automatic call recording in 2026](https://electronics.alibaba.com/question/phones-with-automatic-call-recording-what-works-in-2026),
[Google Drive Android folder auto-sync limitations](https://support.google.com/drive/thread/8986826?hl=en).
