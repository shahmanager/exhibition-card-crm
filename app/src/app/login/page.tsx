'use client';

/**
 * Sign-in. One screen, two fields, both roles.
 *
 * Replaces the PIN-keypad screen. That screen asked a booth worker to type an
 * organisation name and then tap a keypad — typing on the one screen whose premise was
 * "no typing", and a keypad that only worked for accounts a manager had pre-created.
 *
 * Now: name, password, done. The account is created on first sign-in. A manager signs
 * in on the same screen with their own name and password; the server decides the role,
 * the form does not.
 *
 * Deliberately NOT here:
 *   - a role selector. A worker should not have to know what role they are, and a
 *     selector on a login screen is a question with a wrong answer.
 *   - "remember me". Sessions already last 90 days for collectors (D-note in
 *     session.ts): logging a worker out mid-exhibition loses leads.
 */

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { clearCardDeskBrowserState } from '@/lib/auth/login-browser-state';
import { loginDestination } from '@/lib/auth/login-navigation';

/**
 * `useSearchParams` opts a component out of static prerendering, and Next 15 fails the
 * build unless it sits inside a Suspense boundary. Wrapping here keeps the page static
 * up to the form, which matters: this is the first screen on a hall network.
 */
export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-bg" />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const params = useSearchParams();

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        // Show what the server actually said. A generic "sign-in failed" here is the
        // bug this project has already paid for — see docs/AGENT_RULES.md rule 4.
        setError(data?.message ?? `Sign-in failed (${res.status}).`);
        return;
      }

      const next = params.get('next');
      const role = data?.role ?? data?.user?.role;
      const verified = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!verified.ok) {
        setError('Signed in, but the browser did not save the session. Allow cookies for this site and try again.');
        return;
      }

      await clearCardDeskBrowserState({
        serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
        cacheStorage: 'caches' in window ? window.caches : undefined,
      });
      // A document navigation forces the next request to carry the new cookie. The
      // App Router can otherwise reuse the pre-login middleware redirect and leave a
      // successfully authenticated user looking at this form.
      window.location.replace(loginDestination(next, role === 'manager' ? 'manager' : 'collector'));
    } catch {
      // fetch() only rejects on a network-level failure, so this really is "no
      // connection" rather than a rejected login. Say that, not "something went wrong".
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-label uppercase text-text-muted">CardDesk</p>
          <h1 className="mt-2 text-title text-text">Sign in</h1>
          <p className="mt-1 text-body text-text-muted">
            Enter your name and the booth password
          </p>
        </div>

        <form onSubmit={submit} className="rounded-card bg-surface p-6 shadow-card">
          <label className="block">
            <span className="text-label uppercase text-text-muted">Your name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              autoCapitalize="words"
              autoFocus
              required
              className="mt-2 h-12 w-full rounded-control bg-surface-2 px-4 text-body text-text
                         outline-none placeholder:text-text-muted
                         focus:ring-2 focus:ring-accent"
            />
          </label>

          <label className="mt-4 block">
            <span className="text-label uppercase text-text-muted">Password</span>
            <input
              type="password"
              inputMode="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="mt-2 h-12 w-full rounded-control bg-surface-2 px-4 text-body text-text
                         outline-none placeholder:text-text-muted
                         focus:ring-2 focus:ring-accent"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-control bg-danger/12 px-4 py-3 text-body text-danger"
            >
              {error}
            </p>
          )}

          <Button type="submit" disabled={busy} className="mt-6 h-12 w-full">
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-label uppercase text-text-muted">
          Ask your manager for the booth password
        </p>
      </div>
    </main>
  );
}
