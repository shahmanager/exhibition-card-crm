'use client';

import { useEffect, useState } from 'react';
import { Check, GitMerge, Image as ImageIcon, RotateCcw } from 'lucide-react';
import type { Lead, LeadSummary } from '@/types';
import { Button } from '@/components/ui/button';
import { FigureText } from '@/components/ui/figure';
import { count } from '@/lib/number';

function name(lead: Lead | LeadSummary) { return ('extraction' in lead ? lead.extraction?.fullName : lead.fullName) || 'Unnamed lead'; }

export function ReviewClient() {
  const [queue, setQueue] = useState<LeadSummary[]>([]);
  const [current, setCurrent] = useState<Lead | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    try { const response = await fetch('/api/leads?needsReview=true&limit=100'); const data = await response.json(); setQueue(data.items ?? []); setIndex(0); }
    catch { setMessage('Could not load the review queue.'); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { const lead = queue[index]; if (!lead) { setCurrent(null); return; } void fetch(`/api/leads/${lead.id}`).then((response) => response.ok ? response.json() : null).then(setCurrent).catch(() => setMessage('Could not open this lead.')); }, [queue, index]);

  async function advance() { if (!current) return; await fetch(`/api/leads/${current.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ verified: true }) }); setIndex((value) => value + 1); }
  async function saveField(field: 'fullName' | 'companyName' | 'city', value: string) { if (!current?.extraction) return; const extraction = { ...current.extraction, [field]: value || null, fieldConfidence: { ...current.extraction.fieldConfidence, [field]: 'HIGH' as const } }; const response = await fetch(`/api/leads/${current.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ extraction }) }); if (response.ok) setCurrent((lead) => lead ? { ...lead, extraction } : lead); }
  async function merge(otherId: string) { if (!current) return; const response = await fetch(`/api/leads/${current.id}/merge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intoLeadId: otherId }) }); if (response.ok) { setMessage('Duplicate merged.'); setQueue((items) => items.filter((item) => item.id !== current.id)); } }

  if (loading) return <div className="rounded-card border border-border bg-surface p-8 text-body text-text-muted animate-pulse">Loading the review queue…</div>;
  if (!current) return <div className="space-y-4"><h1 className="font-figure text-display text-text">Review queue</h1><div className="rounded-card border border-border bg-surface p-8"><p className="text-body text-text">You’re all caught up.</p><p className="mt-2 text-body text-text-muted">New uncertain or duplicate cards will appear here.</p><Button className="mt-5" onClick={() => void load()}><RotateCcw size={18} /> Refresh queue</Button></div></div>;
  const uncertain = current.extraction?.fieldConfidence ?? {};
  const duplicate = current.duplicateOfLeadId ? queue.find((lead) => lead.id === current.duplicateOfLeadId) : null;
  return <div className="space-y-6"><header className="flex items-end justify-between gap-6"><div><h1 className="font-figure text-display text-text">Review lead</h1><div className="mt-2 flex items-baseline gap-2"><FigureText figure={count(queue.length - index)} size="hero" /><p className="text-meta text-text-muted">of {queue.length} waiting</p></div></div><span className="rounded-lg bg-warm/10 px-3 py-2 text-meta text-warm">Needs attention</span></header>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><section className="rounded-card border border-border bg-surface p-4"><div className="flex min-h-48 items-center justify-center rounded-control bg-surface-2 overflow-hidden">{current.assets?.find((asset) => asset.kind === 'CARD_IMAGE' && 'signedUrl' in asset) ? <img src={(current.assets.find((asset) => asset.kind === 'CARD_IMAGE') as any).signedUrl} alt="Captured visiting card" className="max-h-72 w-full object-contain" /> : <ImageIcon size={40} className="text-text-muted" />}</div><div className="mt-4"><p className="text-card-title text-text">{name(current)}</p><p className="text-body text-text-muted">Captured by {current.capturedByName}</p></div></section>
      <section className="space-y-3">{(['fullName', 'companyName', 'city'] as const).map((field) => <label key={field} className={`block rounded-card border border-border bg-surface p-4 ${uncertain[field] === 'LOW' ? 'ring-2 ring-warm/30 bg-warm/5' : ''}`}><span className="text-meta text-text-muted">{field === 'fullName' ? 'Name' : field === 'companyName' ? 'Company' : 'City'} {uncertain[field] === 'LOW' && <em className="ml-2 not-italic text-warm">Check this</em>}</span><input defaultValue={current.extraction?.[field] ?? ''} onBlur={(event) => void saveField(field, event.target.value)} className="mt-2 h-12 w-full rounded-control bg-surface-2 px-3 text-body text-text focus-ring" /></label>)}<Button className="w-full" variant="success" onClick={() => void advance()}><Check size={18} /> Looks good — next</Button></section></div>
    {duplicate && <div className="rounded-card bg-warm/10 p-5"><p className="text-card-title text-text">Possible duplicate</p><p className="mt-1 text-body text-text">{name(duplicate)} may already be saved. Compare both cards before deciding.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-control bg-surface p-3"><p className="text-meta text-text-muted">This card</p><p className="mt-1 text-body text-text">{name(current)}</p><p className="text-body text-text-muted">Captured by {current.capturedByName}</p></div><div className="rounded-control bg-surface p-3"><p className="text-meta text-text-muted">Already saved</p><p className="mt-1 text-body text-text">{name(duplicate)}</p><p className="text-body text-text-muted">Captured by {duplicate.capturedByName}</p></div></div><div className="mt-4 flex gap-3"><Button size="sm" variant="primary" onClick={() => void merge(duplicate.id)}><GitMerge size={16} /> Merge into existing</Button><Button size="sm" variant="secondary" onClick={() => void advance()}>Keep both</Button></div></div>}
    {message && <p role="status" className="text-body text-text-muted">{message}</p>}
  </div>;
}
