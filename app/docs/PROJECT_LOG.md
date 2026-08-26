# Project log

Append newest entries first. Each code/config change records reason, proof, deployment
state, and continuation context. Commit ids may be filled after commit when necessary.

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
