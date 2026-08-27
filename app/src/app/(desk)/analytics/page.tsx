/**
 * Analytics — where the money came from and where it is leaking.
 *
 * Every figure is a sum or a ratio over the client's own invoice rows. No model is
 * involved and nothing is forecast, so any number here can be checked against Tally by
 * hand. That is the whole reason the screen is worth opening (invariant I1).
 *
 * The month chart is CSS, not a charting library: the dependency list is frozen, twelve
 * bars need no library, and a chart drawn in the same tokens as the rest of the product
 * looks like part of it rather than like an embedded widget.
 *
 * What is missing is stated on the screen rather than approximated. Margin needs cost
 * prices, which are nowhere in the schema, and a margin figure that is secretly
 * "revenue minus an assumed thirty per cent" would be worse than none — it would look
 * like it came from the books.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, TrendingDown } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getAnalytics } from '@/lib/analytics/queries';
import { FigureText } from '@/components/ui/figure';
import { rupees } from '@/lib/number';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Analytics — CardDesk',
  description: 'Revenue, concentration and where the money is leaking.',
};

export default async function AnalyticsPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'manager') redirect('/capture');

  const { report, leaks, windowDays, empty } = await getAnalytics(session.orgId, Date.now());

  if (empty) {
    return (
      <div className="space-y-6">
        <h1 className="font-figure text-display text-text">Analytics</h1>
        <div className="rounded-card border border-border bg-surface px-6 py-12">
          <p className="text-card-title text-text">No orders to analyse yet</p>
          <p className="mt-1 max-w-prose text-body-sm text-text-muted">
            Every figure on this screen is summed from your own invoices. Until they are
            here there is nothing to count, and showing zeroes would be a picture of a
            business that does not exist.{' '}
            <Link href="/settings/import" className="focus-ring rounded-control text-accent underline-offset-2 hover:underline">
              Import your invoice register
            </Link>{' '}
            to fill it.
          </p>
        </div>
      </div>
    );
  }

  const peak = Math.max(...report.months.map((m) => m.revenuePaise), 1);
  const yoy = report.yearOnYear;
  const yoyChange = yoy && yoy.lastYearPaise > 0
    ? (yoy.thisYearPaise - yoy.lastYearPaise) / yoy.lastYearPaise
    : null;

  return (
    <div className="space-y-8 pb-16">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">Analytics</h1>
        <p className="text-meta text-text-muted">
          Last {Math.round(windowDays / 30)} months · every figure summed from your invoices
        </p>
      </header>

      <section aria-label="Revenue" className="pt-1">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="flex items-baseline gap-3">
            <FigureText figure={rupees(report.totalPaise / 100)} size="hero" />
            <div>
              <p className="text-card-title text-text">Revenue</p>
              <p className="text-meta text-text-muted">
                {report.orderCount} orders from {report.customerCount} customers
              </p>
            </div>
          </div>
          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Stat label="Top five customers" value={`${Math.round(report.topFiveShare * 100)}%`} />
            {yoyChange !== null && (
              <Stat
                label="Same month last year"
                value={`${yoyChange >= 0 ? '+' : ''}${Math.round(yoyChange * 100)}%`}
              />
            )}
          </dl>
        </div>
        <div aria-hidden className="-mx-4 mt-4 border-b border-border-strong sm:-mx-6" />
      </section>

      {/* ── Leaks ─────────────────────────────────────────────────────────── */}
      {leaks.length > 0 && (
        <section aria-labelledby="leaks-heading">
          <h2 id="leaks-heading" className="text-card-title text-text">Where it is leaking</h2>
          <ul className="mt-3 space-y-2">
            {leaks.map((leak) => (
              <li
                key={`${leak.kind}-${leak.headline}`}
                className={cn(
                  'rounded-card border bg-surface px-5 py-4',
                  leak.severity === 'HIGH' ? 'border-hot/40' : 'border-border',
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="flex items-baseline gap-2 text-card-title text-text">
                    {leak.severity === 'HIGH' ? (
                      <AlertTriangle size={14} strokeWidth={1.75} className="shrink-0 text-hot" aria-hidden />
                    ) : (
                      <TrendingDown size={14} strokeWidth={1.75} className="shrink-0 text-warm" aria-hidden />
                    )}
                    {leak.headline}
                  </p>
                  {leak.paise !== null && (
                    <FigureText figure={rupees(leak.paise / 100)} size="md" tone="quiet" />
                  )}
                </div>
                <p className="mt-1 max-w-prose pl-6 text-body-sm text-text-muted">{leak.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── By month ──────────────────────────────────────────────────────── */}
      <section aria-labelledby="months-heading">
        <h2 id="months-heading" className="text-card-title text-text">By month</h2>
        <div className="mt-3 overflow-x-auto rounded-card border border-border bg-surface px-5 py-4">
          <div className="flex min-w-[520px] items-end gap-2" style={{ height: '148px' }}>
            {report.months.map((month) => (
              <div key={month.month} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                <span className="tabular text-meta text-text-muted">
                  {month.revenuePaise > 0 ? <FigureText figure={rupees(month.revenuePaise / 100)} size="sm" tone="quiet" /> : '–'}
                </span>
                <div
                  className="w-full rounded-t bg-accent/80"
                  style={{ height: `${Math.max(2, (month.revenuePaise / peak) * 100)}px` }}
                  role="img"
                  aria-label={`${month.label}: ${month.orderCount} orders`}
                />
                <span className="whitespace-nowrap text-meta text-text-muted">{month.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Splits ────────────────────────────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SliceTable title="By channel" rows={report.byChannel} />
        <SliceTable title="By industry" rows={report.bySegment} />
      </div>

      <SliceTable title="Biggest customers" rows={report.topCustomers} />

      <p className="max-w-prose text-meta text-text-muted">
        Margin is not shown. It needs a cost price against each product, which is not in
        the system — and a margin figure derived from an assumed percentage would look
        like it came from your books when it did not. Load cost prices with your catalogue
        and this screen gains a margin column.
      </p>
    </div>
  );
}

function SliceTable({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; revenuePaise: number; orderCount: number; share: number }[];
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="text-card-title text-text">{title}</h2>
      <div className="mt-2 overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full border-collapse text-left">
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="h-10 border-b border-border align-middle last:border-b-0">
                <td className="max-w-0 px-4">
                  <span className="block truncate text-body-sm text-text" title={row.label}>
                    {row.label}
                  </span>
                </td>
                <td className="w-24 px-4 text-right">
                  <FigureText figure={rupees(row.revenuePaise / 100)} size="sm" tone="quiet" />
                </td>
                <td className="w-16 px-4 text-right tabular text-meta text-text-muted">
                  {Math.round(row.share * 100)}%
                </td>
                <td className="w-20 whitespace-nowrap px-4 text-right tabular text-meta text-text-muted">
                  {row.orderCount} {row.orderCount === 1 ? 'order' : 'orders'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd className="figure-md tabular text-text">{value}</dd>
    </div>
  );
}
