> **UNRECONCILED DRAFT — read `PLATFORM_REVIEW.md` first.**
> This document was drafted in parallel with the other three platform documents and has
> not been reconciled with them. They disagree on Week 1 decisions (`leads.event_id`,
> the name of the central entity, channel uniqueness, the role vocabulary, and whether
> Cloudflare Queues is used). Do not implement from this document alone.

> **SECTIONS 2 AND APPENDIX A ARE STALE — the build they diagnose no longer exists.**
> The craft pass of 2026-08-27 already shipped: one 44px hero figure (not six equal
> numerals), Instrument Sans as the UI face, Newsreader at weight 400 with corrected
> tracking and pinned `opsz`, easing tokens, fixed 40px rows, right-aligned numeric
> headers, the turbulence material, the grid-breaking rule, and `lib/number.ts` +
> `ui/figure.tsx`. Acting on those sections means redoing finished work.
>
> What this document identifies that IS still open: no mono family is loaded, and there
> are no `--evidence-*` tokens, no low-confidence hatch, no `.rule-bleed` utility, and no
> `users.density` column. See `SPEC_DESIGN.md` "Not built, recommended".

# SPEC_DESIGN_PLATFORM.md — the design and interaction contract

**Status:** locked. A change here is a deliberate edit with a stated reason, not drift.
**Supersedes:** `docs/SPEC_DESIGN.md` for everything it covers. That document's information
principles, Collect Mode rules and content voice survive; its typography, colour-role and
motion sections are replaced by sections 4–7 below.
**Canonical values live in:** `src/app/globals.css`, `tailwind.config.ts`, `src/app/layout.tsx`.
This document is why; those three files are what. If they disagree, the files are wrong.

**The verdict this document exists to overturn:** *"looks simple good but looks basic, doesn't
feel like made with any style or taste."*

---

## 1. Thesis and character

CardDesk is a **ledger that thinks** — a well-set financial document that happens to be
interactive, where the numbers are the largest thing on the page, every number is
reproducible without a model, and every model-derived value physically carries the
evidence it came from. Character, in five words that each have a mechanical consequence:
**warm** (paper `#FAF8F3` and ink, never dashboard grey), **dense** (32/40px rows, one line
per cell, compact by default), **printed** (rules not shadows, one full-bleed rule that
breaks the container grid, 1.8% paper grain), **numerate** (serif figures at 44px, lakh and
crore, en-dash zeros, tabular in columns and proportional in prose), and **accountable**
(a 2px source-coloured edge on every AI value, a persistent undo ledger instead of toasts,
no destructive action without a way back).

What it must never look like: a dashboard. No KPI tile rows, no sparkles, no gradients, no
card-inside-card, no chat as the primary surface, no colour-by-magnitude.

---

## 2. Diagnosis — why a correct interface reads as characterless

The tokens are not wrong. The palette is warm and contrast-audited, the accent is a single
ink-blue at 11.1:1, elevation is rules rather than shadows, and the figure utilities exist.
The product still reads as generated for eight specific, measurable reasons. Each has a fix
with a number attached; the fixes are ordered by character gained per line changed.

| # | Cause (observable in the current build) | Fix | Where |
|---|---|---|---|
| 1 | **Nothing is allowed to dominate.** `SummaryStrip.tsx` renders six segments, each a 36px `.figure-xl` numeral over a 12.5px label. A 36:12.5 ratio applied six times averages to no hierarchy. | Exactly **one** figure per viewport above 24px, at **44px**. The other five views become a single line of 12px text chips. Target weight ratio hero:body ≥ **3:1 by size, 1 per screen**. | `SummaryStrip.tsx` |
| 2 | **The UI face has no opinion.** IBM Plex Sans is a documentation face with wide sidebearings; at 13px in a dense table it reads as a manual. | **Instrument Sans** (Google Fonts, variable). One `href` edit and one CSS variable. | `layout.tsx`, `--font-ui` |
| 3 | **The serif is configured at half strength.** `.figure` sets weight 500 (Newsreader's compromise weight — reads as a failed font load), tracking −0.015em (sans-serif tracking applied to a serif; visibly cramped at 36px), and never pins `opsz`, so the browser auto-selects a high-optical-size cut with thinned hairlines at display size. | Weight **400**, tracking **−0.008em**, `font-variation-settings: 'opsz' 20` at hero size. | `globals.css` `.figure` |
| 4 | **No easing tokens exist.** `tailwind.config.ts` defines `transitionDuration` but no `transitionTimingFunction`, so every `duration-pop` resolves to Tailwind's default `cubic-bezier(0.4,0,0.2,1)` — Material's symmetric curve, the most generated motion signature on the web. Hover is symmetric 120ms, which strobes across 200 rows. | Three named curves; hover **0ms in / 120ms out**. | `tailwind.config.ts` |
| 5 | **Rows are ragged.** `LeadTableRow.tsx` uses `px-4 py-3 align-top` with two-line cells, so rows vary ~56–76px and the eye has no baseline. | Fixed **40px** rows, vertically centred, one line per cell, secondary line moved to hover or the rail. | `LeadTableRow.tsx` |
| 6 | **Numeric columns are left-aligned, and units compete with values.** The score renders as a 19px serif figure followed by the word "score" at nearly the same size and colour, so the pair reads as a phrase, not a quantity. | Right-align numeric values **and their headers**; units at 0.62em in `--text-muted`. | §6.7 |
| 7 | **There is no material.** Flat `#FAF8F3` on flat `#FFFFFF` with hairlines is correct and inert. Every reference product carries exactly one unexpected material detail. | One tiled `feTurbulence` SVG at **1.8% opacity**, `body::before`, ~2KB data URI. | `globals.css` |
| 8 | **The layout never breaks its own grid.** Three stacked full-width rounded rectangles with identical padding. `gridTemplateColumns.workspace` (`minmax(0,1fr) 320px`) already exists in the config and is unused on the dashboard. | One **full-bleed rule** under the summary block (`margin-inline: calc(50% - 50vw); width: 100vw`), and adopt the asymmetric workspace grid. | §3.5 |

Secondary defect, fix while you are in the file: `shadow-card` is a 1px ring shadow and
several surfaces also apply a literal `border border-border`. Where both appear you get a
doubled hairline and inconsistently rounded corners. **Rule: real surfaces get a real
`border`; `shadow-card` is reserved for elements that cannot take one** (absolutely
positioned overlays). Audit and remove the doubles.

**The generalisation, so a later reader can apply it to a screen this document does not
cover:** taste is a *ratio*, not an absence. Restraint applied uniformly produces "correct
and characterless". Hold a controlled 5:1 or greater weight ratio between one dominant
element and everything else, and hold it ruthlessly.

---

## 3. Signature moves

Five details. Together they are what makes a screenshot identifiable as this product. Each
is implementable from this section alone.

### 3.1 The evidence edge — provenance as a physical rail

Every value that a model produced carries a **2px left edge**, coloured by the *source of
the evidence*, not by the model. Human-typed values carry no edge — absence is the signal
that a person is responsible for it.

| Source | Token | Value |
|---|---|---|
| Photo (card OCR, handwriting) | `--evidence-photo` → aliases `--accent` | `30 58 110` |
| Voice note (transcript/translation) | `--evidence-voice` → aliases `--warm` | `138 90 18` |
| WhatsApp / message thread | `--evidence-msg` → aliases `--success` | `31 92 61` |
| Phone call transcript | `--evidence-call` → aliases `--cold` | `90 100 112` |
| Human | *(none)* | no edge |

Mechanics:

- Rendered as `box-shadow: inset 2px 0 0 rgb(var(--evidence-photo))` on the cell or field
  wrapper — **not** a `border-left`, which would shift text by 2px and break column
  alignment. This is the whole reason for the `box-shadow` form; do not "simplify" it.
- The edge is a `<button>` or the field wrapper is focusable. Activating it (click, or
  `Enter` on the focused field) opens a popover, 320px wide, anchored to the trigger,
  containing: the **raw evidence** — the cropped region of the card photo (from the stored
  bbox), the audio clip with a play control and its start/end offsets, or the verbatim
  message with the classification's evidence phrase underlined — plus the extraction
  timestamp, the model version, and two controls: **Correct this** and **Looks right**.
- Legend lives once, in the table header row's overflow menu and in the workspace rail
  header. Do not repeat a legend per row.
- **Requires storage at capture time**, and retrofitting is expensive: the extraction call
  must return and persist `{ sourceType, evidenceId, bbox | audioStartMs/audioEndMs |
  messageId, evidencePhrase, confidence, modelVersion, extractedAt }` per field. If the
  pipeline cannot supply a locator for a field, that field renders with the edge in
  `--border-strong` and the popover says *"Extracted from the voice note; the exact phrase
  was not recorded."* An edge that opens nothing is a bug.
- Accessibility: the edge is decorative; the semantics are on the trigger —
  `aria-label="Extracted from voice note. Open evidence."` Colour is never the only signal.

**Why this and not a badge or a sparkle:** the sparkle icon now reads to power users as the
marker of buttons *not* to click, and it adds no affordance. This turns the product's
strongest architectural commitment (raw evidence is immutable; AI enriches, never
overwrites) into the thing you can see, and a competitor who does not store evidence
cannot copy it.

### 3.2 The confidence hatch — texture, not a percentage

A field below the org's confidence threshold renders with a 45° 1px hatch behind the value:

```css
.is-low-confidence {
  background-image: repeating-linear-gradient(
    45deg,
    rgb(var(--text-muted) / 0.06) 0 1px,
    transparent 1px 5px
  );
}
```

Solid = confident. Hatched = look at me. Learnable in one screen, adds zero chrome to a
200-row table, and never shows a number nobody can calibrate. The threshold is a single
org-level setting, visible and editable in Settings (default **0.75**), and the hatch is
presentation only — it never changes a stored value. Screen-reader text: `"low confidence"`
prepended inside the field's accessible name.

### 3.3 The house numeral — Indian by default

One `<Figure>` component and one `formatIN()` helper own every quantity in the product.
Both are deterministic; no model output may pass through them. See §6.7 for the full
formatting table. The visible signature:

- Newsreader, weight 400, `opsz` pinned below the render size, tracking −0.008em.
- Currency glyph `₹` at **0.8em** in `--text-muted`, with a 0.08em gap.
- Unit suffix (`L`, `Cr`, `kg`, `nos`) at **0.62em**, weight 500, `--text-muted`.
- Fraction at **0.78em** in `--text-muted`, so `4.6` reads as a firm **4** with a quiet `.6`.
- Grouping via `Intl.NumberFormat('en-IN')` → `12,45,678`, never `1,245,678`.
- A literal zero renders as an **en dash** `–` in `--text-muted` in columns, so a column of
  nothings stays quiet. In prose, zero is written as a word ("no leads need review").
- `font-variant-numeric: tabular-nums lining-nums` in columns; **proportional** in running
  prose — tabular digits inside a sentence look mechanically broken.

**Why:** the owner thinks and speaks in lakhs. Every competing CRM shows him ₹1,245,678.00,
and he cannot name why their screen feels foreign. This is one helper function.

### 3.4 The status ledger — a persistent undo log, not toasts

Bottom-left, above the fold, a panel 360px wide. Every mutation writes **one line**:

```
Rakesh Sharma → Qualified              Undo
```

- The line is live for **6s** (accent left edge, `--text` ink, Undo visible), then commits:
  the edge fades over 140ms, the text drops to `--text-secondary`, Undo is replaced by a
  timestamp. Committed lines stay for the session, scrollable, capped at 50.
- Ten rapid stage changes produce ten readable lines with ten independent undos — not ten
  stacked toasts racing each other's timers.
- A failure turns its own line `--danger`, reverts the row with a single-frame flash
  (`background: rgb(var(--danger) / 0.10)` for one frame, then 240ms `--ease-out` back),
  and offers inline **Retry** on that line.
- `role="log" aria-live="polite"` on the container; each line announces once.
- Keyboard: `u` undoes the most recent undoable line from anywhere.
- **The panel is the only place undo lives.** Do not also ship toasts. Do not put a
  confirmation dialog on anything that can produce a ledger line.

### 3.5 The ledger rule and the grain — the layout is drawn, not generated

Two moves, one line each, applied once per product:

1. **The full-bleed rule.** A single `2px` `--border-strong` rule beneath the summary block
   that runs past the container padding to both viewport edges:
   `margin-inline: calc(50% - 50vw); width: 100vw; height: 2px; background: rgb(var(--border-strong));`
   It is the **only** element permitted to break the container grid. One asymmetry is a
   decision; three are a mess.
2. **The grain.** `body::before`, `position: fixed; inset: 0; pointer-events: none; z-index: 0;`
   carrying a tiled `feTurbulence` (`baseFrequency="0.8" numOctaves="3"`) SVG data URI at
   **opacity 0.018**. Nobody consciously sees it; every screen stops looking like flat CSS
   fill. ~2KB inline, no network request, no CSP concern. Reversible in one line.

Supporting: the dashboard adopts `gridTemplateColumns.workspace` (`minmax(0,1fr) 320px`),
already in the config and unused. The 320px rail holds **three named things that need the
manager now** — not three more counts.

---

## 4. Typography

Three families, one Google Fonts request. All are on Google Fonts, which is the only font
host the CSP admits (`next.config.ts`).

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?
family=Newsreader:opsz,wght@6..72,400;6..72,500
&family=Instrument+Sans:wght@400;500;600
&family=Spline+Sans+Mono:wght@400;500
&display=swap" />
```

| Variable | Family | Role |
|---|---|---|
| `--font-ui` | **Instrument Sans** → `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif` | all UI text |
| `--font-figure` | **Newsreader** → `ui-serif, Georgia, 'Times New Roman', serif` | every figure, and display headings |
| `--font-mono` | **Spline Sans Mono** → `ui-monospace, 'Cascadia Mono', Consolas, monospace` | identifiers only |

**Why Instrument Sans:** a variable grotesque with a tall x-height, a tight default fit, a
splayed `R` leg and proper tabular figures — it has a voice at 13px without costing
legibility, and it is a one-URL swap because the family name appears in exactly one file.
**Why not Inter:** Linear only makes Inter look authored by burning `font-feature-settings:
'cv01','ss03'` plus aggressive negative tracking to strip its defaultness; that is a lot of
work to arrive back where Instrument Sans starts.
**Why Spline Sans Mono and not Martian Mono:** Martian's width forces column re-layout for
GSTINs; Spline is narrow enough to sit inside a 13px table row.
**Why a mono at all:** a monospace confined to identifiers is simultaneously functional
(digit alignment makes a transposed GSTIN character visible) and one of the clearest
signals that a human decided something.

### 4.1 The scale

Instrument Sans unless the Family column says otherwise. Sizes are px; line-height is px.

| Token | Family | Size / LH | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `figure-hero` | Newsreader | 44 / 44 | 400, `opsz 20` | −0.008em | **One per viewport.** The number that answers "what do I do now". |
| `figure-lg` | Newsreader | 26 / 26 | 400, `opsz 16` | −0.006em | Record-level figure in the workspace header. |
| `figure-md` | Newsreader | 18 / 20 | 500, `opsz 14` | −0.004em | In-row figures: score, quantity, days. |
| `figure-sm` | Newsreader | 14 / 18 | 500, proportional | 0 | A figure inside running prose (the Today brief). |
| `display` | Newsreader | 32 / 36 | 400 | −0.008em | Page headline. At most one per screen. |
| `title` | Instrument Sans | 22 / 27 | 600 | −0.015em | Record identity (person + company on the workspace). |
| `card-title` | Instrument Sans | 15 / 20 | 600 | −0.01em | Panel and section headings. Sentence case. |
| `section` | Instrument Sans | 12 / 16 | 600 | +0.01em | Section labels. **Sentence case, not uppercase.** |
| `body` | Instrument Sans | 14 / 21 | 400 | 0 | Prose: brief, detail, help, error copy. |
| `table` | Instrument Sans | 13 / 18 | 400 | 0 | Table cells, list rows, inputs. |
| `meta` | Instrument Sans | 12 / 16 | 400 | 0 | Metadata, timestamps, secondary lines. |
| `micro` | Instrument Sans | 11 / 14 | 500 | +0.01em | Column headers, chips, ledger lines. |
| `overline` | Instrument Sans | 10 / 12 | 600 | **+0.09em** | Rare structural metadata only. |
| `mono` | Spline Sans Mono | 12 / 16 | 400 | 0 | GSTIN, phone, IDs, precise timestamps, UTR. |

Changes from the shipped scale, with reasons:

- Body 15 → **14**, table 13.5 → **13**. Instrument Sans has a taller x-height than Plex; 14
  reads as the old 15 and buys a row of density.
- Overline tracking **0.14em → 0.09em**. At 10px, 0.14em disintegrates the word into letters.
- `display` moves **into Newsreader**. A serif used in exactly one role (numerals) reads as
  an anomaly; used in numerals *and* headlines it reads as a decision.
- `.figure` weight **500 → 400** and tracking **−0.015em → −0.008em** (see §2, cause 3).
- `label` (13px, +0.04em) is **retired**. Its call sites migrate to `section` or `micro`.

### 4.2 Implementation constraints

- **Figure sizes stay CSS utilities (`.figure-hero`, `.figure-lg`…), never Tailwind
  `fontSize` keys.** `cn()` is tailwind-merge; it groups by prefix, cannot know a custom
  `text-figure-xl` key is a size rather than a colour, and silently drops it next to
  `text-accent`. That is LEARNING_LOG L-012 — the 36px numerals rendered at inherited 15px
  and nothing errored. Any new size class must not start with `text-`.
- Pin `opsz` explicitly with `font-variation-settings`. Browsers auto-map `opsz` to rendered
  pixel size, which at 44px selects a thinned high-contrast cut. Display figures want
  `opsz` **depressed below** the render size so the thick strokes stay thick.
- Uppercase appears in at most **two** places in the entire product. If you are typing
  `uppercase`, you are probably wrong.

---

## 5. Colour

The shipped palette is kept. It is warm, audited, and its measured ratios verify. What is
added is provenance colour, one texture, and a stricter rule about where accent may appear.

### 5.1 Palette

| Token | RGB | Role | Contrast |
|---|---|---|---|
| `--bg` | `250 248 243` | paper canvas | — |
| `--surface` | `255 255 255` | panels, table body, sheets | — |
| `--surface-2` | `242 239 231` | sunken: inputs, table header, inert chips | — |
| `--surface-3` | `233 229 218` | pressed / active segment | — |
| `--border` | `226 222 212` | hairline: rows, control edges | 1.15:1 vs surface — decorative only |
| `--border-strong` | `207 201 187` | region rule, the full-bleed rule, table head underline | **3.0:1** vs `--bg` (non-text gate) |
| `--text` | `28 26 23` | primary ink | **15:1** on paper |
| `--text-secondary` | `78 73 65` | real prose | **8.8:1** on white |
| `--text-muted` | `111 105 94` | metadata, units, en-dash zeros | **5.4:1** on white, 5.2:1 on paper |
| `--accent` | `30 58 110` | links, active nav, focus, primary action, selection | **11.1:1** on white |
| `--accent-fg` | `255 255 255` | text on accent fill | 11.1:1 |
| `--accent-soft` | `231 234 241` | selected row / active nav fill — **solid, not alpha**, so it never compounds with hover | — |
| `--hot` | `163 42 34` | high urgency | 7.2:1 |
| `--warm` | `138 90 18` | medium urgency, voice provenance | 5.9:1 |
| `--cold` | `90 100 112` | low urgency, call provenance — the one cool note | 6.4:1 |
| `--success` | `31 92 61` | order confirmed, message provenance | 7.9:1 |
| `--danger` | `154 32 26` | destructive, failed | 8.0:1 |
| `--info` | `30 58 110` | aliases accent on purpose | 11.1:1 |
| `--row-hover` | `251 249 244` | — | — |
| `--row-selected` | `239 241 246` | — | — |

New:

| Token | Aliases | Role |
|---|---|---|
| `--evidence-photo` | `--accent` | 2px provenance edge, photo-derived |
| `--evidence-voice` | `--warm` | 2px provenance edge, voice-derived |
| `--evidence-msg` | `--success` | 2px provenance edge, WhatsApp/message-derived |
| `--evidence-call` | `--cold` | 2px provenance edge, call-derived |
| `--hatch` | `rgb(var(--text-muted) / 0.06)` | low-confidence texture |
| `--grain-opacity` | `0.018` | paper grain layer |

**Why alias rather than mint four new hexes:** every provenance colour is then already
contrast-audited, and the palette stays at one accent plus five semantics. All four clear
the **3:1 non-text** gate as 2px rails.

### 5.2 Where accent is allowed

Accent is a scarce resource. Permitted, and nowhere else:

1. Focus ring (`.focus-ring`, 2px outline, 2px offset).
2. Active navigation item and the active view chip.
3. Links and the one primary action per screen.
4. Selected row fill (`--row-selected`) and the row cursor bar.
5. The optimistic-pending left edge (2px, fades on confirm).
6. The evidence edge where the source is a photo.
7. The hero figure **only when it is the active view's count** — otherwise `--text`.

Forbidden: accent on more than one button per screen; accent as a background for anything
larger than a chip; accent to indicate magnitude.

### 5.3 Colour rules

- **Never colour a number by magnitude.** Colour earns its place only on *direction* or
  *state*. A column of coloured numbers is a heat map nobody asked for.
- **Never colour alone.** Every status colour is paired with text or an icon. A red dot with
  no label fails both colour-blindness and a screenshot on a projector.
- **Status tints are a 12% wash behind full-opacity text** (`bg-hot/12` + `text-hot`). A
  solid saturated block makes a 200-row list unreadable. This is why the token uses the
  `<alpha-value>` form.
- **One light theme.** A dark palette that has not been visually reviewed is not a premium
  feature, it is a second product with untested contrast. `color-scheme: light` stays, so
  native selects, scrollbars and date pickers do not render dark on a light page. Adding
  dark is a separate slice: redefine tokens under `:root[data-theme="dark"]`, review both,
  then ship (ADR-005).

---

## 6. Data display craft

This is a CRM. The table is the product, so the table must be the most crafted object in it.
Everything below is specified for the leads table and applies verbatim to every future
table (orders, invoices, promises, stock, conversations).

### 6.1 Density modes

| Mode | Row height | Cell padding | Font | Default for |
|---|---|---|---|---|
| Compact | **32px** | `0 12px` | `table` 13/18 | — |
| Default | **40px** | `0 12px` | `table` 13/18 | **manager, desktop ≥1024px** |
| Relaxed | **48px** | `0 16px` | `table` 13/18 | touch (`pointer: coarse`), <1024px |

Persisted per user (`users.density`), switchable from the table header overflow menu.
Row height is fixed by `height` on `<tr>` plus `vertical-align: middle` — **never** by
padding alone, which lets content grow the row back.

**Why default to 40px and not something comfortable:** an airy default says demo. Compact
says this is for someone who lives here eight hours a day. 32px is available for the
manager who wants it but is not the default because 13px text at 32px leaves 9px of
leading, which is tight for Devanagari ascenders in a mixed-script name column.

### 6.2 Row anatomy

```
│▍│ ●  Priority      Person / Co.     Products      Next action    Stage   Captured   ⋯ │
 ↑  ↑
 │  └─ urgency dot, 7px, in a 16px cell, vertically centred
 └──── 3px state gutter, always present, never collapses
```

- **State gutter, 3px, reserved on every row.** Empty by default; filled `--accent` when
  selected; filled `--warm` when the row has a queued offline write. Because it always
  occupies layout, selection never shifts a single pixel of the row.
- **One line per cell.** Truncate with `text-overflow: ellipsis; white-space: nowrap`. The
  full value is available on hover (a 200ms-delayed popover) and always in the detail rail.
  The current two-line priority cell (intent above score) becomes: intent as the cell value,
  score right-aligned in its own 64px column.
- Row hover changes `background-color` only, `0ms` in / `120ms` out.
- Row actions occupy layout space **always** and fade in over 80ms on hover/focus-within, so
  nothing jumps.
- No row is taller than another. If a value cannot fit at 13px in its column at 1280px, the
  column is wrong, not the row.

### 6.3 Columns and alignment

| Column | Width | Align | Header align | Content |
|---|---|---|---|---|
| gutter | 3px | — | — | state |
| dot | 16px | centre | — | urgency, `aria-label` carries the word |
| Priority | 13% | left | left | intent label, `--success` and medium when an order |
| Score | 64px | **right** | **right** | `figure-md`, tabular |
| Person / company | 22% | left | left | name (medium) · company (`meta`, `--text-muted`) — one line, `·` separated |
| Products | 18% | left | left | joined by ` · `, truncated |
| Next action | 18% | left | left | truncated |
| Stage | 10% | left | left | text, not a pill, unless it is the *only* pill in the row |
| Captured | 10% | **right** | **right** | relative time, `mono` when < 1h old and live-updating |
| State | 8% | left | left | review / retry control |

**The rule that matters most: right-aligned values require right-aligned headers.** A
right-aligned number under a left-aligned header is the single most reliable tell of a
generated table, and it is one class to fix.

Every row displays **at most one pill**. If a row wants three, two of them are column
placement or plain text.

### 6.4 Sticky header

- `position: sticky; top: 56px` (the Shell's `h-14` bar). Already present — keep it.
- `micro` 11/14 weight 500, `--text-secondary`, sentence case, on `--surface-2`.
- Bottom rule is `--border-strong`, 1px.
- The header carries a `0 1px 0 rgb(var(--border-strong))` drop only **after** the table has
  scrolled — driven by an `IntersectionObserver` on a 1px sentinel above the first row, not
  by a scroll listener.
- Sortable headers: `aria-sort="ascending|descending|none"`, the sort caret occupies layout
  at `opacity: 0` when inactive so the label never shifts on sort.

### 6.5 Selection

- `Space` toggles the focused row. `Shift+↑/↓` extends. `Shift+click` extends from the last
  anchor. `Ctrl/Cmd+A` selects all *loaded* rows and says so: *"48 loaded rows selected.
  Select all 1,204 matching."*
- Selected row: `--row-selected` fill + 3px accent gutter. No checkbox column — the gutter
  and the fill are the affordance, and a checkbox column costs 32px on every row for a state
  used in 2% of sessions. (Overturn this if bulk operations become the primary workflow.)
- With a selection active, the status ledger's header becomes the bulk action bar in place —
  it does not spawn a second floating bar.

### 6.6 Inline editing and keyboard

**Inline edit.** Click the cell (or `e` on the focused cell). The cell becomes an input with
**pixel-identical** font-family, font-size, line-height and padding, and the edge is drawn
with `box-shadow: inset 0 0 0 1px rgb(var(--accent))` — never `border`, which would shift
content by 1px on entry. `Enter` commits, `Esc` reverts, `Tab` commits and moves to the next
editable cell, blur commits. There is no pencil icon.

**Keyboard map** (Desk Mode; all bindings shown in a `?` sheet):

| Key | Action |
|---|---|
| `↓` / `j`, `↑` / `k` | move the row cursor |
| `Enter` | open the focused record |
| `Space` | toggle selection |
| `Shift+↑/↓` | extend selection |
| `e` | edit the focused cell |
| `s` | stage menu for the focused row |
| `/` | focus the filter box |
| `Esc` | clear selection → close popover → blur filter, in that order |
| `u` | undo the most recent undoable ledger line |
| `g` then `t` / `l` / `r` | go to Today / Leads / Review |
| `⌘K` / `Ctrl+K` | command palette |
| `?` | shortcuts sheet |

**Row cursor rendering:** inset 2px accent bar in the gutter + 1px accent hairlines on the
row's top and bottom edges. **Never a rectangular outline** — an outline around a full-width
row reads as a modal, not a cursor. Cursor and selection are separate states and must be
distinguishable when both apply.

### 6.7 Number formatting

One helper, `src/lib/format.ts`, and one `<Figure>` component. No model output may pass
through either.

| Kind | Rule | Example |
|---|---|---|
| Count | `Intl.NumberFormat('en-IN')` | `12,45,678` |
| Money < ₹1,00,000 | `₹` + en-IN grouped, no decimals | `₹84,500` |
| Money ₹1L – <₹1Cr | `₹` + value ÷ 1e5, 2dp trimmed, unit `L` | `₹12.46L` |
| Money ≥ ₹1Cr | `₹` + value ÷ 1e7, 2dp trimmed, unit `Cr` | `₹1.24Cr` |
| Money in an export, invoice, or anything an accountant reconciles | **full digits, 2dp, no abbreviation** | `₹1,24,50,000.00` |
| Zero, in a column | en dash, `--text-muted` | `–` |
| Zero, in prose | the word | `no leads` |
| Null / not captured | en dash, `--text-muted`, `aria-label="not captured"` | `–` |
| Score | integer, `figure-md`, tabular, right | `74` |
| Percent | 0dp below 10%, else 0dp; unit `%` at 0.62em | `34%` |
| Quantity | value + UQC at 0.62em; **a quantity with no unit is never coerced** — render the raw phrase in quotes and flag for confirmation | `40 nos` / `"fifty"` ⚑ |
| Relative time | `just now`, `5m`, `2h`, `yesterday`, `4d`, then `12 Mar` | |
| Absolute time | IST always, `12 Mar 2026, 14:30`, `mono` | |
| Phone | `mono`, `+91 98200 12345` | |
| GSTIN / UTR / IDs | `mono`, uppercase, grouped 2-5-4-1-1 for GSTIN | `27AAAAA0000A1Z5` |

Rounding is **half-up, applied once, at render**. Never round a stored value. Every
abbreviated figure carries `title` with the exact number, so a hover always yields the
audit-grade value.

### 6.8 Live data and the scanning contract

**Nothing moves under the cursor.** New records arriving from the capture queue do **not**
insert or re-sort. A sticky pill appears at the top of the table viewport:

```
3 new leads — show
```

`role="status" aria-live="polite"`. The user decides when the list changes. The same rule
governs a re-sort after a background update and any live count refresh. `use-lead-feed.ts`
currently applies arrivals directly; it must buffer them and expose `pendingCount` +
`flush()`.

**Why:** an operational table that shifts a row out from under a click is the fastest way to
lose a manager's trust, and handling it correctly is one of the strongest taste signals in
the category.

---

## 7. Motion

Add to `tailwind.config.ts` under `theme.extend.transitionTimingFunction`:

| Token | Curve | Use |
|---|---|---|
| `out` | `cubic-bezier(0.16, 1, 0.3, 1)` | anything entering or settling: popover, sheet, ledger line, revert |
| `in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | anything moving between two states: chip switch, disclosure |
| `land` | `linear(0, 0.402 7.4%, 0.912 18.5%, 1.045, 1.088 32.6%, 1.03, 0.999 55.6%, 1)` | things that *land*: popovers and the status ledger only |

| Interaction | In | Out | Curve | Properties |
|---|---|---|---|---|
| Row / control hover | **0ms** | **120ms** | `out` | `background-color`, `color` |
| State change (chip, toggle, stage) | 140ms | 140ms | `in-out` | `background-color`, `color` |
| Optimistic pending edge → confirmed | — | 140ms | `out` | `opacity` of the inset shadow |
| Failure flash → revert | 1 frame | 240ms | `out` | `background-color` |
| Popover / menu | 160ms | 100ms | `land` in, `out` out | `opacity` 0→1, `translateY(-4px)→0`, `scale(0.98)→1`, origin = trigger |
| Sheet / drawer | 240ms | 180ms | `out` | `transform` |
| Ledger line insert | 180ms | — | `land` | `opacity`, `translateY(6px)→0` |
| Skeleton → content | 120ms | — | `out` | `opacity` only, no shimmer sweep |
| Route change | **0ms** | — | — | none |

Rules:

- **Animate only `transform`, `opacity`, `background-color`, `color`.** Never `top`, `left`,
  `width`, `height`.
- **Never animate a route change.** In an operational tool a page transition is latency the
  user did not ask for.
- **Hover is asymmetric on purpose.** 0ms in makes the pointer feel connected; 120ms out
  leaves a soft trail across a table instead of a strobe.
- No entrance stagger on lists. Ever.
- `prefers-reduced-motion: reduce` keeps `opacity` transitions and drops `transform`. The
  existing blanket `transition-duration: 0.01ms !important` is too blunt — it also kills the
  confirm/revert feedback, which is information, not decoration. Replace it with an explicit
  reduced-motion block that keeps opacity and colour at 100ms and zeroes transform.

---

## 8. The interaction contract

Built on Shneiderman's eight golden rules and Nielsen's ten heuristics, but organised the
way they actually bind here: **user in control** and **feedback**. Each mechanic below is
testable.

### 8.1 User in control (Shneiderman 6, 7; Nielsen 3, 5)

| Mechanic | Contract |
|---|---|
| **Optimistic by default** | Every mutation applies to the UI immediately and writes a ledger line. The user is never made to wait for a round trip to see their own action. |
| **Undo for everything reversible** | 6s live window per ledger line, independent per action, plus `u`. The API must expose an idempotent inverse for every mutation type; if it cannot, the action is not optimistic and must state why. |
| **Confirmation only for the irreversible** | A dialog on a reversible action taxes every click to protect against the rare accident. Dialogs are permitted for exactly three things: sending an outbound message, deleting an org-level object, and erasing evidence under a data-subject request. |
| **Buttons name their effect** | `Send to Rakesh on WhatsApp`, never `Confirm`. The irreversibility is stated in the sheet body: *"A sent WhatsApp message cannot be recalled."* |
| **No hard delete** | Archive with a restore view. The product's thesis is immutable evidence; a delete button contradicts it. |
| **Nothing moves under the pointer** | §6.8. Arrivals announce; the user flushes. |
| **Escape always works** | `Esc` unwinds one layer at a time and never loses typed input. A closed sheet restores focus to its trigger. |
| **Drafts survive** | Any in-progress edit or draft message persists to IndexedDB on every keystroke (debounced 400ms) and is restored by record id after a reload or a crash. |
| **The user can always see the filter** | Any list that is filtered — including by an AI-interpreted question — shows the active filters as removable chips. A result set with an invisible filter is a lie. |

### 8.2 Feedback (Shneiderman 1, 3; Nielsen 1)

| Mechanic | Contract |
|---|---|
| **Progress has shape** | Skeletons match the geometry of the content they replace (`LeadSkeleton` already does this — extend the pattern). **No indeterminate spinner where the stages are known.** |
| **Determinate pipeline** | Capture processing renders its named stages, ticking as each completes: `Read card ✓ · Transcribed ✓ · Reading notes… · Classifying`. The worker already sequences these and discards the state; persist a `stage` field and render it. A failed stage names itself and offers Retry **on that stage alone**. |
| **In-flight cell state** | A 2px accent left edge on the cell, fading over 140ms on server confirm. **Never a spinner inside a table cell.** |
| **Failure is loud once, then quiet** | One-frame flash, revert, ledger line turns `--danger` with inline Retry. No modal. |
| **Anything over ~1s announces its shape first** | State the expected work before starting, not after: *"Reading 42 cards. About 40 seconds."* |
| **Sound and haptics are additive** | Collect Mode confirms through three channels (visual, vibration, sound). Reduced-motion removes the visual animation only — never compensate by removing vibration or sound. |

### 8.3 Errors (Nielsen 9)

Every error message answers three questions in this order, in plain business language:
**what happened · whether the data is safe · what to do next.** Never blame the user for a
model or network failure. Surface the server's own message — the login screen once said
"Session expired, sign in again" when the password was simply wrong, and the server had
answered `Invalid credentials` correctly.

Five distinguishable classes, never collapsed into one:

| Class | HTTP | Copy pattern | Example |
|---|---|---|---|
| Unreachable | network | "Couldn't reach the server. Your changes are saved on this device and will send when you're back online. Nothing is lost." | offline capture |
| Unauthenticated | 401 | "You've been signed out. Your unsent work is saved on this device. Sign in to send it." | expired session |
| Forbidden | 403 | "You don't have permission to change this. Ask <role> to do it, or ask an owner for access." | collector editing stage |
| Not found | 404 | "This lead no longer exists — it may have been merged or archived. Open the archive to check." | merged record |
| Invalid | 422 | Name the field and the rule: "GSTIN must be 15 characters. This one has 14." | validation |

A disabled module answers **404, not 403** — a 403 tells an unauthorised caller the module
exists.

### 8.4 The AI rules

These four are absolute and each has a mechanical enforcement, not a policy.

1. **Always show the evidence.** No model-derived value renders without a provenance edge
   that opens the raw artefact (§3.1). A value with no locator says so.
2. **Always let the user correct it, and make the correction stick.** Editing an
   AI-extracted field writes `{orgId, field, aiValue, humanValue, sourceEvidenceId, ts}` to
   a `corrections` table; the next extraction for that org injects the most recent N as
   few-shot examples; and a **"Learned from you"** panel lists standing corrections in plain
   language, each individually removable. The field's evidence popover shows its own count:
   *"You've corrected company name 7 times; 4 were the sub-brand rather than the parent."*
   Counts are SQL; only the phrasing is model output. **Without the visible panel, the
   learning is indistinguishable from a black box and users stop correcting after the third
   repeat.**
3. **Never send without approval.** Draft is not permission. Approval is **per message**,
   shows exactly what will go out (recipient, channel, full body), and there is no
   bulk-approve control. A queue of ten drafts requires ten approvals.
4. **Never present inference as fact.** Enforced in code, not in a prompt: build a facts
   bundle as JSON, generate, then extract every numeral from the model's output and assert
   each appears in the bundle (accepting formatted variants: `1840000`, `18,40,000`,
   `18.4L`). Any unmatched numeral **blocks the response**, logs the attempt with the bundle
   hash, and falls back to a deterministic template rendering of the same facts. ~80 lines,
   microseconds, and it converts a promise into a test.

Corollaries: no sparkle icon anywhere; no confidence percentage (use the hatch); AI output
never overwrites raw evidence; an AI answer is a **view, not a paragraph** — the model emits
a validated filter, SQL produces the number and the rows, the filter renders as removable
chips beneath the figure, and removing a chip re-runs the deterministic query.

---

## 9. Every state that must be designed

A screen is not done until all applicable rows below have a designed treatment and a
screenshot. "What it says" is the contract; exact wording may improve, meaning may not.

| State | Treatment | What it says |
|---|---|---|
| First run, no data at all | Illustration-free empty state, one primary action | "No leads yet. Capture your first card." |
| Empty because filtered | Distinct from first-run; shows the active filter chips | "No leads match these filters." + `Clear filters` |
| Loading, first paint | Skeleton with the exact geometry of the content, 6 rows | — (no text) |
| Loading more | Sticky footer row, no layout shift | "Loading more…" |
| Partial / degraded | Content renders; the missing part names itself in place | "Stock figures unavailable — the Tally relay last reported at 06:10." |
| Pipeline processing | Named stage checklist (§8.2) | "Read card ✓ · Transcribed ✓ · Classifying…" |
| Pipeline stage failed | Row keeps its data; the failed stage offers Retry | "Couldn't read the handwriting. The photo and voice note are saved." |
| Optimistic pending | 2px accent cell edge + live ledger line | "Rakesh Sharma → Qualified · Undo" |
| Confirmed | Edge fades 140ms; ledger line greys | timestamp |
| Reverted / failed write | One-frame flash, revert, red ledger line | "Couldn't save the stage. Nothing changed. Retry." |
| Offline, queued | `--warm` state gutter + queue count in the shell | "3 captures waiting to send. They're safe on this device." |
| Syncing | Queue count counts down; no blocking UI | "Sending 2 of 3." |
| Sync conflict | Both versions side by side, user picks; never silent overwrite | "This lead changed on another device while you were offline." |
| Rate limited | Non-modal banner with a countdown | "Too many requests. Trying again in 24s." |
| Unauthenticated | Full-screen sign-in with the unsent-work assurance | §8.3 |
| Forbidden | Inline, in place of the control | §8.3 |
| Not found | Full-pane, with a route to the archive | §8.3 |
| Server error 5xx | Non-modal; the record's local state is preserved | "Something broke on our side. Your work is saved. Try again." |
| Duplicate detected | Side-by-side comparison, merge preserves **both** evidence trails | "This may be the same person as <name>, captured 12 Mar." |
| Low confidence field | Hatch (§3.2) | "low confidence" in the accessible name |
| Missing field | En dash, `--text-muted`, visibly ageing | `aria-label="not captured"` |
| Stale mirrored data | Every Tally/relay figure carries source + as-of, inline | "Tally: 40, as of 06:10 today" |
| Needs review | Row state column + review queue count | "Needs review" |
| Archived | Muted row in the archive view, restore action present | "Archived 3 Apr by Priya. Restore." |
| Long text / Indic script | Truncation with hover popover; never clipping mid-glyph | — |
| 200% zoom | No horizontal body scroll; table scrolls inside its own container | — |
| Print / PDF export | Grain and hover states off; full-digit numbers (§6.7) | — |

---

## 10. Accessibility as a release gate

A slice does not merge without evidence for all of the following. This is a gate, not a
checklist to aspire to.

| Gate | Threshold | How it is evidenced |
|---|---|---|
| Text contrast | ≥ **4.5:1**; metadata ≥ 4.5:1 (no exemption for "secondary") | measured, written beside the token |
| Non-text UI contrast | ≥ **3:1** — focus ring, state gutter, evidence edges, chart strokes, input borders | measured |
| Focus visible | every interactive element; one `.focus-ring` utility, `outline` not `ring` so an ancestor `overflow-hidden` cannot clip it | keyboard walkthrough recording |
| Keyboard path | every task completable without a mouse, including inline edit, selection, approval and undo | walkthrough recording |
| Hit targets | Desk ≥ **24×24px** with ≥ 8px spacing; Collect ≥ **64×64px** | measured |
| Semantics | `<table>` with `scope`, `aria-sort`; dialogs trap focus and restore it; the ledger is `role="log" aria-live="polite"`; the arrivals pill is `role="status"` | axe run |
| Colour never alone | every status has text or an icon | review |
| Zoom | 200% at 1280px wide: no horizontal **body** scroll; wide content scrolls in its own `overflow-x: auto` container | screenshot |
| Reduced motion | `prefers-reduced-motion` keeps opacity feedback, drops transform | screenshot + code |
| Viewport matrix | screenshots at **390 / 768 / 1024 / 1440** | attached to the PR |
| State matrix | screenshots of every applicable row in §9 | attached to the PR |
| Automated | axe-core: **zero** critical or serious violations | CI output |
| Console | real Chrome/Edge run: no errors, no failed requests | attached |

`.figure` sets `letter-spacing`; confirm at 200% zoom that no figure collides with its unit.
Tabular figures plus negative tracking is the combination that breaks first.

---

## 11. Collect Mode and Desk Mode must not converge

They are two products sharing a database. The only decision they share is the viewport lock
in `layout.tsx` (`maximumScale: 1`), because a stray pinch-zoom mid-capture puts the SAVE
button off screen while a visitor stands waiting.

| Dimension | Collect Mode | Desk Mode | Why |
|---|---|---|---|
| User | collector, standing, one hand, glare, 40 seconds, a visitor waiting | manager, seated, two hands, keyboard, an hour | opposite constraints |
| Minimum target | **64×64px** (`.tap-target`) | 24×24px | thumb vs pointer |
| Density | one action per screen | 32–40px rows, 9 columns | one decision vs comparison |
| Typography | `title` 22–28px, body 16px minimum | 13px table, 12px meta | glare and arm's length |
| Colour | maximum contrast, `--text` on `--surface`, no muted text for anything load-bearing | full three-tier ink ramp | sunlight |
| Motion | confirmation only, 3 channels (visual + vibration + sound) | full motion vocabulary | noise |
| Keyboard | none | full map (§6.6) | no keyboard exists |
| Network assumption | **offline is normal**; queue is visible, plain-language, non-technical | online is normal; offline is a stated degraded state | exhibition halls |
| Density control | **none** — the operator cannot change it | three modes, persisted | a wrong setting mid-exhibition is unrecoverable |
| Grain | **yes**, same 1.8% (it costs nothing and keeps one product identity) | yes | identity |
| Evidence edge | **no** — Collect Mode creates evidence, it does not review it | yes, everywhere | a rail on a capture screen is noise |
| Status ledger | **no** — one inline confirmation, then the next capture | yes | the operator must not read a log |
| Radius | camera control 24px | container 8px, control 6px | a thumb target reads as a button at 24px |

**The failure mode this prevents:** a designer with the Desk Mode tokens open "harmonises"
Collect Mode's 64px targets down to 40px and its 16px body to 13px, and the next exhibition
produces half the captures. **Do not import Desk Mode density into Collect Mode.** The
retune already touched Collect Mode once (control radius 12 → 8, inherited from the shared
token) and that is the maximum acceptable bleed.

---

## Appendix A — mechanical token diff

`src/app/layout.tsx`

```diff
-family=Newsreader:opsz,wght@6..72,400;6..72,500&family=IBM+Plex+Sans:wght@400;500;600
+family=Newsreader:opsz,wght@6..72,400;6..72,500&family=Instrument+Sans:wght@400;500;600&family=Spline+Sans+Mono:wght@400;500
```

`src/app/globals.css`

```diff
---font-ui: 'IBM Plex Sans', ui-sans-serif, system-ui, ...;
+--font-ui: 'Instrument Sans', ui-sans-serif, system-ui, ...;
+--font-mono: 'Spline Sans Mono', ui-monospace, Consolas, monospace;
+--evidence-photo: var(--accent);  --evidence-voice: var(--warm);
+--evidence-msg: var(--success);   --evidence-call: var(--cold);
+--grain-opacity: 0.018;

 .figure {
-  letter-spacing: -0.015em;
+  letter-spacing: -0.008em;
 }
-.figure-md { font-size: 19px; line-height: 1.1; font-weight: 500; }
-.figure-lg { font-size: 26px; line-height: 1;   font-weight: 500; }
-.figure-xl { font-size: 36px; line-height: 1;   font-weight: 500; }
+.figure-sm   { font-size: 14px; line-height: 18px; font-weight: 500;
+               font-variant-numeric: proportional-nums lining-nums; }
+.figure-md   { font-size: 18px; line-height: 20px; font-weight: 500;
+               font-variation-settings: 'opsz' 14; letter-spacing: -0.004em; }
+.figure-lg   { font-size: 26px; line-height: 26px; font-weight: 400;
+               font-variation-settings: 'opsz' 16; letter-spacing: -0.006em; }
+.figure-hero { font-size: 44px; line-height: 44px; font-weight: 400;
+               font-variation-settings: 'opsz' 20; letter-spacing: -0.008em; }
+/* .figure-xl retired — migrate call sites to .figure-hero (one per screen) or .figure-lg */
```

Plus: `body::before` grain layer; `.rule-bleed`; `.is-low-confidence`; `.evidence-edge-*`;
a reduced-motion block that keeps opacity/colour at 100ms and zeroes transform.

`tailwind.config.ts`

```diff
+transitionTimingFunction: {
+  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
+  'in-out': 'cubic-bezier(0.65, 0, 0.35, 1)',
+  land: 'linear(0, 0.402 7.4%, 0.912 18.5%, 1.045, 1.088 32.6%, 1.03, 0.999 55.6%, 1)',
+},
 fontFamily: { sans: 'var(--font-ui)', figure: 'var(--font-figure)',
+              mono: 'var(--font-mono)' },
 fontSize: {  /* per §4.1; `label` retired, `overline` tracking 0.14em → 0.09em */ },
+transitionDuration: { hover: '120ms', state: '140ms', pop: '160ms',
+                      sheet: '240ms', screen: '250ms' },
```

**Remember L-012:** figure sizes stay CSS utilities. Any class beginning `text-` enters
tailwind-merge's colour conflict group and will be silently dropped.

## Appendix B — implementation order

Each step is independently shippable, reviewable and reversible. Do not big-bang.

1. **Tokens** (30 min): §4 fonts, §5 new variables, §7 easing, grain, reduced-motion block.
   Nothing else changes. Screenshot before/after at 1440.
2. **Hierarchy surgery** on the dashboard: one hero figure, five chips, the full-bleed rule,
   the workspace grid. Review with the client **before** multiplying the pattern.
3. **Table rebuild**: fixed rows, alignment, gutter, sticky-header shadow, density modes,
   keyboard cursor, inline edit.
4. **Status ledger + optimistic contract**, including the idempotent inverse per mutation.
   Delete every toast in the same commit.
5. **Arrivals pill** (`use-lead-feed.ts` buffering).
6. **Evidence edge + confidence hatch** — requires the extraction pipeline to persist
   locators first. Schema before UI.
7. **`<Figure>` + `formatIN()`** applied everywhere a number renders. Grep for
   `toLocaleString` and raw `{number}` interpolation.
8. **Corrections table + "Learned from you"** panel.
9. Migrate the remaining legacy screens (workspace, review, Ask, day report, team,
   settings) screen by screen, not in a sweep.
10. Accessibility gate (§10) on each slice, not once at the end.

## Appendix C — the review question

Before merging any screen, answer in one line each:

1. What is the single dominant element, and is its size ratio to body text ≥ 3:1?
2. Does anything break the container grid, and is it the one sanctioned full-bleed rule?
3. Can every row of §9 that applies be reached and screenshotted?
4. Does every number on the screen come from a query, and can a reader click through to it?
5. Does every AI value open its evidence?
6. Is there a toast? (There must not be.)
7. Is there a spinner where the stages are known? (There must not be.)
8. Did you write an adjective without a number next to it? Delete it.
