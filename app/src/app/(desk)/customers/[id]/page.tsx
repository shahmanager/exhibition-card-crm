/**
 * One customer.
 *
 * Order of the page follows the question order a salesperson has before phoning: who is
 * this, are they overdue and by how much, what machine do they run (which decides what
 * they can even buy), and what have they actually bought.
 *
 * The reorder sentence is generated from arithmetic, not a model — see
 * `lib/analytics/reorder`. Order history is shown in full beneath it so the claim can be
 * checked against the rows that produced it.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, PhoneCall, Printer } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getCustomer } from '@/lib/parties/queries';
import { explainReorder } from '@/lib/analytics/reorder';
import { FigureText } from '@/components/ui/figure';
import { count, rupees } from '@/lib/number';
import { absoluteTime, relativeTime } from '@/lib/format';

interface Props {
  params: Promise<{ id: string }>;
}

type LoadResult =
  | { redirect: string; data?: undefined }
  | { redirect?: undefined; data: Awaited<ReturnType<typeof getCustomer>> };

// An explicit union: TypeScript widens the inferred one to `string | undefined` on the
// discriminant, and `redirect()` will not take that.
async function load(id: string): Promise<LoadResult> {
  const session = await getSession();
  if (!session) return { redirect: '/login' };
  if (session.user.role !== 'manager') return { redirect: '/capture' };
  return { data: await getCustomer(session.orgId, id, Date.now()) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const result = await load(id);
  return { title: `${result.data?.party.name ?? 'Customer'} — CardDesk` };
}

export default async function CustomerPage({ params }: Props) {
  const { id } = await params;
  const result = await load(id);
  if (result.redirect) redirect(result.redirect);
  const data = result.data;
  if (!data) notFound();

  const { party, channels, machines, orders, reorder, lifetimePaise, conversations, callPlan } = data;

  return (
    <div className="space-y-6 pb-16">
      <Link
        href="/customers"
        className="focus-ring inline-flex items-center gap-2 rounded-control text-body-sm text-text-muted transition-colors duration-pop ease-out hover:duration-0 hover:text-text"
      >
        <ArrowLeft size={15} strokeWidth={1.75} />
        Customers
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-figure text-display text-text">{party.name}</h1>
          <p className="text-meta text-text-muted">
            {[party.channel === 'DIRECT' ? 'Direct customer' : party.channel === 'DEALER' ? 'Dealer' : party.channel === 'DISTRIBUTOR' ? 'Distributor' : null,
              party.segment, party.city].filter(Boolean).join(' · ')}
          </p>
          {channels.length > 0 && (
            <p className="mt-1 tabular text-meta text-text-muted">
              {channels.map((c) => c.value).join(' · ')}
            </p>
          )}
        </div>

        {/* The one hero figure: lifetime value. */}
        <div className="shrink-0 text-right">
          <FigureText figure={rupees(lifetimePaise / 100)} size="hero" />
          <p className="mt-1 text-meta text-text-muted">Lifetime value</p>
        </div>
      </header>

      {/* Why you would phone them, in one computed sentence. */}
      <section
        aria-label="Reorder position"
        className="rounded-card border border-border bg-surface px-5 py-4"
      >
        <p className="max-w-prose text-lede text-text-secondary">{explainReorder(reorder)}</p>
        <p className="mt-2 text-meta text-text-muted">
          {reorder.status === 'INSUFFICIENT_DATA'
            ? 'Computed from order history. Nothing is being estimated here.'
            : `Median of ${reorder.intervalCount} intervals${reorder.confidence === 'LOW' ? ' — low confidence, few orders so far' : ''}. Counted from the ${orders.length} orders below.`}
        </p>
      </section>

      {/* The call plan sits directly under the reason to call, because the two are one
          thought: why you are phoning, and what to say when they pick up. Assembled from
          stored rows and the compatibility map — no model writes any of it, so nothing
          here can be contradicted by the customer on the line. */}
      {!callPlan.quiet && (
        <section
          aria-labelledby="plan-heading"
          className="rounded-card border border-border-strong bg-surface px-5 py-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="plan-heading" className="flex items-center gap-2 text-card-title text-text">
              <PhoneCall size={15} strokeWidth={1.75} className="text-text-muted" aria-hidden />
              When you call
            </h2>
            <p className="text-meta text-text-muted">{callPlan.why}</p>
          </div>

          <p className="mt-3 max-w-prose text-lede text-text-secondary">{callPlan.opening}</p>

          {callPlan.ask.length > 0 && (
            <div className="mt-4">
              <p className="text-meta text-text-muted">Establish</p>
              <ol className="mt-1 space-y-1">
                {callPlan.ask.map((question, i) => (
                  <li key={question} className="flex gap-2 text-body-sm text-text-secondary">
                    <span className="tabular text-text-muted">{i + 1}.</span>
                    {question}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {callPlan.offer.length > 0 && (
            <div className="mt-4">
              <p className="text-meta text-text-muted">Worth raising</p>
              <ul className="mt-1 space-y-1">
                {callPlan.offer.map((opportunity) => (
                  <li key={opportunity.sku} className="text-body-sm text-text-secondary">
                    <span className="font-medium text-text">{opportunity.name}</span> — {opportunity.because}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {callPlan.know.length > 0 && (
            <div className="mt-4">
              <p className="text-meta text-text-muted">Have in mind</p>
              <ul className="mt-1 space-y-1">
                {callPlan.know.map((fact) => (
                  <li key={fact} className="text-body-sm text-text-muted">{fact}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-workspace">
        <section aria-labelledby="orders-heading" className="min-w-0">
          <h2 id="orders-heading" className="mb-2 text-card-title text-text">
            Order history
          </h2>
          {orders.length === 0 ? (
            <p className="rounded-card border border-border bg-surface px-4 py-6 text-body-sm text-text-muted">
              No orders on record. They arrive when the accounting system is connected.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-card border border-border bg-surface">
              <table className="w-full min-w-[420px] border-collapse text-left">
                <thead className="bg-surface-2">
                  <tr className="border-b border-border-strong">
                    <th scope="col" className="px-4 py-2 text-meta font-medium text-text-secondary">Document</th>
                    <th scope="col" className="px-4 py-2 text-meta font-medium text-text-secondary">Date</th>
                    <th scope="col" className="px-4 py-2 text-right text-meta font-medium text-text-secondary">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id} className="h-10 border-b border-border align-middle last:border-b-0">
                      <td className="px-4 tabular text-body-sm text-text">{order.docNo ?? '–'}</td>
                      <td className="px-4 text-body-sm text-text-secondary" title={absoluteTime(order.orderedOn)}>
                        {relativeTime(order.orderedOn)}
                      </td>
                      <td className="px-4 text-right">
                        <FigureText
                          figure={rupees(order.totalPaise !== null ? order.totalPaise / 100 : null)}
                          size="sm"
                          tone="quiet"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          {/* Conversations sit above the hardware because what was last said to this
              customer is what a salesperson needs in the seconds before dialling. */}
          <section aria-labelledby="talk-heading">
            <h2 id="talk-heading" className="mb-2 text-card-title text-text">
              Conversations
            </h2>
            {conversations.length === 0 ? (
              <p className="rounded-card border border-border bg-surface px-4 py-4 text-body-sm text-text-muted">
                Nothing recorded yet. Calls appear here once recordings are connected, or
                when someone logs one by hand.
              </p>
            ) : (
              <ul className="space-y-2">
                {conversations.map((conversation) => (
                  <li key={conversation.id} className="rounded-card border border-border bg-surface px-4 py-3">
                    <p className="flex items-baseline justify-between gap-3 text-meta text-text-muted">
                      <span>
                        {conversation.channel.toLowerCase()}
                        {conversation.durationSeconds
                          ? ` · ${Math.max(1, Math.round(conversation.durationSeconds / 60))} min`
                          : ''}
                        {conversation.matchStatus === 'MANUAL' ? ' · filed by hand' : ''}
                      </span>
                      <span title={absoluteTime(conversation.occurredAt.toISOString())}>
                        {relativeTime(conversation.occurredAt.toISOString())}
                      </span>
                    </p>
                    {conversation.summary ? (
                      <p className="mt-1 text-body-sm text-text-secondary">{conversation.summary}</p>
                    ) : conversation.transcript ? (
                      <p className="mt-1 text-body-sm text-text-secondary">{conversation.transcript}</p>
                    ) : (
                      <p className="mt-1 text-body-sm text-text-muted">
                        {conversation.processingStatus === 'FAILED'
                          ? `Not transcribed: ${conversation.processingError ?? 'no reason recorded'}`
                          : 'Recorded, not transcribed yet.'}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="machines-heading">
            <h2 id="machines-heading" className="mb-2 text-card-title text-text">
              Machines on site
            </h2>
            {machines.length === 0 ? (
              <p className="rounded-card border border-border bg-surface px-4 py-4 text-body-sm text-text-muted">
                No machine recorded. Without it, there is no way to know which cartridges
                this customer can use — worth asking on the next call.
              </p>
            ) : (
              <ul className="space-y-2">
                {machines.map((machine) => (
                  <li key={machine.id} className="rounded-card border border-border bg-surface px-4 py-3">
                    <p className="flex items-start gap-2 text-body-sm font-medium text-text">
                      <Printer size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-text-muted" aria-hidden />
                      {machine.productName ?? 'Unidentified machine'}
                    </p>
                    <p className="mt-0.5 text-meta text-text-muted">
                      {[machine.serialNo, machine.printHeightMm ? `${machine.printHeightMm} mm` : null,
                        machine.installedOn ? `installed ${relativeTime(machine.installedOn.toISOString())}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="facts-heading">
            <h2 id="facts-heading" className="mb-2 text-card-title text-text">At a glance</h2>
            <dl className="rounded-card border border-border bg-surface px-4 py-3">
              <Row label="Orders on record" value={<FigureText figure={count(orders.length)} size="sm" tone="quiet" />} />
              <Row
                label="Usual interval"
                value={reorder.medianIntervalDays !== null
                  ? <span className="text-body-sm text-text-secondary">{reorder.medianIntervalDays} days</span>
                  : <span className="text-body-sm text-text-muted">not enough history</span>}
              />
              <Row
                label="Silent for"
                value={reorder.daysSinceLast !== null
                  ? <span className="text-body-sm text-text-secondary">{reorder.daysSinceLast} days</span>
                  : <span className="text-body-sm text-text-muted">–</span>}
              />
              {party.gstin && <Row label="GSTIN" value={<span className="tabular text-body-sm text-text-secondary">{party.gstin}</span>} />}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2 last:border-b-0">
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
