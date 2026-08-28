# Vantage documentation index

Use this page as the navigation layer. Load only the document relevant to the active
task.

## First read

- `../AGENTS.md` — mandatory agent rules and definition of done
- `decisions/ADR-006-vantage-platform-and-twenty-spike.md` — current platform mission
  and foundation decision; supersedes single-client product framing
- `PROJECT_STATUS.md` — live/release state and Goals 1–6
- `OPUS5_HANDOFF.md` — detailed continuation brief and task sequence

## BOP module/platform research (2026-08-27) — UNRECONCILED

- `CLIENT_ANSWERS.md` — **what the client has actually confirmed.** Where this and a
  platform document disagree, this wins
- `CALL_INGESTION_DRIVE.md` — phone → Google Drive call capture; supersedes the
  cloud-telephony connector, which the client has ruled out
- `PLATFORM_REVIEW.md` — **read first.** Adversarial review of the four below: their
  contradictions, the constraints they violate, and the live defects they surfaced
- `PRODUCT_SCOPE.md` — BOP-specific personas, invariants, module research and goals; its
  single-client mission is superseded by ADR-006
- `PLATFORM_ARCHITECTURE.md` — layering, entity model, migration path, connector contracts
- `SPEC_DESIGN_PLATFORM.md` — design and interaction contract (§2 and Appendix A are stale)
- `PLATFORM_ROADMAP.md` — phases, prerequisites, and the questions to ask the client

These supersede the narrower implementation detail in `PROJECT_BRIEF.md`, but they do not
supersede the Vantage mission or foundation policy in `AGENTS.md` and ADR-006. They were
drafted in parallel and disagree with each other on Week 1 decisions. Treat them as
research until reconciled; do not infer global platform boundaries from BOP's needs.

## Product and engineering

- `ARCHITECTURE.md` — runtime topology, data flows, storage, auth, failure behavior
- `CODEBASE_MAP.md` — directories, routes, core files, ownership, debug entry points
- `SPEC_API.md` — API surface, authorization, persistence effects, error contract
- `SPEC_AI_PIPELINE.md` — extraction, transcription, classification, retries, models
- `SPEC_DESIGN.md` — premium CRM design direction and Collect Mode constraints
- `SECURITY_OPERATIONS.md` — threat boundaries, data retention, monitoring, rollback

## History and decisions

- `PROJECT_LOG.md` — chronological implementation and handoff ledger
- `LEARNING_LOG.md` — mistakes, escaped defects, root causes, prevention
- `DECISIONS.md` — ADR index and compact decision register
- `decisions/` — immutable architecture decision records

## Deployment

- `../DEPLOYMENT.md` — human deployment runbook
- `../wrangler.jsonc` — Cloudflare bindings and non-secret runtime variables
- `../migrations/` — ordered D1 migrations

## Update routing

| Change | Documentation to update |
|---|---|
| Any code/config fix | `PROJECT_LOG.md` |
| Goal or release state | `PROJECT_STATUS.md` |
| Route/request/response | `SPEC_API.md`, `CODEBASE_MAP.md` |
| AI schema/prompt/model | `SPEC_AI_PIPELINE.md` |
| UI system/workflow | `SPEC_DESIGN.md` |
| Schema/platform/security/retention | ADR + `ARCHITECTURE.md`/`SECURITY_OPERATIONS.md` |
| Wrong assumption or escaped bug | `LEARNING_LOG.md` |

Documentation describes evidence, not aspiration. Mark planned work as planned; never
write it as implemented.
