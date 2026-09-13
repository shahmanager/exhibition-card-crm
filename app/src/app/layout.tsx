/**
 * Root layout. Owns the font, the theme colour and the viewport.
 *
 * `maximumScale` and `userScalable` matter here: Collect Mode is a fixed one-screen
 * surface used one-handed, and a stray pinch-zoom mid-capture puts the SAVE button off
 * screen while a visitor stands waiting. Desk Mode is a normal scrolling page and is
 * unaffected. This is the one place the two modes share a decision, which is why it is
 * commented rather than left to be rediscovered.
 */

import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CardDesk',
  description: 'Capture exhibition leads from a visiting card and one spoken line.',
  manifest: '/manifest.json',
  icons: { icon: '/icons/icon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  // One reviewed light theme (globals.css / ADR-0003), so one theme colour. The old
  // pair advertised a dark theme the product no longer ships, which is how a phone
  // ended up painting a black status bar above a white capture screen.
  themeColor: '#F7F6F3',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/*
          Two families, one request. Newsreader carries display text and every figure;
          Instrument Sans carries the UI. Newsreader is requested with its optical-size
          axis because globals.css pins `opsz` to 20 rather than letting the browser map
          it to the rendered size, which thins the hairlines exactly where a figure is
          meant to dominate.

          Google Fonts is the only font host the CSP admits (next.config.ts). Both
          families have a real fallback stack in globals.css, so a blocked request
          degrades to Georgia and system sans rather than to Times and Arial.
        */}
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,600&family=Instrument+Sans:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans text-body">{children}</body>
    </html>
  );
}
