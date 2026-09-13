/**
 * Maps the CSS variables in src/app/globals.css onto Tailwind. Change tokens only as
 * one coordinated design-system slice documented in docs/SPEC_DESIGN.md.
 *
 * Direction: LEDGER (see the header of globals.css). Two families carry the product —
 * Newsreader for display text and every figure, IBM Plex Sans for the UI. Both are
 * referenced through `--font-figure` / `--font-ui` so a family name appears in exactly
 * one file.
 *
 * The `<alpha-value>` form is what lets `bg-hot/12` work, which is how every status
 * tint is built (a 12% wash behind full-opacity text — a solid saturated block shouts,
 * and at 200 rows it makes the list unreadable).
 *
 * `darkMode: 'class'` with no `dark` class anywhere keeps the product on one reviewed
 * light theme; see ADR-005. It is not `'media'` on purpose: `'media'` would re-enable
 * an unreviewed dark theme the moment any `dark:` utility is typed.
 */

import type { Config } from 'tailwindcss';

const rgb = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: rgb('--bg'),
        surface: rgb('--surface'),
        'surface-2': rgb('--surface-2'),
        'surface-3': rgb('--surface-3'),
        border: rgb('--border'),
        'border-strong': rgb('--border-strong'),
        text: rgb('--text'),
        'text-secondary': rgb('--text-secondary'),
        'text-muted': rgb('--text-muted'),
        accent: rgb('--accent'),
        'accent-fg': rgb('--accent-fg'),
        'accent-soft': rgb('--accent-soft'),
        hot: rgb('--hot'),
        warm: rgb('--warm'),
        cold: rgb('--cold'),
        success: rgb('--success'),
        danger: rgb('--danger'),
        info: rgb('--info'),
        'row-hover': rgb('--row-hover'),
        'row-selected': rgb('--row-selected'),
      },

      fontFamily: {
        sans: 'var(--font-ui)',
        /** Newsreader. Pair with the `.figure` utility, which also sets tabular figures. */
        figure: 'var(--font-figure)',
      },

      /**
       * Type scale. Hierarchy comes from family, weight, case and line-height — not
       * from inventing a size per screen (SPEC_DESIGN "Typography").
       *
       * The Ledger signature — counts and scores set in Newsreader at display size —
       * lives in globals.css as the `.figure-md/lg/xl` utilities rather than here, so
       * tailwind-merge cannot mistake it for a text colour and drop it (L-012).
       * `title` and `label` are unchanged on purpose —
       * `title` is Collect Mode's and the sign-in screen's headline, and `label` still
       * carries its legacy call sites on the screens later slices will rework.
       */
      fontSize: {
        display: ['30px', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '500' }],
        title: ['28px', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '600' }],
        lede: ['19px', { lineHeight: '1.5', letterSpacing: '-0.012em', fontWeight: '400' }],
        'card-title': ['16px', { lineHeight: '1.35', letterSpacing: '-0.01em', fontWeight: '600' }],
        section: ['14px', { lineHeight: '1.35', letterSpacing: '-0.005em', fontWeight: '600' }],
        body: ['15px', { lineHeight: '1.55' }],
        'body-sm': ['13.5px', { lineHeight: '1.45' }],
        meta: ['12.5px', { lineHeight: '1.4' }],
        label: ['13px', { lineHeight: '1.3', letterSpacing: '0.04em', fontWeight: '500' }],
        /* The only sanctioned uppercase: rare, short, structural metadata. Tracking is
           0.09em, not 0.14em - at 10px that much spacing disintegrates the word into
           separate letters. */
        overline: ['10px', { lineHeight: '1.1', letterSpacing: '0.09em', fontWeight: '600' }],
      },

      borderRadius: {
        // Modest radii distinguish container (8) from control (6). Ledger is a document,
        // and a document's rules are straight — 16/12 read as consumer-app cards.
        card: '8px',
        control: '6px',
        // Collect Mode's camera button keeps its own generous radius.
        capture: '24px',
      },

      boxShadow: {
        /**
         * `card` is a hairline ring. It exists for elements that CANNOT take a real
         * border; a surface that can take one uses `border border-border` instead.
         *
         * Never apply both. A ring shadow and a border round differently against a
         * background, so an element carrying both renders a doubled hairline and
         * inconsistent corners - the near-invisible defect class that reads as "looks
         * basic" without anyone being able to name why.
         */
        card: '0 0 0 1px rgb(var(--border))',
        /** Meaningful hover lift — rows and interactive tiles only. */
        lift: '0 0 0 1px rgb(var(--border-strong)), 0 1px 2px rgb(28 26 23 / 0.05)',
        /** Things that genuinely float: menus, sheets, toasts. */
        pop: '0 0 0 1px rgb(var(--border)), 0 12px 28px -10px rgb(28 26 23 / 0.22), 0 4px 8px -4px rgb(28 26 23 / 0.10)',
      },

      transitionDuration: {
        /* Hover IN is 0ms: the response to a pointer must be instantaneous. Hover OUT
           is `pop`, so a fast sweep across 200 rows leaves a soft trail rather than a
           strobe. Symmetric hover timing on a long table is why fast scanning felt cheap. */
        0: '0ms',
        pop: '120ms',
        tap: '150ms',
        screen: '250ms',
      },

      /* Without these every `transition-*` fell back to Tailwind's unspecified default,
         i.e. Material's symmetric curve. Asymmetric, front-loaded motion reads as
         expensive; symmetric motion reads as generated. */
      transitionTimingFunction: {
        out: 'var(--ease-out)',
        in: 'var(--ease-in)',
      },

      maxWidth: {
        // Reading-width content is capped; operational tables are not (SPEC_DESIGN
        // "Desk Mode shell"). Capping the whole CRM at 1200px wasted a 1440px laptop.
        prose: '62ch',
        desk: '1200px',
        'desk-wide': '1600px',
      },

      gridTemplateColumns: {
        // Lead workspace: main column + evidence rail.
        workspace: 'minmax(0, 1fr) 320px',
      },
    },
  },
  plugins: [],
} satisfies Config;
