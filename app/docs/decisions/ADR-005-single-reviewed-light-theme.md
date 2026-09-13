# ADR-005: One reviewed light theme; automatic dark mode removed

- Status: accepted
- Date: 2026-08-26
- Branch: `codex/desk-redesign-foundation`
- Supersedes: nothing. Revisited by any future ADR that ships a designed dark theme.

## Context

The design foundation inherited an automatic dark palette in `globals.css`, applied
through `@media (prefers-color-scheme: dark)` with `darkMode: 'media'` in Tailwind. It
redefined surfaces and ink but deliberately held the accent and the HOT/WARM/COLD
colours constant across both themes.

Nobody had ever looked at it. There is no dark-mode screenshot in the project history,
no contrast measurement against the dark surfaces, and no review of what the status
colours do on a near-black background — the same red that reads as urgent on white is
close to unreadable on `#0A0A0A` at 13px.

`SPEC_DESIGN.md` states the position directly: "Dark mode should be intentionally
designed or temporarily removed. An automatic dark palette that was not visually
reviewed is not a premium feature."

Two further facts decided it:

- The theme was reachable by accident. A manager whose laptop switches to dark at sunset
  would see a different product mid-exhibition, one no one had tested.
- Without `color-scheme`, the browser rendered native controls — the stage `<select>`,
  scrollbars, the file picker — using the OS preference regardless of our palette. That
  produced a half-dark UI on a light page, which is worse than either theme.

## Decision

Ship one light theme.

- Delete the `prefers-color-scheme: dark` token block from `globals.css`.
- Declare `color-scheme: light` on `:root` so native controls match the page.
- Set Tailwind `darkMode: 'class'`. With no `dark` class anywhere this disables the
  automatic theme, and — unlike deleting the setting — it does not silently re-enable
  a media-query theme the moment someone types a `dark:` utility.
- Collapse `viewport.themeColor` from a light/dark pair to the single canvas colour.

## Consequences

- The product looks the same on every machine, and every colour in it has been checked
  against one background.
- Users who prefer dark interfaces get a light CRM. This is a real cost, accepted
  because an unreviewed dark theme is a worse answer than a considered light one.
- A dark theme remains straightforward to add later: redefine the same tokens under
  `:root[data-theme="dark"]`, add a toggle, review both, then ship. The token layer was
  built so that is the only change needed.

## Reversal

Restore the `@media (prefers-color-scheme: dark)` block and set `darkMode: 'media'`.
Do not do this without dark-mode screenshots and contrast measurements for text,
status colours, and focus rings at 390, 768, and 1440 widths.

## Guard

`tests/desk-dashboard-views.test.ts` — "the product ships one reviewed light theme
rather than an automatic dark palette" fails if the media-query block, the `'media'`
setting, or the paired theme colour returns.
