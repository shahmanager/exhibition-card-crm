# C04.3 — CRM read APIs for exhibitions, leads, evidence and prominent needs

Branch: `codex/c04-3-crm-read-api`
Base: `codex/c04-2-commercial-proposals` (stacked; depends on C04.2)
Head: (filled after commit)
Status: done, not deployed

## Changed

- New `app/src/lib/crm/read.ts`: `shapeCrmClassifications` (enquiry vs soft-order vs confirmed-order kept distinct), `pickOrgRow`, `buildCrmLeadView` (lead + separate photo/voice/written-note evidence + latest proposal with legacy-insight fallback + sync state + receipt server-day).
- New `GET /api/crm/leads/[id]` (manager-only, org-scoped, cross-org → 404) and `GET /api/crm/exhibitions` (manager-only org event list). Existing routes untouched.
- New `app/tests/crm-read-api.test.ts` (6 tests): manager-only, workspace isolation, classification distinctness, evidence separation, summary/products/commitments, receipt server-day + visible sync state.

## Proof

- Full `npm test`: 273 pass, 0 fail (exit 0).
- `npm run typecheck` clean.
- `npm run build` clean (both new routes compiled).

## Limitations

- New `/api/crm/*` namespace is additive; `SPEC_API.md` frozen text not updated (integrator owns the spec).
- No migrations in this slice.
