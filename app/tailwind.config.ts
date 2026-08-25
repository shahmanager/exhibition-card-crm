/**
 * FROZEN (docs/AGENT_RULES.md rule 2). Maps the CSS variables in globals.css onto
 * Tailwind. Adding a colour or a font size here defeats the purpose of having a design
 * spec — if you need one, that is a handoff/BLOCKED.md entry.
 *
 * The `<alpha-value>` form is what lets `bg-hot/12` work, which is how every
 * temperature pill is built (SPEC_DESIGN: 12% tinted background, full-opacity text).
 */

import type { Config } from 'tailwindcss';

const rgb = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  darkMode: 'media',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: rgb('--bg'),
        surface: rgb('--surface'),
        'surface-2': rgb('--surface-2'),
        border: rgb('--border'),
        text: rgb('--text'),
        'text-muted': rgb('--text-muted'),
        accent: rgb('--accent'),
        'accent-fg': rgb('--accent-fg'),
        hot: rgb('--hot'),
        warm: rgb('--warm'),
        cold: rgb('--cold'),
        success: rgb('--success'),
        danger: rgb('--danger'),
      },
      // Exactly four. SPEC_DESIGN allows no others.
      fontSize: {
        title: ['28px', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '600' }],
        'card-title': ['17px', { lineHeight: '1.4', fontWeight: '600' }],
        body: ['15px', { lineHeight: '1.5' }],
        label: ['13px', { lineHeight: '1.3', letterSpacing: '0.04em', fontWeight: '500' }],
      },
      borderRadius: {
        // Cards 16, controls 12, the Collect Mode camera button 24.
        card: '16px',
        control: '12px',
        capture: '24px',
      },
      boxShadow: {
        // One elevation level in the entire app. Nothing floats above anything else
        // except sheets and toasts.
        card: '0 1px 3px rgb(0 0 0 / 0.06)',
      },
      transitionDuration: {
        tap: '150ms',
        screen: '250ms',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      maxWidth: {
        desk: '1200px',
      },
    },
  },
  plugins: [],
} satisfies Config;
