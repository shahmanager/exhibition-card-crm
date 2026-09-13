# Decision register

This compact register preserves identifiers referenced in source comments. Detailed,
expensive-to-reverse decisions use immutable ADRs in `docs/decisions/`.

| ID | Decision | Reason |
|---|---|---|
| D1 | Separate Collect Mode and Desk Mode | hall capture and manager CRM have incompatible density/interaction needs |
| D2 | Deploy current product on Cloudflare Worker | low operations burden, global HTTPS, free-tier fit for exhibition bursts |
| D3 | D1 stores structured CRM; KV stores private media | avoids binary rows while keeping server-owned media access |
| D4 | Outbound is approval-first | prevent hallucinated/incorrect client communication and duplicate sends |
| D5 | Persist lead before AI; render null/partial states | capture must survive model failure and model latency |
| D6 | Device UUIDv4 is capture idempotency key | offline retries must not duplicate CRM records |
| D7 | Stable model ids come from environment with validated fallback | quota/model changes should not require code edits or silently use unknown models |
| D8 | Server session owns org/role; active event selected server-side | prevent tenant/event spoofing and keep collectors fast |
| D9 | Raw photo/audio/verbatim notes are immutable evidence | derived AI output must remain auditable and reprocessable |
| D10 | Commercial intent class is separate from HOT/WARM/COLD priority | commitment and urgency answer different sales questions |
| D11 | Media has no automatic TTL at present | client needs original evidence; deletion is explicit until retention policy is agreed |
| D12 | Provider integrations use vendor-neutral core + adapters | ship only relevant Vantage modules without coupling CRM to one vendor |
| D13 | One reviewed light theme; automatic dark mode removed | an unreviewed `prefers-color-scheme` palette is a second untested product, and leaked half-dark native controls |
| D14 | Dashboard saved views are computed in the browser over the loaded page | `intentType` lives in unindexed JSON; view switching must not cost a D1 query, and the 200-lead page equals the org at exhibition scale |
| D15 | Desk Mode's visual direction is "Ledger": warm paper, ink-blue accent, Newsreader figures | chosen by the client from three presented directions; numerals are the product's job, so they get the display face |
| D16 | Today is the landing screen; the table moved to /leads | nobody opens a CRM wanting all 200 rows — they want what happened and what is slipping |
| D17 | The day brief is templated arithmetic, never a model call | a single wrong sentence at the top of the first screen costs more trust than a hundred right ones earn, and the failure would be invisible |
| D18 | "Today" is an IST calendar day, computed by lib/time/india-day | the Worker's clock is UTC; UTC midnight is 05:30 IST, which silently mis-dated the client's printed report (L-013) |
| D19 | Exactly one element per screen carries hero weight | taste is a controlled ~5:1 ratio held ruthlessly, not the absence of loudness; six equal numerals average to no hierarchy (L-014) |
| D20 | Instrument Sans is the UI face; Newsreader carries every figure | Plex is a documentation face that reads as a manual at table sizes; Inter needs heavy tuning to arrive where a characterful face starts |
| D21 | Numbers use Indian grouping with lakh/crore units | `Rs 1,245,678.00` is the foreign-software tell; the owner thinks and speaks in lakhs |
| D22 | Table rows are a fixed 40px, one line per cell | uniform row height is the metronomic rhythm that reads as engineering; secondary values move to the lead workspace |
| D23 | Call audio is captured from OEM phone recorders synced to Google Drive, not cloud telephony | client ruled out moving customers to a new number; cost is coverage — no missed calls, no iPhones, no delivery guarantee (`CALL_INGESTION_DRIVE.md`) |
| D24 | No commission, incentive or rep-ranking features | sales is one of four user groups; the product is an operations tool, not a sales performance system |
| D25 | Call recordings are burden-of-proof evidence | the proposed 90-day audio retention is void; retention must be re-proposed against dispute timelines and signed off before anything auto-deletes |
| D26 | The client is a TIJ batch-coding consumables business (Bright Office Products) | printers are an annuity on cartridges; installed base and reorder interval are the commercial core, not late-phase analytics |
| D27 | An installed-base (`machines`) table is mandatory, not optional | a printer model determines which cartridges a customer can reorder; without it, reorder prediction and cross-sell have no basis |
| D28 | Every demand metric is reported per channel, never pooled | dealer volume measures the dealer's stocking policy, not end demand; pooling makes the curve wrong in both directions |
| D29 | The Tally relay treats its PC as an intermittent peer | it runs office hours only, so syncs are resumable and idempotent and a missed window is normal, not an incident |
| D30 | Vantage is a modular business platform; CardDesk and BOP are modules, not its boundary | shared infrastructure must support many client configurations while client-specific depth stays isolated in installable packs |
| D31 | Twenty is the preferred foundation candidate pending a compatibility spike | extending an unmodified maintained core may avoid rebuilding CRM plumbing; adoption, a fork, or a custom kernel must follow measured gates in ADR-006 |

## ADR index

- [ADR-001: Cloudflare Worker, D1, and private KV media](decisions/ADR-001-cloudflare-runtime.md)
- [ADR-002: Offline-first idempotent capture](decisions/ADR-002-offline-capture.md)
- [ADR-003: Evidence-first AI and sales-intent taxonomy](decisions/ADR-003-evidence-first-ai.md)
- [ADR-004: Approval-gated outbound and connector boundary](decisions/ADR-004-approval-gated-outbound.md)
- [ADR-005: One reviewed light theme; automatic dark mode removed](decisions/ADR-005-single-reviewed-light-theme.md)
- [ADR-006: Vantage modular platform and Twenty compatibility spike](decisions/ADR-006-vantage-platform-and-twenty-spike.md)

When a decision changes, add a new ADR that supersedes the old one. Do not delete old
reasoning.
