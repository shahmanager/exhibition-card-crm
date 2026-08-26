/**
 * Maps the CSS variables in src/app/globals.css onto Tailwind. Change tokens only as
 * one coordinated design-system slice documented in docs/SPEC_DESIGN.md.
 *
 * The `<alpha-value>` form is what lets `bg-hot/12` work, which is how every status
 * tint is built (a 12% wash behind full-opacity text — a solid saturated block shouts,
 * and at 200 rows it makes the list unreadable).
 *
 * `darkMode: 'class'` with no `dark` class anywhere is the mechanism that keeps the
 * product on one reviewed light theme; see the note in globals.css and ADR-005.
 * It is not `'media'` on purpose: `'media'` would re-enable an unreviewed dark theme
 * the moment any `dark:` utility is typed.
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

      /**
       * Type scale. Hierarchy comes from weight, case, line-height and colour — not
       * from inventing a size per screen (SPEC_DESIGN "Typography").
       *
       * `title` and `label` are unchanged on purpose: `title` is Collect Mode's and the
       * sign-in screen's headline, and `label` still carries ~90 legacy call sites.
       * Retuning them here would silently restyle the one surface that must not move
       * during an exhibition. Desk Mode uses `display`/`section`/`meta`/`overline`
       * instead, and the legacy sites migrate slice by slice.
       */
      fontSize: {
        display: ['22px', { lineHeight: '1.25', letterSpacing: '-0.02em', fontWeight: '600' }],
        title: ['28px', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '600' }],
        'card-title': ['16px', { lineHeight: '1.35', letterSpacing: '-0.01em', fontWeight: '600' }],
        section: ['15px', { lineHeight: '1.35', letterSpacing: '-0.005em', fontWeight: '600' }],
        body: ['15px', { lineHeight: '1.55' }],
        'body-sm': ['14px', { lineHeight: '1.45' }],
        meta: ['13px', { lineHeight: '1.4' }],
        label: ['13px', { lineHeight: '1.3', letterSpacing: '0.04em', fontWeight: '500' }],
        /* The only sanctioned uppercase: rare, short, structural metadata. */
        overline: ['11px', { lineHeight: '1.1', letterSpacing: '0.08em', fontWeight: '600' }],
      },

      borderRadius: {
        // Modest radii distinguish container (10) from control (8). The old 16/12 pair
        // read as consumer-app cards; a CRM row is not a card.
        card: '10px',
        control: '8px',
        // Collect Mode's camera button keeps its own generous radius.
        capture: '24px',
      },

      boxShadow: {
        /**
         * `card` is a hairline ring, not a drop shadow. Retuning the token converts
         * every existing `bg-surface shadow-card` panel into a quiet bordered surface
         * without touching 36 call sites, and reverses in one line.
         */
        card: '0 0 0 1px rgb(var(--border))',
        /** Meaningful hover lift — rows and interactive tiles only. */
        lift: '0 0 0 1px rgb(var(--border-strong)), 0 1px 2px rgb(26 25 23 / 0.05)',
        /** Things that genuinely float: menus, sheets, toasts. */
        pop: '0 0 0 1px rgb(var(--border)), 0 12px 28px -10px rgb(26 25 23 / 0.22), 0 4px 8px -4px rgb(26 25 23 / 0.10)',
      },

      transitionDuration: {
        pop: '120ms',
        tap: '150ms',
        screen: '250ms',
      },

      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },

      maxWidth: {
        // Reading-width content is capped; operational tables are not (SPEC_DESIGN
        // "Desk Mode shell"). Capping the whole CRM at 1200px wasted a 1440px laptop.
        prose: '68ch',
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
