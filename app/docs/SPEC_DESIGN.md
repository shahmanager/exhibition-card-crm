# Design specification — premium AI-native CRM

## Design intent

CardDesk should feel like a small, unusually well-designed enterprise product: the
confidence and information architecture of Salesforce or Zoho, with less ceremony,
better scanning, and AI integrated into work rather than advertised as decoration.

Desired character:

- calm, precise, credible;
- modern but not trendy;
- dense where comparison matters, spacious where decisions matter;
- visually authored, not assembled from generic dashboard components;
- cool through detail, typography, and interaction—not novelty.

Working direction: **quiet enterprise with editorial intelligence**.

## Explicit anti-patterns

Do not use:

- purple/blue gradient hero areas;
- glowing AI buttons, sparkle icons as default AI marker, or “magic” language;
- glassmorphism, frosted panels, neon borders, floating orbs, mesh backgrounds;
- every section as an identical rounded white card with shadow;
- four generic KPI tiles followed by pill filters and repeated cards;
- excessive all-caps micro-labels, 12-pixel gray text, or low-contrast secondary data;
- oversized empty space that hides useful CRM information;
- rainbow status colors without semantic purpose;
- chat UI for tasks better expressed as actions, fields, evidence, or timelines;
- fake charts, fabricated trends, vague “AI insights,” or decorative analytics;
- animation that delays work.

AI should be recognized because the product explains and prioritizes evidence well—not
because every output carries a robot/sparkle badge.

## Information principles

1. **Action before abstraction.** Show what needs attention and what to do next.
2. **Evidence beside inference.** AI conclusion links to voice, handwriting, card, or
   interaction evidence.
3. **Comparison needs density.** Dashboard/table favors aligned columns and restrained
   row rhythm.
4. **Decision pages need hierarchy.** Lead workspace can breathe around commercial
   brief and next action.
5. **Progressive disclosure.** Primary facts visible; raw extraction and diagnostics
   available without dominating.
6. **One strong accent.** Status colors remain semantic; they do not become brand
   decoration.

## Shipped direction — LEDGER (2026-08-27)

Three directions were presented to the client as working mockups (Ledger / Console /
Brief). The choice was **Brief's information architecture in Ledger's visual language**.
`src/app/globals.css` and `tailwind.config.ts` are the canonical values; this section
records what was chosen, why, and what is deliberately still outstanding.

### The diagnosis this replaces

The previous foundation was correct and characterless. Six specific causes, all fixed:

| Cause | Fix |
|---|---|
| Inter, unmodified — the default face of every generated dashboard | Newsreader for display and figures, IBM Plex Sans for UI |
| Colour stripped back until the page read greyscale | One ink-blue accent with real presence, semantic status colours re-cut |
| Three identical stacked rectangles, no focal point | The brief is the focal point; groups and table are subordinate surfaces |
| Numerals set as body text | `.figure` utilities — 36px serif counts, 19px scores, tabular lining digits |
| No row rhythm; a confirmed order looked like a brochure-taker | Order-class intent in `--success`, urgency dot in the margin, monogram tiles keyed to urgency |
| Nothing drawn rather than assembled | The computed brief itself, and serif figures throughout |

### Tokens

| Layer | Shipped |
|---|---|
| Canvas / surfaces | warm paper `#FAF8F3`, white panels, sunken `#F2EFE7`, pressed `#E9E5DA` |
| Rules | two weights: hairline `--border`, region rule `--border-strong` |
| Ink | `--text` warm near-black 15:1, `--text-secondary` 8.8:1, `--text-muted` 5.4:1 |
| Accent | one deep ink-blue `rgb(30 58 110)`, 11.1:1 on white, legible as text |
| Status | hot 7.2:1, warm 5.9:1, cold 6.4:1, success 7.9:1, danger 8.0:1 — always with text or icon |
| Display type | Newsreader 400/500 via `--font-figure`; `.figure` + `.figure-md/lg/xl` |
| UI type | IBM Plex Sans 400/500/600 via `--font-ui`; display 30, lede 19, card-title 16, body 15, body-sm 13.5, meta 12.5, overline 10 |
| Radius | container 8, control 6, Collect Mode camera 24 |
| Elevation | `shadow-card` is a 1px ring; `shadow-lift` for hover; `shadow-pop` for overlays only |
| Motion | `pop` 120ms, `tap` 150ms, `screen` 250ms; reduced-motion honoured |
| Focus | one `.focus-ring` utility, `:focus-visible` outline, 2px accent, 2px offset |
| Theme | single reviewed light theme; automatic dark mode removed (ADR-005) |

Figure SIZES are utilities (`.figure-xl`), never Tailwind `text-figure-*` keys —
tailwind-merge cannot distinguish a custom `text-*` size from a text colour and silently
drops it. See LEARNING_LOG L-012.

### Today — the brief pattern

The Desk Mode landing screen is prose first: computed sentences, then work grouped by
the reason it needs doing, then a link to the full table. Rules for extending it:

1. Every number in the prose is counted, never modelled. A model may add nuance on top
   of verified facts; it may never be the source of a figure (D17).
2. Every claim links to the rows behind it. A number a reader cannot drill into is an
   assertion, not evidence.
3. Groups are exclusive — a record appears once, in the group that names its action, so
   the counts sum and the reader keeps trusting the top of the screen.
4. Singular and plural are both written. "1 orders are waiting" reads as a bug and
   costs more credibility than the sentence earns.
5. A clear day is stated in words, never left as an empty screen.
6. When calls, WhatsApp threads, reorder alerts and stock warnings arrive, each becomes
   a new sentence and a new group here — not a seventh tab.

### Deliberately unfinished

1. The lead workspace, review, Ask, day report, team and settings still carry the old
   treatment and legacy uppercase micro-labels. They migrate with the screens that own
   them, not in a sweep.
2. `title` (28px) and `label` are unchanged and still carry Collect Mode and sign-in.
3. Collect Mode's only change from the retune is control radius 12 → 8, inherited from
   the shared token. Sizes, positions, copy and contrast are untouched; its source has
   no diff.
4. Console's keyboard layer (⌘K, arrow navigation, single-key stage changes) was
   recommended and not built. It is additive to either direction.

## Visual foundation

### Color

Use warm-neutral or cool-neutral ink/paper surfaces with one confident cobalt/indigo
accent. Reduce accent area; increase its meaning.

Suggested roles, not hardcoded final hexes:

- Canvas: slightly tinted off-white, not pure gray dashboard wash.
- Primary surface: white/light ink contrast.
- Raised/selected surface: subtle tint or rule, not mandatory shadow.
- Text: near-black with readable secondary graphite.
- Accent: deep cobalt/indigo for active navigation, focus, primary action, selected row.
- Semantic: restrained red/amber/green/blue, always paired with text/icon—not color only.

Dark mode should be intentionally designed or temporarily removed. An automatic dark
palette that was not visually reviewed is not a premium feature.

### Typography

- Use a high-quality sans available within performance/CSP constraints.
- Create stronger difference through weight, width, case, and line height—not many
  arbitrary font sizes.
- Sentence case by default. Uppercase only for rare compact metadata.
- Numeric scores/counts use tabular figures.
- CRM body text must remain comfortably readable at laptop distance.

Target hierarchy:

- Workspace title: authoritative, compact.
- Record title: person/company identity.
- Section title: descriptive sentence case.
- Body: 14–16 px equivalent depending density.
- Metadata: 12–13 px but sufficient contrast.

### Shape and elevation

- Use modest radius; distinguish controls, rows, and containers.
- Reserve shadows for overlays/popovers or meaningful lift.
- Use spacing, background shift, and 1px rules for most grouping.
- Avoid nested card-inside-card stacks.

### Motion

- 120–180 ms direct transitions for selection, disclosure, save confirmation.
- No entrance stagger on long operational lists if it slows scanning.
- Respect reduced motion.
- Optimistic edits must visibly confirm or revert with an error.

## Desk Mode shell

Desktop:

- 232–248 px stable sidebar with compact brand/workspace, navigation, event/client
  context, account/logout at bottom.
- Main area may exceed old 1200 px cap for useful tables; cap reading-width content,
  not the entire CRM.
- Top command bar can contain global search, quick add, current event, and contextual
  page actions. Avoid duplicating navigation.

Mobile/tablet:

- Prioritize dashboard, capture, search, and lead detail.
- Avoid six tiny horizontal nav tabs. Use compact top bar plus clear mobile navigation.
- Sticky actions only when they do not obscure content.

## Dashboard

Primary question: **Who needs action, what do they want, and why now?**

Recommended structure:

1. Compact header with page title, current event/date, search, and Add card.
2. Operational summary strip—not four isolated stat cards.
3. Segmented saved views: Needs action, Orders, Hot enquiries, Review, All.
4. One dominant lead table/list with aligned hierarchy.

Preferred columns/order:

- priority/intent;
- person + company;
- products/need;
- next action;
- stage;
- owner/source;
- last activity/captured time;
- review/processing state.

Use badges sparingly. One row should not display three competing pills when text/icon or
column placement communicates the state better.

## Lead workspace

Desktop information architecture:

```text
identity + company + stage + primary actions
commercial brief: intent / products / quantity / next action / evidence
---------------------------------------------------------------------
main timeline + interaction detail        contact/account/evidence rail
```

Order:

1. Who this is and current CRM state.
2. What they want and strength of commitment.
3. What salesperson should do next.
4. Why the system thinks so.
5. Interaction/activity timeline.
6. Contact/company fields.
7. Original photo/audio/transcripts and raw extraction.
8. Destructive/admin actions.

Editing should feel deliberate: clear editable affordance, save/error feedback, and
audit activity. Delete belongs away from frequent actions.

## AI-native interaction

Good AI patterns:

- concise commercial brief generated from visible sources;
- intent label with exact evidence phrases;
- next action with editable rationale;
- field confidence only where it changes review behavior;
- draft follow-up that shows source context and requires approval;
- Ask results showing interpreted filters and matched records;
- recommendations with freshness, evidence, confidence, and feedback.

Bad AI patterns:

- unexplained score;
- summary hiding original evidence;
- confident order status inferred from vague interest;
- one-click send without review;
- chat response that cannot update CRM state;
- generic “AI powered” labels.

## Collect Mode

Collect Mode remains a distinct high-stress tool:

- minimum 64 px primary targets;
- high contrast in glare;
- one clear next action;
- camera and gallery equally available;
- unmistakable recording start/stop state;
- voice note only when exactly one visitor photo is selected;
- queue count/offline state visible without technical language;
- save returns promptly; network never traps operator on “sending”;
- batch cards create separate leads;
- recovery copy tells collector whether data is safely on device.

Do not import Desk Mode density into Collect Mode.

## Content voice

- Plain business language.
- “What they want,” “Next action,” “Written on photo,” “Needs review.”
- Avoid “leverage,” “unlock,” “magic,” “supercharge,” “AI-powered.”
- Errors say what happened, whether data is safe, and what to do.
- Never blame collector for model/network failure.

## Accessibility and QA

Release evidence must include:

- keyboard path and visible focus;
- semantic headings, labels, tables, dialogs, and live regions;
- contrast for text/status/focus;
- 200% zoom and long text;
- 390, 768, 1024, 1440 viewport screenshots;
- empty/loading/partial/failed/offline/rate-limited/duplicate states;
- light/dark behavior if both shipped;
- real Edge/Chrome console and network inspection;
- no horizontal body scroll.

## Redesign sequence

1. Capture before screenshots of all states.
2. Establish tokens/type/spacing/surface system.
3. Redesign shell and dashboard in one vertical slice.
4. Review screenshot with user before multiplying pattern.
5. Redesign lead workspace and action/draft flow.
6. Apply system to review, Ask, report, team, settings.
7. Check Collect Mode compatibility without feature change.
8. Browser regression and accessibility pass.

Avoid a big-bang restyle. Each slice must remain functional, reviewable, and reversible.
