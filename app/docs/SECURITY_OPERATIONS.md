# Security and operations

## Security posture

CardDesk is a client-used internal beta containing business contact information,
photos, voice, transcripts, and sales notes. Treat all records as sensitive business
data. Current hardening is suitable for controlled exhibition use, not a claim of
enterprise certification.

## Trust boundaries

Untrusted:

- browser bodies/headers/files;
- card, handwriting, transcript, CRM notes;
- Gemini output;
- future webhook/provider payloads;
- external research pages and attachments.

Trusted only after verification:

- authenticated server session;
- server-derived organization id;
- Cloudflare bindings/secrets;
- HMAC-verified signed media token;
- future connector configuration mapped to one organization;
- validated model/provider schemas.

## Controls present

- HTTP-only SameSite session cookie; Secure in production.
- Opaque session token, hashed at rest in D1.
- role guards plus server-side tenant filters.
- auth/capture/media edge rate limiting with exhibition-safe fallback.
- upload allowlist, size bounds, deterministic org-owned keys, signed PUT/GET.
- no arbitrary external URL fetch in AI pipeline.
- content security policy, frame denial, MIME sniff denial, same-origin referrer,
  camera/microphone permission boundary, HSTS.
- D1 parameterized Drizzle queries and request allowlists.
- deletion path removes structured record and attempts media cleanup.
- production dependency audit currently clean as of project-status verification.

## Intentional trade-offs and remaining work

- Rate limiter helper fails open when Cloudflare binding is unavailable so exhibition
  capture is not taken down; auth retains in-process fallback. Monitor warnings.
- Existing collector PIN/legacy sign-in paths need a future security review and stronger
  administration without breaking active client workflows.
- CSP permits inline scripts/styles required by current Next/OpenNext behavior. Tighten
  with nonces only after browser/runtime proof.
- KV is not a full archival/document-management system. Define retention, backup/export,
  restore, and legal deletion before long-term scale.
- D1/KV disaster-recovery procedure needs an exercised export/restore runbook.
- No SSO/MFA, formal audit-log immutability, SIEM, DLP, or compliance attestation.
- Model prompts receive card/transcript business data. Confirm client/provider data
  processing terms before broader use.

## Data retention

Current implemented behavior:

- D1 lead/activity rows persist until deletion.
- KV media persists with no automatic TTL.
- Signed access/upload tokens expire after a short window.
- Deleting a lead deletes its structured history and attempts media deletion.
- Cloudflare logs may contain technical identifiers/errors; never add raw secrets or
  unnecessary CRM content to logs.

Before changing retention, create an ADR covering purpose, duration, client policy,
backup, deletion, failed cleanup, and existing-object migration.

## Secrets

Expected secrets/non-public configuration include:

- `GEMINI_API_KEY`
- `SESSION_SECRET` (minimum 32 characters)
- `INTERNAL_TOKEN`
- manager/booth passwords where current bootstrap flow uses them
- future email/call/WhatsApp/research connector credentials

Set through Cloudflare secret management. Never paste values into Git, docs, test output,
shell history shared with others, or screenshots.

Non-secret runtime configuration includes model ids, demo/client labels, feature flags,
and binding identifiers. Review whether a value is truly non-secret before placing it in
`wrangler.jsonc`.

## Operational signals

Watch:

- Worker invocation errors and latency;
- login failures/rate-limit warnings;
- capture upload/sign/lead POST failures;
- IndexedDB queued count and stale collectors;
- processing PENDING age, FAILED rate, attempts, model 429/5xx;
- KV read-after-write misses and cleanup failures;
- D1 errors and query latency;
- Gemini RPM/RPD/token usage;
- future outbox delivery, webhook rejects, retries, dead letters.

Never use logs alone to claim data persisted. Confirm D1 lead/assets and, when needed,
authorized KV object retrieval.

## Release preflight

1. Confirm client traffic window and explicit deployment approval.
2. `git status` clean; identify branch and exact commits.
3. Review diff against deployed baseline, especially auth/schema/storage/config.
4. Confirm no migration or list exact migration/backup/rollback.
5. Run tests, typecheck, Next build, Cloudflare build, production audit.
6. Confirm required Cloudflare bindings and secrets exist without printing values.
7. Record current Worker version for rollback.
8. Merge/push only intended branch using normal Git.
9. Deploy once; avoid repeated quota-consuming experiments.

## Post-deploy smoke

Use a test account/lead and avoid modifying real client records:

1. Login and role redirect.
2. Manager dashboard and one existing lead detail.
3. Collector capture with small test card; confirm D1 record, KV image access, processing.
4. If safe/authorized, voice capture and commercial summary.
5. Dashboard product/intent/next action visibility.
6. Logout and protected-route denial.
7. Worker console/errors and quota response.
8. Delete test lead and confirm expected cleanup response.

User owns manual acceptance unless explicitly delegated. Automated/browser smoke can
supplement, not silently replace client acceptance.

## Rollback

- Keep prior Worker version id and Git commit before deploy.
- For code/config-only failure, restore/deploy known-good prior Worker/version.
- For migration failure, follow migration-specific rollback; Worker rollback cannot undo
  changed D1 data.
- Never “rollback” by deleting the database or KV namespace.
- Record incident and learning before next attempt.

## Provider integration security gate

Before call/WhatsApp/email/research connector rollout:

- client authorization and least privilege;
- webhook signature and replay protection;
- idempotency and reconciliation;
- credential rotation/revocation;
- org mapping from trusted connector config;
- payload/media limits and malware/content strategy where relevant;
- retention/deletion/export;
- audit timeline and operator identity;
- provider outage behavior and dead-letter recovery;
- test tenant and redacted fixtures.
