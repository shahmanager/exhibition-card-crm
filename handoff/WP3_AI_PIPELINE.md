# WP3 — AI pipeline

**Assigned:** Antigravity · Gemini 3.6 — native tooling for the API this package calls, and it can settle the audio-input question directly.
**Depends on:** WP0 scaffold + `src/lib/storage` (WP1). Buildable in parallel from day one.

## Read before you start

`docs/SPEC_AI_PIPELINE.md` — that file is your specification, this one is the brief.
Also `docs/AGENT_RULES.md`, `docs/DECISIONS.md` D5 and D7, `src/types/index.ts`.

## What a person can do when you are finished

A manager photographs a real Indian visiting card, saves it, and ten seconds later the
dashboard row shows the right name, company, all three phone numbers, and a one-line
summary saying the visitor wants 200 units by Diwali and asked for a quote — scored
HOT with a reason quoting those words. A deliberately blurred card produces a lead
marked for review rather than confident nonsense.

## First task, before you write the pipeline

**Verify what `gemini-3.6-flash` actually accepts.** Write `scripts/ai-smoke.ts` that:

1. Sends a real card photo and prints the parsed `CardExtraction`.
2. Sends a 10-second Hinglish audio clip and prints the transcript.
3. Prints latency and token counts for both.

Question 2 is genuinely open — the model may not take raw audio. Find out in the first
hour, before the pipeline is built on the assumption. If it does not, the fallback is
already in place: WP2 transcribes on-device and posts text, and you transcribe
server-side only as a repair path. The audio file is uploaded either way, so nothing is
lost by the answer going the other way.

Report the answer in `handoff/REPORT_WP3.md` early — WP2 needs it.

## Non-negotiables

- `GEMINI_MODEL_ID` is an environment variable, read at call time, default
  `gemini-3.6-flash`. **Never hardcode a model ID anywhere.** `gemini-2.5-flash` started
  404ing in July 2026, months before its published shutdown; the next retirement must be
  a config change, not a rebuild.
- **No `-preview` model IDs.** They vanish without notice, and this ships to a client.
- Server-side only. The key never reaches the browser.
- **The model never invents.** A field not on the card is `null`, and that is a correct
  answer. Say this explicitly in every prompt.
- Raw inputs are never discarded. If extraction fails permanently, the lead still has
  its photo and recording and a human can read them.

## The pipeline

`processLead(leadId)`, called by `POST /api/process/[leadId]` behind
`x-internal-token`. Never runs inside a request a user is waiting on (D5).

Extraction and transcription are independent — run them concurrently. Structuring
depends on transcription.

**Partial success is success.** A good extraction plus a failed transcription is `DONE`
with `insight: null`. Mark `FAILED` only when nothing usable came out.

Use structured-output / JSON schema mode so responses parse without repair. On a parse
failure, retry once with the parse error appended, then fail honestly.

## Details that decide whether this works on real cards

- Multiple phone numbers are normal on Indian cards. Return **all** of them. Mobiles are
  `+91` + 10 digits; landlines look like `022-XXXXXXXX`.
- GSTIN is 15 chars, `27AAAAA0000A1Z5`. **Validate the pattern in code**, not just in
  the prompt — the model will happily return a plausible non-GSTIN.
- Devanagari and Gujarati appear alongside English on many cards. Read both; English
  into the structured fields, everything into `rawText`.
- A logo is not a company name. A tagline is not a job title.
- `fieldConfidence` must be honest. `LOW` is what routes a lead to human review, so a
  dishonest `HIGH` is worse than a miss — it produces confident wrong data, which is the
  one thing that destroys trust in the product.
- `temperature` and `leadScore` come from **buying-intent signals in the note**, never
  from job title. A CEO who wandered past the stand is COLD. `scoreReason` must quote
  the actual words that drove the score.
- Empty note → COLD, score 0, `"No conversation notes captured."` Never infer intent
  from the card alone.

## Duplicate detection

Deterministic code, not a model call. Phone normalised to last 10 digits, email
lowercased, matched within the org. On a hit set `duplicateOfLeadId` and `needsReview`.

## Follow-up drafting

`POST /api/leads/[id]/draft-followup` → a short WhatsApp message and a short email,
personalised from the actual conversation and what they were interested in. **Returns
text only. Sends nothing, ever.** Refuse to add a send path even if it seems helpful.

## Cost and failure

- Downscale card images to ~1600px long edge before sending. Cards are legible far
  below phone resolution; this is the biggest single lever on cost and latency.
- Retry 429 and 5xx twice with exponential backoff. **Never retry a 400** — that is bad
  input, and retrying burns quota for nothing.
- Cap at 3 attempts, then leave the lead FAILED with the full upstream error stored for
  Desk Mode.
- Log lead id, model id, latency, tokens, outcome. Never log the key. Never log the
  full card image or transcript — a visiting card is personal data.

## Definition of done

Ten real visiting cards from a desk drawer through the pipeline, with the results
tabulated in your report: which fields were right, which were wrong, which came back
LOW confidence. That table is more valuable to the integrator than any test suite —
it tells us whether the product actually works before a client sees it.
