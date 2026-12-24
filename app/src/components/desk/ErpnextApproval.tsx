'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

type Props = { leadId: string; revision: number; fullName: string | null; companyName: string | null; phone: string | null; email: string | null; defaultInterest: string | null };
export function ErpnextApproval({ leadId, revision, fullName, companyName, phone, email, defaultInterest }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [interest, setInterest] = useState(defaultInterest ?? '');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const endpoint = `/api/leads/${encodeURIComponent(leadId)}/erpnext-approve`;
  useEffect(() => {
    let active = true;
    // LeadDetail keys this panel by lead and revision, so every revision starts unapproved.
    void fetch(endpoint, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(result => {
        if (!active || !result) return;
        if (result.approved) setMessage('This version is queued for ERPNext.');
        if (result.enabled && result.revision !== revision) setMessage('Refresh to review the latest changes.');
        setEnabled(result.enabled === true && result.revision === revision);
      }).catch(() => { if (active) setMessage('Could not check ERPNext status. Refresh to retry.'); });
    return () => { active = false; };
  }, [endpoint, revision]);
  async function submit() {
    if (busy || !enabled) return;
    setBusy(true);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, interest, note }) });
      setMessage(response.ok ? 'Approved and queued for ERPNext.' : 'Approval failed. Refresh and check this card before retrying.');
      if (response.ok) setEnabled(false);
    } catch {
      setMessage('Connection lost. Refresh to check whether the card was queued.');
    } finally {
      setBusy(false);
    }
  }
  if (!enabled) return message ? <p role="status" className="text-label text-text-muted">{message}</p> : null;
  return <div className="space-y-3 rounded-card border border-accent/20 bg-surface p-4 shadow-card">
    <h2 className="text-card-title text-text">Send to CRM</h2>
    <dl className="grid gap-1 text-label text-text-muted sm:grid-cols-2"><div><dt>Name</dt><dd className="text-text">{fullName || '—'}</dd></div><div><dt>Company</dt><dd className="text-text">{companyName || '—'}</dd></div><div><dt>Phone</dt><dd className="text-text">{phone || '—'}</dd></div><div><dt>Email</dt><dd className="text-text">{email || '—'}</dd></div></dl>
    <label className="block text-label text-text-muted">APPROVED INTEREST<input maxLength={500} value={interest} onChange={(e) => setInterest(e.target.value)} className="mt-2 h-12 w-full rounded-control bg-surface-2 px-3 text-body text-text" /></label>
    <label className="block text-label text-text-muted">APPROVED NOTE<input maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="mt-2 h-12 w-full rounded-control bg-surface-2 px-3 text-body text-text" /></label>
    <p className="text-label text-text-muted">Only these details, event, priority and collector ID go to ERPNext. Photos and voice recordings stay here.</p>
    {message && <p role="status" className="text-label text-danger">{message}</p>}
    <Button disabled={busy} className="w-full" onClick={() => void submit()}>{busy ? 'Queuing…' : 'Approve and send to ERPNext'}</Button>
  </div>;
}
