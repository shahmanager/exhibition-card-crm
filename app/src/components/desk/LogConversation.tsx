'use client';

/**
 * Logging a call by hand.
 *
 * Exists because the call-recording connector does not, and because it will still be
 * wanted after it does: a salesperson who takes a call on their own phone, away from the
 * recorded handsets, still needs the conversation on the record.
 *
 * Deliberately minimal — number, when, what was said. Every additional required field on
 * a form like this is a reason not to fill it in, and a call logged badly is worth more
 * than a call not logged.
 *
 * The number goes through the same matcher as an automatic ingest, so typing a known
 * customer's number files it on their record immediately, and typing an unknown one puts
 * it in the queue below with the reason. There is no separate "manual" path that could
 * behave differently from the automatic one.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';

const FIELD =
  'mt-1 h-10 w-full rounded-control border border-border bg-surface-2 px-3 text-body-sm text-text outline-none focus:ring-2 focus:ring-accent';

export function LogConversation({
  customers,
}: {
  customers: { id: string; name: string; city: string | null }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [phone, setPhone] = useState('');
  const [when, setWhen] = useState(() => new Date().toISOString().slice(0, 16));
  const [minutes, setMinutes] = useState('');
  const [text, setText] = useState('');

  const working = busy || pending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (working) return;
    setBusy(true);
    setError(null);
    setNote(null);

    try {
      const res = await fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'CALL',
          direction: 'UNKNOWN',
          occurredAt: new Date(when).toISOString(),
          durationSeconds: minutes ? Math.round(Number(minutes) * 60) : null,
          peerValue: phone || null,
          transcript: text || null,
          sourceSystem: 'manual',
          // Unique per logged call. A person clicking twice on a slow connection should
          // create two calls only if they really made two — but a retry of the same
          // submission must not, which is what this key is for.
          externalRef: `manual-${crypto.randomUUID()}`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message ?? `Could not log this call (${res.status}).`);
        return;
      }
      setNote(data?.match?.explanation ?? 'Logged.');
      setPhone('');
      setText('');
      setMinutes('');
      startTransition(() => router.refresh());
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Plus size={15} strokeWidth={1.75} />
        Log a call
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-card border border-border bg-surface px-5 py-4">
      <p className="text-card-title text-text">Log a call</p>
      <p className="mt-1 max-w-prose text-meta text-text-muted">
        The number is matched against your customers the same way an automatic recording
        would be. {customers.length === 0 && 'You have no customers yet, so this will wait in the queue.'}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="text-meta text-text-muted">Their number</span>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="98925 33418" inputMode="tel" className={FIELD} />
        </label>
        <label className="block">
          <span className="text-meta text-text-muted">When</span>
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required className={FIELD} />
        </label>
        <label className="block">
          <span className="text-meta text-text-muted">Minutes</span>
          <input type="number" min="0" step="1" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={FIELD} />
        </label>
      </div>

      <label className="mt-3 block">
        <span className="text-meta text-text-muted">What was said</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="They asked about 2510 cartridges, wanted a price for 10 boxes, said they will confirm on Monday."
          className="mt-1 w-full rounded-control border border-border bg-surface-2 px-3 py-2 text-body-sm text-text outline-none focus:ring-2 focus:ring-accent"
        />
      </label>

      {note && <p className="mt-3 text-body-sm text-success">{note}</p>}
      {error && <p role="alert" className="mt-3 text-body-sm text-danger">{error}</p>}

      <div className="mt-3 flex items-center gap-2">
        <Button type="submit" size="sm" disabled={working}>
          {working ? 'Saving…' : 'Save call'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={working}>
          Close
        </Button>
      </div>
    </form>
  );
}
