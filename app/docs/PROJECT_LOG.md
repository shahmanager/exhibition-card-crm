# Project log

Append newest entries first. Each code/config change records reason, proof, deployment
state, and continuation context. Commit ids may be filled after commit when necessary.

## 2026-09-12 — BOP360 bridge adapter (not deployed)

- Branch: `codex/bop360-bridge` from `f3c1f27`; BOP360 counterpart
  `codex/p1-carddesk-live-bridge` from `a1fc34b5` (merge BOP360 first).
- Change: thin server-side forward of DONE leads to BOP360
  `POST /vantage/v1/captures` with `clientLeadId` as `captureUuid`; sync
  state in new `bop360_sync` table (migration 0002, additive); manager-only
  `POST /api/leads/[id]/bop360-retry`; lead-detail sync badge with retry.
  Reuses pipeline, queue, retry, and D1/KV persistence; no second
  extraction, no Twenty calls from CardDesk.
- Reason: BOP360 accepts collector sessions on ingest; CRM linking stays
  server-side exactly once. See `docs/BOP360_BRIDGE.md`, `SPEC_API.md`, ADR-005.
- Verification: 17 focused + 61 full tests pass; `tsc --noEmit` passes;
  `next build` passes with `/api/leads/[id]/bop360-retry` in the route table.
- Deployment: not deployed. No remote migration applied; no secrets rotated.
  Remote D1 0002 + `BOP360_*` secrets need explicit approval at deploy time.

```text
STATE: implemented, not deployed
CHANGED: bop360 forward/mapping/sync/retry/UI + docs + additive migration
PROOF: 61 tests + typecheck + Next build, all passing in this worktree
NEXT: review draft PR https://github.com/shahmanager/exhibition-card-crm/pull/10 after BOP360 PR https://github.com/shahmanager/360BOP/pull/28 merges
RISKS: live proof needs staging; session issuance/rotation is a manager operation
```

## 2026-08-26 — Night release deployed

- Runtime source commit: `760e41c`
- Git: fast-forwarded and pushed `main` from `6ab8b72` to `760e41c` using normal Git.
- Active Worker: `d0088404-f0e2-47c5-8454-df8212cb40f0` at 100% traffic.
- Rollback Worker: `d55f8217-ec87-4477-aaa6-d4d7bed3f5f8`.
- Data: no D1 migration; remote migration check reported none pending; no secrets rotated;
  no production records mutated during deployment/smoke.
- Preflight: required Cloudflare secret names present; full tests/typecheck passed;
  production dependency audit zero vulnerabilities; OpenNext/Wrangler dry-run passed with
  D1, KV, assets, three rate limiters, and both Gemini model variables.
- Deploy: first build attempt stopped before upload when another task switched the shared
  checkout and removed build artifacts. Deployment reran from a dedicated worktree pinned
  to `760e41c` and succeeded.
- Live smoke: `/login` 200 with CSP/HSTS/frame denial; `/dashboard` and `/capture` 307 to
  login while anonymous; `/api/auth/me` 401 with security headers; active deployment
  confirmed through Wrangler.
- Manual authenticated capture/extraction acceptance remains with the user.

```text
STATE: deployed and anonymously smoke-verified
CHANGED: written-photo/voice sales intent, prominent CRM needs, soft security hardening
PROOF: release gates + Cloudflare version at 100% + live HTTP/auth-boundary smoke
NEXT: user tests authenticated card+handwriting+voice flow; monitor Worker/model errors
RISKS: OCR is probabilistic; existing leads need explicit reprocessing; rollback is code-only
```

## 2026-08-26 — Agent context and Opus 5 handoff

- Branch: `codex/project-docs-handoff`
- Implementation commit: `26e42b2`
- Change: added root agent/Claude rules, human README, indexed architecture/API/AI/design/security docs, Goals 1–6 status, Opus work packages, decision records, and learning loop.
- Reason: long conversation and missing/stale internal specs made new agents repeat
  mistakes, misstate deployment status, and lack a clear plan for Goals 2–5/design.
- Files: `AGENTS.md`, `CLAUDE.md`, `README.md`, `DEPLOYMENT.md`, `docs/**`, package metadata comment.
- Verification: all relative links resolved across 21 Markdown files; stale
  retention/work-package reference scan clean; `npm test` passed; TypeScript passed;
  Next production build (including lint/type validation) passed; Git diff check passed.
- Deployment: not deployed; documentation branch only.

```text
STATE: complete documentation candidate; production untouched
CHANGED: durable context system and Opus 5 execution plan
PROOF: 21-file link scan + full tests + typecheck + Next production build
NEXT: commit documentation branch; merge only after the frozen night release lands
RISKS: dated production ids/quotas must be rechecked before deployment
```

## 2026-08-26 — Night security + written-sales-intent release candidate

- Branch: `codex/night-security-sales-intent`
- Commits: `89b4454`, `bbd520c`, `4f6dcf5`, `4a40b0c`, `2e1b872`
- Change: extract handwritten notes from whole photo, combine with voice, classify order/enquiry type, show prominent needs/next action/evidence, add dashboard fallback and soft security hardening.
- Reason: real client writes orders/interests below visiting cards; previous model/UI could
  miss commercially critical information. Live app required compatible security fixes.
- Verification: targeted and full tests passed; TypeScript passed; Next production build
  passed; OpenNext Cloudflare bundle passed; automated Edge flow passed; production
  dependency audit reported zero vulnerabilities.
- Deployment: not deployed when recorded. Frozen release branch retained for night rollout.
- Data: no D1 migration. New captures after deploy receive new fields; existing leads need
  explicit reprocessing. KV media remains without automatic TTL.

```text
STATE: complete release candidate, not deployed
CHANGED: full-photo notes, sales intent, CRM prominence, tenant/media/security boundaries
PROOF: tests + typecheck + Next/OpenNext builds + Edge flow + audit
NEXT: low-traffic approved merge/deploy and post-deploy smoke
RISKS: OCR remains probabilistic; existing leads do not backfill automatically
```

## Earlier reliability recovery — summarized

- Repaired Worker-incompatible CommonJS `require()` paths in AI/auth processing.
- Added bounded KV read-after-write behavior and permanent media retention.
- Added queue drain mutex and bounded network waits.
- Prevented one batch voice note from being copied to every lead.
- Restored manager deletion, lead detail navigation, transcript/insight visibility,
  broader card fields, and browser login/navigation behavior.
- Added regression tests around Worker, browser, storage, login, capture, CRM, and model
  configuration boundaries.

This summary is historical context; inspect Git commits/tests for exact implementation.
## 2026-09-13 — CardDesk bridge retry hardening

- Branch: `codex/bop360-bridge`
- Change: `recordSyncToDb` now writes `bop360_sync` with one SQLite/D1 `onConflictDoUpdate`; concurrent pipeline/manual retries cannot collide on lead primary key, attempts increment atomically, and known capture/error values are retained when omitted by replay.
- Reason: integrator review found read-then-insert race.
- Files: `src/lib/bop360/forward.ts`, `tests/bop360-wiring.test.ts`.
- Verification: `npm test -- --test-name-pattern='bridge|sync'` exit 0 (62/62); `npm run typecheck` exit 0; `npm run build` exit 0; `npm run cf:build` exit 1 on Windows OpenNext symlink/BUILD_ID tooling failure (`EPERM` then `ENOENT`), before deploy.
- Deployment: not deployed; no remote DB changed.
- Follow-up: configure server-only `BOP360_API_BASE_URL`, `BOP360_EXHIBITION_ID`, `BOP360_COLLECTOR_SESSION_ID` in deployment environment.

STATE: done | partial | blocked | not deployed
CHANGED: Atomic bop360_sync upsert + regression guard.
PROOF: focused tests/typecheck/Next build pass; Cloudflare build Windows tooling failure documented above.
NEXT: Merge PR #10 after CI green; run one redacted capture/replay in staging.
RISKS: Runtime BOP360/Twenty config and remote staging behavior remain unverified locally.

2026-09-13 correction: successful bridge retry now clears stale `last_error` while
preserving capture ID and atomically incrementing attempts. Cloudflare check failures
are repository-wide (PRs #1–#10 fail immediately); local Next build passes, while
OpenNext Windows failure is reused `node_modules`/symlink plus win32 sharp tooling.

## 2026-12-23 - ERPNext approved leads

On `codex/erpnext-lead-handoff`, managers approve the displayed lead revision on the detail screen. The new API routes and D1 migration 0003 queue compact snapshots for a private ERPNext worker. Identity and contact details come from the stored revision. No backfill runs. Existing BOP360 flows are unchanged.

The first replay test returned HTTP 500 because the ORM wrapped a unique constraint failure. The insert now handles that conflict atomically. Deleting the original once erased pending approvals through a foreign key. The integration test reproduced the loss, and now verifies the approved copy survives. PATCH replies refresh the displayed revision.

The Next.js production build, typecheck and all 63 tests passed, including Node 24 integration tests with the real route handlers and in-memory SQLite. A disposable ERPNext site consumed the synthetic response. No remote D1 migration or Worker deployment was performed. See SPEC_API.md for activation and rollback.

## 2026-12-24 - Worker packaging compatibility

Branch `codex/carddesk-worker-compat` isolates the Next.js and ESLint configuration upgrade from the CRM connector. OpenNext rejected the old Next.js version locally. Matching Next.js and eslint-config-next 16.5.3 compiled the app and generated the Worker without bypass flags. This uses the webpack builder, Next's generated TypeScript settings and ESLint's standalone configuration. No changes to Worker bindings, secrets or remote D1.

All 63 tests and typecheck passed. Focused lint passed on the connector files after removing duplicate state resets from the keyed approval panel. The full lint command flags existing React patterns in other components. Recheck those separately and use a staged browser rehearsal before any production switch. Hosted build logs for the previous failure were inaccessible, so its cause remains unconfirmed.
