# Goal 6 — Desk design end-to-end (A3 + six screens)

Branch: `codex/goal6-finish-design`
Base: `codex/c04-3-crm-read-api` (stacked)
Head: `dff829024265f7d31a01bf0933293be441b2dca3`
PR: https://github.com/shahmanager/exhibition-card-crm/pull/8 (draft, base codex/c04-3-crm-read-api)
Status: done, not deployed

## Scope finding

The six screens PROJECT_STATUS called "old treatment" were already on Ledger tokens
with sentence-case metadata — verified by extending the guard, not by assuming.
A3 (LeadDetail) already follows the SPEC information architecture
(identity → commercial brief → stage → details → intelligence → actions → timeline →
rail → delete) with the lead score as its hero. No restructure needed anywhere.

## Changed

- `tests/desk-dashboard-views.test.ts`: no-caps guard covers 13 surfaces (was 6).
- `report/day/page.tsx`: Total leads promoted to hero; sibling metrics quieted to
  `md`; ledger grid-break rule after the header; added to the `text-figure-*` guard.
- `review/components/ReviewClient.tsx`: remaining queue count promoted to hero.
- `team/TeamPageClient.tsx`: team-today total promoted to hero.
- `docs/SPEC_DESIGN.md` + `docs/PROJECT_STATUS.md`: six screens marked migrated.

## Proof

- Full `npm test`: 273 pass, 0 fail (exit 0).
- `npm run typecheck` clean; `npm run build` clean.

## Deliberately not done

- Browser/visual review + 390/768/1024/1440 screenshots (needs eyes; user-owned).
- `title`/`label` tokens still carry Collect Mode + sign-in (SPEC item).
- Console keyboard layer (recommended, additive, unbuilt).
- "Not built, recommended" research list (sticky pill, status ledger, provenance edge,
  hatch, checklist, corrections table, density toggle) — scope discipline.
- Collect Mode untouched by design.
