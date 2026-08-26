# AI pipeline specification

## Purpose

Turn original exhibition evidence into editable CRM facts without losing provenance or
overstating commercial commitment.

## Configured models

- Primary: `gemini-3.5-flash-lite`
- Fallback: `gemini-3.1-flash-lite`
- Source: `wrangler.jsonc`, read at call time by `src/lib/ai/client.ts`

User-provided quota snapshot on 2026-08-26 showed 15 RPM, 250K TPM, and 500 RPD for
both configured Lite models. Treat console quota as authoritative and recheck before
each exhibition. Do not silently switch to a model with zero access or only 20 RPD.

Approximate successful primary calls per lead:

| Capture | Calls |
|---|---:|
| Card only, no usable note | 1 extraction |
| Card with handwritten/typed requirement | 1 extraction + 1 structuring |
| Card + voice | 1 extraction + 1 transcription + 1 structuring |

At 500 successful primary requests/day, theoretical maxima before retries/Ask/drafts
are roughly 500, 250, or 166 leads respectively. Real capacity is lower. Fallback
quota is resilience, not planned extra capacity.

## Stage A — card and full-photo extraction

Input: private KV bytes + allowlisted image MIME.

The model must inspect the entire image, not only the rectangle resembling a business
card. One photo may contain a card plus handwriting below/above/beside/on top.

Output contract: `CardExtraction` in `src/types/index.ts` and matching response schema
in `src/lib/ai/card-extraction.ts`.

Required behavior:

- Extract full name, title, company, all phones/emails, website, all distinct addresses,
  city/state/country, valid GSTIN, relevant printed facts, raw text, and confidence.
- Copy handwritten/manual sales text verbatim into `writtenNotes`.
- Put printed card text and legible handwriting into `rawText`.
- Do not put slogans into relevant details or written sales notes.
- Do not infer missing domain, email, location, industry, order, quantity, or spelling.
- Preserve multiple contacts/addresses. Primary denormalized values use first valid item.
- A successful unknown field is `null`/empty—not a guess.

Normalization occurs after schema validation: trim, de-duplicate, validate GSTIN,
normalize usable phones while raw text keeps source spelling.

## Stage B — voice transcription

Input: private KV audio bytes + allowlisted MIME.

Output:

- original-language transcript;
- detected language;
- English translation when needed.

Commercially important nouns, model numbers, dimensions, units, prices, brands,
quantities, dates, and commitments must remain exact where audible. An uncertain token
should remain visibly uncertain rather than “corrected” into a plausible product.

Browser speech recognition text is optional early feedback and collector evidence; it
does not replace stored audio/model transcription.

## Stage C — commercial structuring

Evidence is source-labelled:

```text
VOICE NOTE / COLLECTOR NOTE:
...

WRITTEN NOTE ON PHOTO:
...
```

Output contract: `ConversationInsight`.

### Intent taxonomy

| Value | Evidence threshold |
|---|---|
| `CONFIRMED_ORDER` | explicit placed/confirmed order, purchase order, or clear buy commitment |
| `SOFT_ORDER` | clear wish to purchase a specific product, often quantity/application/timeline, not confirmed |
| `HOT_ENQUIRY` | explicit quote, price, sample, demo, availability, or urgent follow-up request |
| `ENQUIRY` | specific product/spec/application/problem, no strong requested commercial action |
| `GENERAL_INTEREST` | broad interest, catalog collection, vague future possibility |
| `NO_CLEAR_INTENT` | no usable sales need |

Price request is not an order. Positive tone is not commitment. Job title is not buying
intent. `intentEvidence` must contain the shortest exact phrases proving classification.

Other output:

- interested product/service;
- requirements/specifications;
- quantities/pack sizes/dimensions;
- commercial signals;
- constraints/pain points/objections;
- commitments by either party;
- missing follow-up questions;
- budget/timeline/next action;
- HOT/WARM/COLD priority, score, score reason, tags, concise summary.

## Priority versus intent

`SalesIntent` describes commitment type. `Temperature`/score describes follow-up
priority. Keep separate: a time-sensitive quote can be HOT but not an order; a low-value
confirmed order remains confirmed even if operational priority differs.

## Failure and retry

- Extraction and transcription run concurrently and independently.
- Each task resolves to usable output or null; one failure must not discard the other.
- Written notes can trigger structuring without voice.
- Partial success is `DONE` plus review where needed.
- No usable extraction/insight is `FAILED` with manager-visible error.
- Failed processing is capped at three attempts unless policy changes.
- KV read uses bounded read-after-write retry because immediate visibility is not
  assumed.
- Model client classifies HTTP errors and controls retry/fallback; do not parse status
  from arbitrary message substrings.

## Review triggers

`needsReview` when:

- card extraction missing;
- any field confidence LOW;
- deterministic duplicate detected;
- future validator identifies a contradiction or impossible value.

Review must display original photo/audio/transcript beside editable extraction.

## Prompt and model change gate

Before changing prompt/schema/model:

1. Add redacted evaluation fixtures covering clean card, multiple addresses, difficult
   phone/email, handwriting below card, soft order vs quote, and absent values.
2. Record current outputs and expected invariants.
3. Change one dimension: prompt, schema, model, or normalization.
4. Measure extraction completeness, hallucination, intent confusion, latency, tokens,
   retries, and quota cost.
5. Run Worker build; browser/local Node success does not prove Worker compatibility.
6. Record model/prompt version with future stored analysis for audit/reprocessing.

## Future batch processing

Batch every 30 minutes can smooth RPD/RPM bursts and reduce immediate contention, but
it does not inherently improve extraction quality. For exhibitions, preserve immediate
best-effort processing plus durable queue/retry. Future deferred processing should use a
real Cloudflare Queue/Workflow or explicit D1 job table—not browser timers or a request
that must remain alive.

Batching requirements:

- capture persists immediately;
- visible `PENDING` status and manual retry;
- per-job idempotency and attempts;
- quota-aware concurrency;
- dead-letter/review path;
- no duplicate model charges for already-completed stages;
- operational metrics for age, success, failure, and quota response.
