'use client';

import { useState } from 'react';
import { ArrowUp, MessageCircle, Download } from 'lucide-react';
import type { AskResponse, LeadSummary } from '@/types';
import { LeadCard } from '@/components/desk/LeadCard';
import { Button } from '@/components/ui/button';

const EXAMPLES = ['Who are the hot leads from Pune?', 'Everyone who asked about pricing', 'Which leads want delivery this month?', 'Who should I call first tomorrow and why?'];

export function AskClient() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<AskResponse | null>(null);
  const [matches, setMatches] = useState<LeadSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function ask(value = question) {
    const text = value.trim(); if (!text || loading) return;
    setQuestion(text); setLoading(true); setError('');
    try {
      const response = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to ask right now.');
      setResult(data);
      const leadsResponse = await fetch('/api/leads?limit=100');
      if (leadsResponse.ok) { const leadData = await leadsResponse.json(); const ids = new Set(data.matchedLeadIds); setMatches((leadData.items ?? []).filter((lead: LeadSummary) => ids.has(lead.id))); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to ask right now.'); }
    finally { setLoading(false); }
  }

  return <div className="space-y-8">
    <header className="space-y-2"><p className="text-label text-accent">LEAD INTELLIGENCE</p><h1 className="text-title text-text">Ask your leads</h1><p className="text-body text-text-muted">Ask in plain English. The answer is grounded in your saved cards.</p></header>
    <form onSubmit={(event) => { event.preventDefault(); void ask(); }} className="relative">
      <label htmlFor="lead-question" className="sr-only">Ask about your leads</label>
      <MessageCircle className="absolute left-4 top-4 text-text-muted" size={20} strokeWidth={1.5} />
      <input id="lead-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about your leads…" className="h-12 w-full rounded-control bg-surface pl-12 pr-14 text-body text-text shadow-card outline-none focus-visible:ring-2 focus-visible:ring-accent" />
      <button aria-label="Ask question" type="submit" disabled={!question.trim() || loading} className="absolute right-2 top-2 h-8 w-8 rounded-control bg-accent text-accent-fg flex items-center justify-center disabled:opacity-40"><ArrowUp size={18} /></button>
    </form>
    {!result && <section className="space-y-3"><p className="text-label text-text-muted">TRY ASKING</p><div className="grid gap-3 sm:grid-cols-2">{EXAMPLES.map((example) => <button key={example} onClick={() => void ask(example)} className="rounded-card bg-surface px-4 py-4 text-left text-body text-text shadow-card hover:bg-surface-2 transition-colors duration-tap">{example}<span className="block text-label text-text-muted mt-2">Ask CardDesk</span></button>)}</div></section>}
    {loading && <div className="rounded-card bg-surface p-6 shadow-card animate-pulse text-body text-text-muted">Thinking from the latest saved leads…</div>}
    {error && <div role="alert" className="rounded-card bg-danger/10 p-4 text-body text-danger">{error}</div>}
    {result && !loading && <section className="space-y-6">
      <div className="rounded-card border border-border bg-surface p-6"><p className="whitespace-pre-line text-body leading-relaxed text-text">{result.answer}</p><p className="mt-5 border-t border-border pt-4 text-meta text-text-muted">{result.interpretation}</p></div>
      {/*
        The count comes from SQL over the whole match set, never from the prose above.
        The model only ever sees the first `shownCount` rows, so a total it produced
        would be wrong exactly when it matters most — on the largest questions.
      */}
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-card-title text-text">
          Matching leads <span className="tabular text-text-muted">({result.matchedCount})</span>
        </h2>
        <Button variant="ghost" size="sm" onClick={() => { setResult(null); setMatches([]); }}><Download size={16} /> New question</Button>
      </div>
      {result.shownCount < result.matchedCount && (
        <p className="text-meta text-text-muted">
          The answer above was written from the {result.shownCount} highest-scoring of these{' '}
          {result.matchedCount} leads. Narrow the question to bring the rest into view.
        </p>
      )}
      {matches.length ? <div className="grid gap-3">{matches.map((lead, index) => <LeadCard key={lead.id} lead={lead} style={{ animationDelay: `${Math.min(index, 9) * 30}ms` }} />)}</div> : <p className="text-body text-text-muted">No matching cards were returned.</p>}
    </section>}
  </div>;
}
