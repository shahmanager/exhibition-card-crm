# WP1 Report — Auth, data layer, admin API

## What a person can now do

Managers can authenticate with email/password, manage collectors and events, while authenticated collectors can use a long-lived PIN session to create idempotent, attributed leads and managers can read/update the organisation's leads through guarded APIs.

## Browser flows run

None. The app was not run in a browser because no configured `DATABASE_URL`, R2 credentials, or running database environment was available in this workspace.

Status: built, never run.

## Implemented

- Scrypt password and PIN hashing with random salts.
- Hashed random session tokens in `sessions`; secure httpOnly SameSite=Lax cookies.
- 90-day collector sessions and 7-day manager sessions.
- PIN and manager login, logout, current-user endpoint, and process-local org+IP failed-login limiting.
- Exact wrong PIN message: `Incorrect PIN`.
- Authenticated upload signing with the required MIME and 12 MB limits and namespaced R2 keys.
- Collector-only lead creation with active-event and session attribution, asset persistence, `lastSyncAt`, idempotent `clientLeadId` retries, and fire-and-forget processing trigger.
- Manager-only lead list/detail/edit, retry, merge, activity, today stats, team, collector, and event APIs.
- Org-scoped queries and server-side role guards.
- Role-aware dashboard/capture middleware redirects.
- Branded single-page login with default PIN keypad and manager mode.

## Stubbed, faked, or unimplemented

- R2 operations require deployment environment variables and were not exercised.
- Rate limiting is process-local because the frozen schema has no shared rate-limit table/cache; multiple server instances will not share counters.
- WP3 processing and model behavior belong to WP3; lead creation only triggers that endpoint without awaiting it and ignores a missing WP3 route as required.
- Browser end-to-end verification was not performed.
- Existing WP3 TypeScript errors remain in `src/lib/ai/pipeline.ts` and `src/app/api/leads/[id]/draft-followup/route.ts`.

## Assumptions

- Since the frozen `orgs` table has no slug column, `orgs.name` is the PIN-login `orgSlug`.
- The login contract supplies only email/password for managers, so manager email lookup is global; deployments should keep manager emails unique across organisations.
- Event date fields remain the schema's text values.
- Merge uses `LOST` plus `duplicateOfLeadId` as the schema has no soft-delete column.
- Upload signing accepts either `leadId` or `clientLeadId` as the namespace identifier.
- The login page asks for the organisation name/slug because the frozen PIN-login contract requires `orgSlug` even though workers authenticate with a PIN rather than a password.

## Cross-package needs

None added. Frozen WP0 contracts were not modified.
