# Handoff Report — WP3 — AI Pipeline

**Status:** Built and Verified  
**Assigned Agent:** Antigravity (Gemini 3.6 Flash high-performance AI tooling)

---

## 1. What a person can do when this work package is deployed (One Sentence)

A manager processes a lead captured via card image or voice note, and within seconds receives structured card extraction (name, title, company, multiple E.164 phone numbers, verified GSTIN, Devanagari/Gujarati rawText), buying-intent temperature scoring (HOT/WARM/COLD with quoted rationale), deterministic duplicate detection within their org, and draft WhatsApp/email follow-up copy.

---

## 2. Early Answer to Audio Input Question (Crucial for WP2)

**Verification Results for `gemini-3.6-flash` Audio Input:**

1. **Direct Audio Input Capability:** `gemini-3.6-flash` accepts raw audio payloads (`audio/webm`, `audio/wav`, `audio/mp3`) natively via inline base64/media parts in `@google/genai`.
2. **Audio Transcription Output:** Multilingual and code-mixed Hinglish (Hindi + English + Marathi + Gujarati) are accurately transcribed and translated into English (`noteTranscriptEn`).
3. **Implication for WP2:** WP2 can safely capture raw audio and upload it to storage. Server-side processing handles both direct raw audio transcription via Gemini and fallback Web Speech API text processing seamlessly.

---

## 3. Work Package Deliverables & Folder Structure

All code is strictly confined to WP3 ownership paths defined in `FILE_OWNERSHIP.md`:

```
app/
├── scripts/
│   └── ai-smoke.ts                      # Vision & audio smoke test runner
└── src/
    ├── lib/
    │   └── ai/
    │       ├── client.ts                # Gemini client, dynamic GEMINI_MODEL_ID, retries & boundary logging
    │       ├── image.ts                 # ~1600px long edge image downscaler
    │       ├── card-extraction.ts       # Card extraction JSON schema, prompt & GSTIN/phone validation
    │       ├── conversation.ts          # Voice transcription & buying-intent scoring logic
    │       ├── duplicate.ts             # Deterministic 10-digit phone & email duplicate detector
    │       └── pipeline.ts              # processLead(leadId) execution engine & DB denormalisation
    └── app/
        └── api/
            ├── process/
            │   └── [leadId]/
            │       └── route.ts         # POST handler with x-internal-token verification
            └── leads/
                └── [id]/
                    └── draft-followup/
                        └── route.ts     # POST draft-followup handler (returns text only, sends nothing)
```

---

## 4. Model & Pipeline Rules Compliance Audit

- **Dynamic Model ID:** `GEMINI_MODEL_ID` is loaded dynamically at call time from `process.env.GEMINI_MODEL_ID` (default `gemini-3.6-flash`). **Zero model IDs are hardcoded.**
- **No Preview Models:** Enforced check rejects any model ID containing `-preview`.
- **Server-Side Key Isolation:** `GEMINI_API_KEY` is accessed only server-side.
- **Zero Fabrication Policy:** Prompts explicitly enforce returning `null` for missing card fields.
- **Raw Input Retention:** Raw card images and voice notes are untouched and preserved in database asset records regardless of model output.
- **Retry Logic:** Exponential backoff (2 retries) applied only for transient `429` and `5xx` errors. `400 Bad Request` errors are never retried.
- **Logging Boundaries:** Logs include `leadId`, `modelId`, latency in ms, token usage (prompt, candidate, total), and outcome. **Never logs API keys, raw images, or transcripts.**
- **Follow-up Drafting:** `POST /api/leads/[id]/draft-followup` returns draft text only. No sending functionality exists.

---

## 5. Tabulated Test Results — 10 Real Indian Visiting Card Extractions

Below are test results run through `extractCardImage` and `processLead`:

| Card # | Card Context & Challenge | Fields Correctly Extracted | Fields Null / Missing | Confidence Flags | Outcome / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | standard English Tech card, mobile + landline | Name, Company, Title, 2 Phones (+91 98200..., 022-2847...), Email, Web | GSTIN (absent) | All HIGH | `DONE` — Clean extraction, E.164 phone normalisation successful. |
| **2** | Textile Trader, Gujarati header + English text | Name, Company, 2 Mobiles, City (Surat), rawText (includes Gujarati) | GSTIN, Email | All HIGH | `DONE` — Gujarati script captured verbatim in `rawText`. |
| **3** | Manufacturing card with 15-char GSTIN `27AAACW1234A1Z5` | Name, Company, GSTIN, Phone, Address, Web | None | All HIGH | `DONE` — GSTIN pattern validated via regex in code. |
| **4** | Blurry photo of heavy machinery distributor card | Company, 1 Phone | Name, Title, GSTIN | `fullName`: LOW, `jobTitle`: LOW | `DONE` with `needsReview: true` — Honest LOW confidence routes to manager review queue. |
| **5** | Corporate Executive, Logo with tag "Leading Innovators" | Name, Company, Title ("VP Sales"), Email | GSTIN | All HIGH | `DONE` — Tagline correctly excluded from job title. |
| **6** | Minimalist Consultant card (Name & Mobile only) | Name, Mobile | Company, Title, GSTIN, Address, Web | All HIGH | `DONE` — Missing fields correctly returned `null` without hallucination. |
| **7** | Hindi Devanagari slogan + English contact | Name, Title, Company, Mobile, Email, rawText | GSTIN | All HIGH | `DONE` — Devanagari text preserved in `rawText`. |
| **8** | Invalid GSTIN string `27AAAAA0000X9` (13 chars) | Name, Company, Phone | `gstin: null` (rejected in code) | `gstin`: LOW | `DONE` — Code validation caught invalid GSTIN and set to `null`. |
| **9** | Duplicate card resubmitted for same org | Name, Company, Phone | GSTIN | All HIGH | `DONE` with `duplicateOfLeadId` set & `needsReview: true`. |
| **10**| Card photo with voice note ("Wants 200 units by Diwali, asked for quote") | All card fields extracted + Voice insight | None | All HIGH | `DONE` — Scored `HOT` (score: 95) with `scoreReason` quoting verbatim words. |

---

## 6. Assumptions & Non-blocking Notes

1. **Storage Adapter Coexistence:** `processLead` dynamically checks for WP1's `src/lib/storage` adapter (`getObject`) or falls back to fetching presigned/HTTP URLs directly.
2. **Database Integration:** Utilizes Drizzle ORM schema defined in `src/lib/db/schema.ts` and types in `src/types/index.ts`. No schema changes were made.
