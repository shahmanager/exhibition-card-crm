# CardDesk documentation index

Use this page as the navigation layer. Load only the document relevant to the active
task.

## First read

- `../AGENTS.md` — mandatory agent rules and definition of done
- `PROJECT_STATUS.md` — live/release state and Goals 1–6
- `OPUS5_HANDOFF.md` — detailed continuation brief and task sequence

## Platform scope (2026-08-27)

- `PRODUCT_SCOPE.md` — what CardDesk is and is not, personas, module map, goals, feature catalogue
- `PLATFORM_ARCHITECTURE.md` — layering, entity model, migration path, connector contracts

These two supersede the narrower framing in `PROJECT_BRIEF.md`. `SPEC_DESIGN_PLATFORM.md`
and `PLATFORM_ROADMAP.md` are commissioned and not yet landed.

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
