# Assignments — who builds what, in what order

Available capacity: **Zed** (full GPT range) · **Antigravity** (Gemini 3.6, Sonnet 4.6) ·
**OpenCode free tier** (Nemotron 3.5 Lightning, Nemotron 3 Ultra, Hy3, Muse Spark 1.2,
Ox Alpha *(unlimited)*, MiMo V2.5, Big Pickle).

## Waves

Run two packages at a time. One person reviewing four parallel agents is how bad code
gets merged unread.

### Wave 1 — unblock everything

| WP | Scope | Tool · model |
|---|---|---|
| WP1 | Auth, data layer, admin API | Zed · GPT-5.6 |
| WP3 | AI pipeline | Antigravity · Gemini 3.6 |

WP1 blocks every other package, so it goes to a model whose behaviour is known rather
than to spare free capacity. WP3 runs alongside because it is independent, and because
its first task — the `ai-smoke.ts` script — answers the open audio question that WP2
needs before wave 2 starts.

### Wave 2 — the two screens

| WP | Scope | Tool · model |
|---|---|---|
| WP2 | Collect Mode, offline, PWA | Zed · GPT-5.6 |
| WP4 | Desk Mode UI | Antigravity · Sonnet 4.6 |

WP2 is the hardest package in the project: hold-to-talk pointer handling, IndexedDB
queue, service worker, and a UX spec that must survive an untrained worker. WP4 carries
the client's first impression, so it goes to the strongest available model on visual
polish.

### Wave 3

| WP | Scope | Tool · model |
|---|---|---|
| WP5 | Ask, review, export, day report | Antigravity · Sonnet 4.6 |

## The free OpenCode models

**Not assigned a work package.** Most of these names are unverified — several read as
stealth aliases and their real capability is unknown. Unknown capability is acceptable
where a bad output is obvious in ten seconds and free to redo; it is not acceptable on
auth, on the offline queue, or on anything the client sees.

Give them self-contained chores instead:

| Chore | Why it suits an unknown model |
|---|---|
| **Seed data** — 60 realistic Indian visiting cards as JSON + matching conversation notes, varied across HOT/WARM/COLD | Pure generation, instantly checkable, and it unblocks WP4 and WP5 testing before real data exists |
| **`.vcf` generator** — pure function, fixed format | ~40 lines against an exact spec |
| **CSV export** (`/api/export`) | Fully specified in SPEC_API; output is trivially verifiable |
| **Offline-queue test fixtures** | Mechanical, and WP2 will review them anyway |

Route results through the integrator like any other package. Same rules apply: stay in
your files, contracts are frozen.

## Bake-off before trusting any of them further

Fifteen minutes, and it replaces guesswork with evidence. Hand three models the **same**
task — the `.vcf` generator is ideal — and compare on: does it compile, does it follow
the spec exactly, did it stay inside its files, did it invent dependencies.

Start with **Ox Alpha**, since "unlimited" makes it the one worth having ranked if it
turns out to be usable. Then Nemotron 3 Ultra and MiMo V2.5.

Record the result here so the next session does not repeat the experiment:

| Model | Task | Compiled | Followed spec | Stayed in scope | Verdict |
|---|---|---|---|---|---|
| Ox Alpha | | | | | |
| Nemotron 3 Ultra | | | | | |
| MiMo V2.5 | | | | | |

## Integration

The integrator (Claude Code, this session) owns WP0, resolves `BLOCKED.md`, merges each
package, and runs end-to-end testing once wave 2 lands. No worker merges its own package.
