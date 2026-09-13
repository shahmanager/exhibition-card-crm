'use client';

import { useEffect, useState } from 'react';
import { Printer, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FigureText } from '@/components/ui/figure';
import { countWithZero } from '@/lib/number';

type Row = { id: string; fullName: string | null; companyName: string | null; score: number | null; reason: string; nextAction: string | null };
type Report = { date: string; totalLeads: number; hotList: Row[]; callOrder: Row[]; topInterests: { label: string; count: number }[]; perHour: { hour: string; count: number }[] };

export default function DayReportPage() {
  const [report, setReport] = useState<Report | null>(null);
  useEffect(() => { void fetch('/api/report/day').then((response) => response.ok ? response.json() : null).then(setReport); }, []);
  if (!report) return <div className="rounded-card bg-surface p-8 text-body text-text-muted animate-pulse">Preparing today’s report…</div>;
  return <div className="space-y-8 print:space-y-4"><header className="flex items-start justify-between"><div><h1 className="font-figure text-display text-text">Day report</h1><p className="text-body text-text-muted">{report.date}</p></div><Button className="print:hidden" variant="secondary" onClick={() => window.print()}><Printer size={18} /> Print / screenshot</Button></header>
    <div aria-hidden className="-mx-4 border-b border-border-strong sm:-mx-6" />
    <section className="grid gap-3 sm:grid-cols-3"><Metric label="Total leads" value={report.totalLeads} hero /><Metric label="Hot leads" value={report.hotList.length} /><Metric label="Call suggestions" value={report.callOrder.length} /></section>
    <div className="grid gap-6 lg:grid-cols-2"><ReportList title="Hot list" rows={report.hotList} /><ReportList title="Call first tomorrow" rows={report.callOrder} /></div>
    <div className="grid gap-6 lg:grid-cols-2"><section className="rounded-card border border-border bg-surface p-5"><h2 className="text-card-title text-text">Top interests</h2><div className="mt-4 space-y-3">{report.topInterests.length ? report.topInterests.map((interest) => <div key={interest.label} className="flex justify-between text-body text-text"><span>{interest.label}</span><span className="tabular text-text-muted">{interest.count}</span></div>) : <p className="text-body text-text-muted">No interests have been structured yet.</p>}</div></section><section className="rounded-card border border-border bg-surface p-5"><h2 className="text-card-title text-text">Leads per hour</h2><div className="mt-4 grid grid-cols-6 gap-2 items-end h-32">{report.perHour.filter((hour) => hour.count).map((hour) => <div key={hour.hour} className="text-center"><div className="mx-auto w-full rounded-t bg-accent/70" style={{ height: `${Math.max(8, hour.count * 18)}px` }} title={`${hour.count} leads`} /><span className="mt-1 block text-meta text-text-muted">{hour.hour}</span></div>)}{!report.perHour.some((hour) => hour.count) && <p className="col-span-6 self-center text-body text-text-muted">No leads captured today.</p>}</div></section></div>
    <style jsx global>{`@media print { @page { margin: 16mm; } body { background: white !important; } .shadow-card { box-shadow: none !important; } }`}</style>
  </div>;
}

function Metric({ label, value, hero = false }: { label: string; value: number; hero?: boolean }) {
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <p className="text-meta text-text-muted">{label}</p>
      <div className="mt-2">
        {hero ? (
          <FigureText figure={countWithZero(value)} size="hero" />
        ) : (
          <FigureText figure={countWithZero(value)} size="md" tone="quiet" />
        )}
      </div>
    </div>
  );
}
function ReportList({ title, rows }: { title: string; rows: Row[] }) { return <section className="rounded-card border border-border bg-surface p-5"><div className="flex items-center gap-2"><BarChart3 size={20} className="text-accent" /><h2 className="text-card-title text-text">{title}</h2></div>{rows.length ? <div className="mt-4 space-y-4">{rows.map((row, index) => <div key={row.id} className="border-b border-border pb-3 last:border-0"><div className="flex justify-between gap-3"><p className="text-body text-text">{index + 1}. {row.fullName || 'Unnamed lead'}{row.companyName && <span className="text-text-muted"> · {row.companyName}</span>}</p><span className="text-meta text-hot">{row.score ?? '—'}</span></div><p className="mt-1 text-body text-text-muted">{row.nextAction || row.reason}</p></div>)}</div> : <p className="mt-4 text-body text-text-muted">No hot leads yet. Keep capturing conversations.</p>}</section>; }
