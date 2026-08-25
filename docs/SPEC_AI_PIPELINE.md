# SPEC_AI_PIPELINE — the model layer

Owner: WP3. Everything here lives in `src/lib/ai/`. No other package calls a model.

## 0. Rules that override convenience

- **Model IDs are environment variables.** `GEMINI_MODEL_ID` (default `gemini-3.6-flash`).
  Never hardcode. `gemini-2.5-flash` began returning 404 in July 2026 months before its
  published shutdown; the next retirement must be a config change, not a rebuild (D7).
- **No `-preview` model IDs.** They are withdrawn without notice.
- **Server-side only.** The Gemini key never reaches the browser.
- **The model never invents.** A field absent from a card is `null`. That is a correct
  answer, not a failure. Say so explicitly in every prompt.
- **Raw input is never discarded.** The card image and the voice file are stored before
  any model runs, and are kept whatever the model returns. If extraction fails
  permanently, the lead still has its photo and its recording, and a human can read them.

## 1. Entry point

`processLead(leadId)` — called by `POST /api/process/[leadId]`, never inside a request
that a user is waiting on (D5).

```
load lead + assets
  → set PROCESSING
  → A: extract card         (if a CARD_IMAGE asset exists)
  → B: transcribe voice     (if a VOICE_NOTE asset exists)
  → C: structure conversation (needs B or a typed note; skip if neither)
  → denormalise into columns
  → D: duplicate detection
  → set needsReview
  → DONE, or FAILED with the full upstream error text
```

A and B are independent — run them concurrently. C depends on B.

Partial success is success: a lead with a good extraction and a failed transcription
is `DONE` with `insight: null`. Only mark FAILED when nothing usable was produced.

## 2. A — card extraction

Input: the card image bytes. Output: `CardExtraction` (see `src/types/index.ts`).

Use structured output / JSON schema mode so the response parses without repair. If the
response still fails to parse, retry once with the parse error appended, then fail.

Prompt must cover, because Indian visiting cards break naive extraction:

- Multiple phone numbers are normal. Return **all** of them, in `phones`, in the order
  they appear. Mobiles are `+91` followed by 10 digits; landlines look like
  `022-XXXXXXXX` or `(022) XXXXXXXX`. Normalise to E.164 where unambiguous, and keep
  the original characters in `rawText` regardless.
- GSTIN is 15 characters, `27AAAAA0000A1Z5`. Return it only if it matches that shape.
  **Validate in code as well** — do not trust the model's pattern matching.
- Some cards carry Devanagari or Gujarati script alongside English. Read both; put the
  English form in the structured fields and everything in `rawText`.
- A company logo is not a company name. A tagline is not a job title.
- `rawText` is verbatim and complete. It is the audit trail when the manager disputes
  a field, and it feeds search.
- `fieldConfidence` is honest. Mark `LOW` for anything read off a blurry region, a
  stylised font, or a partially obscured line. A dishonest HIGH is worse than a LOW,
  because LOW is what routes the lead to human review.

## 3. B and C — voice and conversation

**B, transcription.** Send the audio to Gemini directly if the model accepts raw audio
input. *This is unverified — verify it with a 10-second clip before building on it.*
If it does not, the fallback is the browser Web Speech API transcribing on-device and
posting text (WP2 already has the hook for this); the audio file is uploaded and kept
either way, so nothing is lost by choosing wrong.

Output: `noteTranscript` in the spoken language, `noteLanguage` (BCP-47), and
`noteTranscriptEn`. Expect Hindi, Marathi, Gujarati, English and code-mixed Hinglish,
often within one sentence. Do not force the speaker into one language.

**C, structuring.** Input: `noteTranscriptEn` plus the extracted company and job title
for context. Output: `ConversationInsight`.

- `temperature` and `leadScore` come from **buying-intent signals in what was said** —
  a stated need, a quantity, a timeline, a request for a quote, a follow-up asked for.
  A senior job title on its own is not intent. A CEO who wandered by is COLD.
- `scoreReason` is one line and must cite the actual words that drove the score. This
  is what makes the manager trust the number.
- `summary` is one sentence, written for a salesperson scanning fifty rows.
- Empty note → `temperature: COLD`, `leadScore: 0`,
  `summary: "No conversation notes captured."` Never guess from the card alone.

## 4. Ask Your Leads

Two-step, and the split matters. **Do not put lead data in a prompt and ask for an
answer** — it does not scale past a few dozen rows and it invents leads.

1. **Interpret.** Model turns the question into a structured filter — temperature,
   stage, city, date range, collector, free-text terms. Structured output, schema-bound.
2. **Query.** Run that filter as real SQL against `leads`. This is the source of truth.
3. **Answer.** Give the model *only the returned rows* and ask for prose. Instruct it
   plainly: if the row set is empty, say nothing matched and suggest a broader question.
   It must not name a lead that is not in the rows it was given.

Return `interpretation` to the UI so the manager can see how the question was read.
An answer the user cannot audit is an answer they will not trust twice.

## 5. Duplicate detection

Deterministic, not a model call. Normalise phone to last 10 digits and email to
lowercase; look for an existing lead in the same org. On a hit, set
`duplicateOfLeadId` and `needsReview`. The UI phrases it in human words —
"Ramesh already saved this card at 11:04 today" — with both leads side by side.

## 6. Failure, cost, and logging

- Retry transient errors (429, 5xx) twice with exponential backoff. Never retry a 400 —
  that is a bad prompt or bad input and retrying burns quota to no purpose.
- `processingAttempts` caps at 3, then the lead sits FAILED with a Retry button.
- Log at the boundary: lead id, model id, latency, token counts, and the outcome —
  enough to reconstruct a failure from logs alone. **Never log the key, and never log
  the full card image or transcript** (a visiting card is personal data).
- Downscale card images to ~1600px on the long edge before sending. Cards are legible
  well below phone-camera resolution, and this is the single biggest lever on both cost
  and latency.
