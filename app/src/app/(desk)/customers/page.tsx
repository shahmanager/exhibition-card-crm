/**
 * Customers — the CRM screen this product existed to become.
 *
 * Ordered by who needs attention, not alphabetically: a customer list sorted by name is a
 * phone book, and nobody opens a phone book to decide what to do today. Lapsed first, then
 * due, then healthy, then the ones with too little history to say anything about.
 *
 * Server-rendered with no polling. Order history changes when the accounting system syncs,
 * which is hours, not seconds — a 15-second poll here would spend quota to re-render
 * identical rows.
 *
 * Every number is computed: SQL for the counts and totals, `lib/analytics/reorder` for the
 * rhythm. No model touches this screen.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, Clock, Check, HelpCircle } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { listCustomers, summariseCustomers, type CustomerRow } from '@/lib/parties/queries';
import { explainReorder, type ReorderStatus } from '@/lib/analytics/reorder';
import { FigureText } from '@/components/ui/figure';
import { count, countWithZero, rupees } from '@/lib/number';
import { relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Customers — CardDesk',
  description: 'Reorder position for every customer, ordered by who needs attention.',
};

const STATUS_META: Record<ReorderStatus, { label: string; tone: string; Icon: typeof Check }> = {
  LAPSED: { label: 'Lapsed', tone: 'text-hot', Icon: AlertTriangle },
  DUE: { label: 'Due now', tone: 'text-warm', Icon: Clock },
  ON_RHYTHM: { label: 'On rhythm', tone: 'text-success', Icon: Check },
  INSUFFICIENT_DATA: { label: 'Too new', tone: 'text-text-muted', Icon: HelpCircle },
};

const CHANNEL_LABEL: Record<CustomerRow['channel'], string> = {
  DIRECT: 'Direct',
  DEALER: 'Dealer',
  DISTRIBUTOR: 'Distributor',
  UNKNOWN: 'Unknown',
};

const SEGMENT_LABEL: Record<string, string> = {
  PHARMA: 'Pharma',
  FMCG: 'FMCG',
  FURNITURE: 'Furniture',
  CORRUGATED: 'Corrugated',
  LOGISTICS: 'Logistics',
  SMARTCARD: 'Smart cards',
  OTHER: 'Other',
};

export default async function CustomersPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'manager') redirect('/capture');

  const now = Date.now();
  const rows = await listCustomers(session.orgId, now);
  const summary = summariseCustomers(rows);

  const needAttention = rows.filter(
    (r) => r.reorder.status === 'LAPSED' || r.reorder.status === 'DUE',
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">Customers</h1>
        <p className="text-meta text-text-muted">
          Reorder position from order history. Every figure is counted, not estimated.
        </p>
      </header>

      {/* One loud number: the customers who have gone quiet. That is the question this
          screen exists to answer, and everything else on it is context.

          Hidden entirely on an empty book. A new workspace showing "0 gone quiet,
          ₹0 at risk" above "No customers yet" reads as a broken screen rather than an
          empty one — six zeroes look like a failed load, and the sentence below already
          says the true thing. */}
      {rows.length > 0 && (
      <section aria-label="Customer book" className="pt-1">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="flex items-baseline gap-3">
            <FigureText figure={countWithZero(summary.lapsed)} size="hero" tone={summary.lapsed ? 'default' : 'quiet'} />
            <div>
              <p className="text-card-title text-text">Gone quiet</p>
              <p className="text-meta text-text-muted">
                Past {(2.5).toFixed(1)}× their usual interval — someone else may be supplying them
              </p>
            </div>
          </div>

          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Stat label="Due now" value={countWithZero(summary.due)} />
            <Stat label="On rhythm" value={countWithZero(summary.onRhythm)} />
            <Stat label="Too new to say" value={countWithZero(summary.insufficient)} />
            <Stat label="Customers" value={countWithZero(summary.total)} />
            <Stat label="Lifetime value at risk" value={rupees(summary.atRiskPaise / 100)} />
          </dl>
        </div>

        {/* The page's one break from the container grid. */}
        <div aria-hidden className="-mx-4 mt-4 border-b border-border-strong sm:-mx-6" />
      </section>
      )}

      {needAttention.length > 0 && (
        <p className="max-w-prose text-lede text-text-secondary">
          <span className="font-medium text-text">{needAttention.length}</span>{' '}
          {needAttention.length === 1 ? 'customer is' : 'customers are'} worth a call today.
          The most overdue is{' '}
          <span className="font-medium text-text">{needAttention[0].name}</span>, silent for{' '}
          <span className="font-medium text-text">{needAttention[0].reorder.daysSinceLast}</span> days.
        </p>
      )}

      {rows.length === 0 ? (
        <div className="rounded-card border border-border bg-surface px-6 py-12">
          <p className="text-card-title text-text">No customers yet</p>
          <p className="mt-1 max-w-prose text-body-sm text-text-muted">
            Customers and order history arrive when the accounting system is connected. Until
            then this screen has nothing to count, and says so rather than showing zeroes.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-card border border-border bg-surface lg:block">
            <table className="w-full min-w-[1100px] border-collapse text-left">
              <caption className="sr-only">
                Customers ordered by reorder attention: lapsed, then due, then on rhythm.
              </caption>
              <thead className="bg-surface-2">
                <tr className="border-b border-border-strong">
                  <Th className="w-[13%]">Status</Th>
                  <Th className="w-[20%]">Customer</Th>
                  <Th className="w-[11%]">Channel</Th>
                  <Th className="w-[16%]">Buys most</Th>
                  <Th className="w-[8%]" numeric>Machines</Th>
                  <Th className="w-[9%]" numeric>Orders</Th>
                  <Th className="w-[10%]" numeric>Every</Th>
                  <Th className="w-[13%]" numeric>Last order</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const meta = STATUS_META[row.reorder.status];
                  return (
                    <tr
                      key={row.id}
                      className="h-10 border-b border-border align-middle transition-colors duration-pop ease-out hover:duration-0 hover:bg-row-hover"
                    >
                      <td className="px-4">
                        <span className={cn('inline-flex items-center gap-1.5 text-body-sm', meta.tone)}>
                          <meta.Icon size={13} strokeWidth={1.75} aria-hidden />
                          {meta.label}
                        </span>
                      </td>
                      <td className="max-w-0 px-4">
                        <Link
                          href={`/customers/${row.id}`}
                          className="focus-ring block truncate text-body-sm font-medium text-text underline-offset-2 hover:text-accent hover:underline"
                          title={row.name}
                        >
                          {row.name}
                        </Link>
                      </td>
                      <td className="px-4 text-body-sm text-text-secondary">
                        {CHANNEL_LABEL[row.channel]}
                        {row.segment && (
                          <span className="ml-1.5 text-meta text-text-muted">
                            {SEGMENT_LABEL[row.segment] ?? row.segment}
                          </span>
                        )}
                      </td>
                      <td className="max-w-0 px-4 text-body-sm text-text-secondary">
                        <span className="block truncate" title={row.topProduct ?? undefined}>
                          {row.topProduct ?? <span className="text-text-muted">–</span>}
                        </span>
                      </td>
                      <td className="px-4 text-right">
                        <FigureText figure={count(row.machineCount)} size="sm" tone="quiet" />
                      </td>
                      <td className="px-4 text-right">
                        <FigureText figure={count(row.orderCount)} size="sm" tone="quiet" />
                      </td>
                      <td className="px-4 text-right text-meta text-text-muted">
                        {row.reorder.medianIntervalDays !== null
                          ? `${row.reorder.medianIntervalDays}d`
                          : '–'}
                      </td>
                      <td className="whitespace-nowrap px-4 text-right text-meta text-text-muted">
                        {row.lastOrderedAt ? relativeTime(row.lastOrderedAt) : '–'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Below 1024px, the same customers as items — columns cannot align on a phone. */}
          <div className="space-y-2 lg:hidden">
            {rows.map((row) => {
              const meta = STATUS_META[row.reorder.status];
              return (
                <Link
                  key={row.id}
                  href={`/customers/${row.id}`}
                  className="focus-ring block rounded-card border border-border bg-surface px-4 py-3 transition-colors duration-pop ease-out hover:border-border-strong hover:bg-row-hover"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-card-title text-text">{row.name}</p>
                    <span className={cn('shrink-0 text-meta', meta.tone)}>{meta.label}</span>
                  </div>
                  <p className="truncate text-meta text-text-muted">
                    {CHANNEL_LABEL[row.channel]}
                    {row.city ? ` · ${row.city}` : ''}
                    {row.topProduct ? ` · ${row.topProduct}` : ''}
                  </p>
                  <p className="mt-1.5 text-body-sm text-text-secondary">
                    {explainReorder(row.reorder)}
                  </p>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: Parameters<typeof FigureText>[0]['figure'] }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd>
        <FigureText figure={value} size="md" tone="quiet" />
      </dd>
    </div>
  );
}

function Th({
  children,
  className,
  numeric,
}: {
  children: React.ReactNode;
  className?: string;
  numeric?: boolean;
}) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-2 text-meta font-medium text-text-secondary',
        numeric ? 'text-right' : 'text-left',
        className,
      )}
    >
      {children}
    </th>
  );
}
