# SPEC_DESIGN — the visual contract

Four agents are building screens independently. This file is why the result will look
like one product. Use these tokens. Do not invent values, do not add a second accent
colour, do not introduce a fifth font size.

Reference feel: Linear, Raycast, Stripe Dashboard. Calm, confident, generous
whitespace, almost no borders, nothing decorative.

## Tokens

Defined once in `src/app/globals.css` as CSS variables and mapped in
`tailwind.config.ts`. Owned by WP0. Consume them; never hardcode a hex.

```
--bg          #FAFAFA   (dark: #0A0A0A)   page background
--surface     #FFFFFF   (dark: #141414)   cards, sheets, inputs
--surface-2   #F4F4F5   (dark: #1C1C1F)   hover, subtle fills
--border      #E4E4E7   (dark: #262629)   used sparingly — prefer shadow
--text        #18181B   (dark: #FAFAFA)
--text-muted  #71717A   (dark: #A1A1AA)
--accent      #4F46E5                     the ONE accent
--accent-fg   #FFFFFF
--hot         #DC2626
--warm        #D97706
--cold        #64748B
--success     #16A34A
--danger      #DC2626
```

Full dark mode via `prefers-color-scheme`, no toggle in v1.

## Type

Inter, or system sans fallback. **Exactly four sizes. Two weights per screen, maximum.**

| Role | Size / weight | Use |
|---|---|---|
| Title | 28px / 600 / -0.02em | Page headings, the big stat numbers |
| Card title | 17px / 600 | Lead name, section headings |
| Body | 15px / 400 / 1.5 | Everything else |
| Label | 13px / 500 / 0.04em / uppercase | Field labels, chips, table headers |

Numbers that update live (counters, stats) use `font-variant-numeric: tabular-nums`
so they do not jitter.

## Space, shape, shadow

- Everything on an 8px grid. Screen padding 20px. 12px between list items.
- Cards: 16px radius, **no border**, `0 1px 3px rgba(0,0,0,0.06)`.
- Buttons and inputs: 12px radius. Inputs 48px tall; collect-mode targets ≥64px.
- One elevation level only. Nothing floats above anything else except sheets and toasts.
- When in doubt, add space rather than content.

## Motion

| What | Timing |
|---|---|
| Tap / hover | 150ms ease-out |
| Screen transition | 250ms ease-out |
| Button press | scale 0.97 |
| List first paint | stagger 30ms per item, max 10 items |
| Save confirmation | spring, the only spring in the app |

Nothing bounces. Nothing spins for longer than it must. **Skeleton loaders, never
spinners, never a blank screen.** Respect `prefers-reduced-motion`: drop to opacity
fades.

## Temperature — the only other colour in the app

A pill: background at 12% opacity of the colour, text at full opacity, 13px label
style, 8px radius. Never a solid saturated block — it shouts and cheapens the page.
HOT `--hot` · WARM `--warm` · COLD `--cold`. Same treatment everywhere, no exceptions.

## Components

shadcn/ui, unstyled beyond these tokens. Icons: Lucide, 20px, 1.5 stroke, consistent
everywhere. **No emoji as interface icons.**

## Empty states

Every one is designed: a muted 40px line icon, one sentence in body text, and the
primary action button. The zero-lead dashboard must look intentional and inviting —
it is the first thing the client sees.

Write real sentences: "No leads yet. Hand a phone to your team and start capturing."
Not "No data".

## Collect Mode overrides

Collect Mode breaks the density rules on purpose — it is used standing, one-handed,
in glare, by someone with 60 seconds of training.

- Tap targets ≥64px; the camera button is ~40% of viewport height.
- Every control carries a text label under its icon. **Never icon-only.**
- Labels in English, with a smaller Hindi line beneath.
- Higher contrast than Desk Mode. No muted text for anything actionable.
- No hover states — this surface is touch only.

## Responsive

Design and verify at 375px before anything else. Desktop is a wider version of the
same layout, not a second design. Desk Mode gets a max content width of 1200px,
centred; the lead table may scroll horizontally inside its own container — the page
body never scrolls sideways.

## Accessibility

Body text meets 4.5:1 in both themes. Every input has a real label. Focus rings are
visible and use `--accent`. Collect Mode confirmation is triple-channel — visual,
vibration, and sound — because a noisy hall defeats any single one.
