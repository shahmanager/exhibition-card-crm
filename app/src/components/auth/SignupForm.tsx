'use client';

/**
 * The signup form.
 *
 * Six fields, two of them optional, and no step-by-step wizard. A wizard is the right
 * shape when later steps depend on earlier answers; here nothing does, and splitting six
 * fields across four screens only adds three chances to abandon.
 *
 * What is deliberately absent:
 *   - A plan picker. Nothing in the product is metered yet, so a plan chosen here would
 *     be a promise the code cannot keep.
 *   - "Confirm password". It catches a typo that a browser password manager already
 *     prevents and that a reset flow already recovers from.
 *   - Any question about integrations. The whole premise of this screen is that you sign
 *     up now and connect your systems later, from Settings, at your own pace.
 *
 * Errors show the server's own message, never a generic one — the failure this codebase
 * has already paid for (docs/LEARNING_LOG.md).
 */

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/signup';

const FIELD =
  'mt-2 h-12 w-full rounded-control bg-surface-2 px-4 text-body text-text outline-none placeholder:text-text-muted focus:ring-2 focus:ring-accent';

export function SignupForm() {
  const [form, setForm] = useState({
    orgName: '',
    fullName: '',
    email: '',
    password: '',
    city: '',
    sells: '',
    accessCode: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(data?.message ?? `Could not create the workspace (${res.status}).`);
        return;
      }

      // A document navigation, not a router push: the session cookie was just set and
      // the App Router would otherwise reuse its pre-signup view of who you are.
      window.location.replace('/dashboard');
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8">
          <p className="text-label uppercase text-text-muted">CardDesk</p>
          <h1 className="mt-2 font-figure text-display text-text">Create your workspace</h1>
          <p className="mt-2 max-w-prose text-body text-text-muted">
            Takes a minute. Connect Tally, WhatsApp and your call recordings afterwards,
            whenever your team is ready — nothing here waits on them.
          </p>
        </div>

        <form onSubmit={submit} className="rounded-card bg-surface p-6 shadow-card">
          <Field label="Business name" hint="As your customers know it">
            <input type="text" value={form.orgName} onChange={set('orgName')} required autoFocus
              autoComplete="organization" className={FIELD} />
          </Field>

          <Field label="Your name">
            <input type="text" value={form.fullName} onChange={set('fullName')} required
              autoComplete="name" autoCapitalize="words" className={FIELD} />
          </Field>

          <Field label="Email" hint="This is how you sign in">
            <input type="email" value={form.email} onChange={set('email')} required
              autoComplete="email" inputMode="email" className={FIELD} />
          </Field>

          <Field label="Password" hint={`At least ${MIN_PASSWORD_LENGTH} characters`}>
            <input type="password" value={form.password} onChange={set('password')} required
              minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={FIELD} />
          </Field>

          <Field label="City" hint="Optional">
            <input type="text" value={form.city} onChange={set('city')}
              autoComplete="address-level2" className={FIELD} />
          </Field>

          <Field label="What do you sell?" hint="Optional — in your own words">
            <input type="text" value={form.sells} onChange={set('sells')}
              placeholder="Batch coding printers and ink cartridges" className={FIELD} />
          </Field>

          <Field label="Access code" hint="From your CardDesk contact">
            <input type="text" value={form.accessCode} onChange={set('accessCode')} required
              autoComplete="off" spellCheck={false} className={FIELD} />
          </Field>

          {error && (
            <p role="alert" className="mt-4 rounded-control bg-danger/12 px-4 py-3 text-body text-danger">
              {error}
            </p>
          )}

          <Button type="submit" disabled={busy} className="mt-6 h-12 w-full">
            {busy ? 'Creating…' : 'Create workspace'}
          </Button>
        </form>

        <p className="mt-6 text-center text-body-sm text-text-muted">
          Already have a workspace?{' '}
          <a href="/login" className="focus-ring rounded-control text-accent underline-offset-2 hover:underline">
            Sign in
          </a>
        </p>
      </div>
    </main>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mt-4 block first:mt-0">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-label uppercase text-text-muted">{label}</span>
        {hint && <span className="text-meta text-text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
