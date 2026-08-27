'use client';

/**
 * Filing one conversation against a customer.
 *
 * Candidates the matcher proposed come first as one-tap buttons, because in the common
 * ambiguous case — a switchboard shared by two group companies — the right answer is one
 * of two names and choosing it should cost one click. The full customer list is behind a
 * select for everything else.
 *
 * After a successful attach the row leaves the queue, so `router.refresh()` is the whole
 * of the state management. Optimistically removing it locally would be wrong the moment
 * the server disagreed.
 */

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';

interface Candidate {
  partyId: string | null;
  leadId: string | null;
  label: string;
  because: string;
}

export function ResolveConversation({
  id,
  candidates,
  customers,
  hasAudio,
  needsTranscription,
}: {
  id: string;
  candidates: Candidate[];
  customers: { id: string; name: string; city: string | null }[];
  hasAudio: boolean;
  needsTranscription: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [chosen, setChosen] = useState('');

  const working = busy || pending;

  async function attach(partyId: string) {
    if (!partyId || working) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/interactions/${id}/attach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partyId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message ?? `Could not file this conversation (${res.status}).`);
        return;
      }
      setNote(data?.message ?? 'Filed.');
      startTransition(() => router.refresh());
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  async function transcribe() {
    if (working) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/interactions/${id}/transcribe`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        // The server's message names the real cause — storage, quota, audio length.
        setError(data?.message ?? `Transcription failed (${res.status}).`);
        return;
      }
      setNote(data?.transcribed ? 'Transcribed.' : (data?.reason ?? 'Nothing to transcribe.'));
      startTransition(() => router.refresh());
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        {candidates
          .filter((c) => c.partyId)
          .map((candidate) => (
            <Button
              key={candidate.partyId}
              type="button"
              size="sm"
              onClick={() => void attach(candidate.partyId as string)}
              disabled={working}
              title={candidate.because}
            >
              {candidate.label}
            </Button>
          ))}

        <label className="flex items-center gap-2">
          <span className="sr-only">Choose a customer</span>
          <select
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            disabled={working}
            className="focus-ring h-9 max-w-[16rem] rounded-control border border-border bg-surface-2 px-2 text-body-sm text-text"
          >
            <option value="">Choose a customer…</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
                {customer.city ? ` — ${customer.city}` : ''}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" size="sm" variant="secondary" onClick={() => void attach(chosen)} disabled={working || !chosen}>
          {working ? 'Filing…' : 'File it'}
        </Button>

        {hasAudio && needsTranscription && (
          <Button type="button" size="sm" variant="ghost" onClick={() => void transcribe()} disabled={working}>
            {working ? 'Working…' : 'Transcribe'}
          </Button>
        )}
      </div>

      {note && <p className="mt-2 text-body-sm text-success">{note}</p>}
      {error && (
        <p role="alert" className="mt-2 text-body-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
