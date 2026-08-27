'use client';

/**
 * The one interactive part of the connections list: ask for a connector, pause it,
 * resume it.
 *
 * A client island rather than a client page, so Settings stays a server component and
 * the connector copy is rendered once on the server instead of shipped as props.
 *
 * `router.refresh()` after a successful call rather than optimistic local state: the
 * resolved status depends on facts this component does not have (whether the credential
 * exists in the environment, whether the sync is even built), so guessing it here would
 * show "Connected" to a client who is not. That specific lie is the failure mode the
 * whole status module exists to prevent.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';

type Action = 'REQUEST' | 'PAUSE' | 'RESUME';

export function ConnectionControls({
  kind,
  name,
  status,
}: {
  kind: string;
  name: string;
  status: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: Action) {
    if (busy || pending) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message ?? `Could not update ${name} (${res.status}).`);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  const working = busy || pending;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === 'NOT_CONNECTED' && (
          <Button type="button" size="sm" onClick={() => void act("REQUEST")} disabled={working}>
            {working ? 'Sending…' : `Ask for ${name}`}
          </Button>
        )}
        {(status === 'NEEDS_CREDENTIAL' || status === 'NOT_BUILT' || status === 'CONNECTED' || status === 'ERROR') && (
          <Button type="button" size="sm" variant="secondary" onClick={() => void act("PAUSE")} disabled={working}>
            {working ? 'Working…' : 'Cancel this request'}
          </Button>
        )}
        {status === 'PAUSED' && (
          <Button type="button" size="sm" onClick={() => void act("RESUME")} disabled={working}>
            {working ? 'Working…' : 'Ask again'}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
