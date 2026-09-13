/**
 * Conversations — the calls, messages and notes that could not be filed automatically.
 *
 * A queue, not an archive. Conversations that matched a customer are on that customer's
 * record where they are useful; this screen holds only the ones where the system refused
 * to guess, which is a deliberate outcome rather than a failure (see
 * `lib/interactions/match.ts`).
 *
 * The design bet: a queue that shrinks as it is worked. Resolving a call also teaches
 * the system that number, so the same caller never appears here twice. If that were not
 * true this screen would be data entry with extra steps.
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { MessageSquare } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { conversationCounts, listUnresolved, pickableCustomers } from '@/lib/interactions/queries';
import { db } from '@/lib/db';
import { callSources } from '@/lib/db/calls';
import { users } from '@/lib/db/schema';
import { and, eq } from 'drizzle-orm';
import { coverageStatement, type CaptureSource } from '@/lib/calls/coverage';
import { FigureText } from '@/components/ui/figure';
import { countWithZero } from '@/lib/number';
import { ResolveConversation } from '@/components/desk/ResolveConversation';
import { LogConversation } from '@/components/desk/LogConversation';
import { absoluteTime, relativeTime } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Conversations — CardDesk',
  description: 'Calls and messages waiting to be filed against a customer.',
};

export default async function ConversationsPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'manager') redirect('/capture');

  const [rows, counts, customers, sourceRows] = await Promise.all([
    listUnresolved(session.orgId),
    conversationCounts(session.orgId),
    pickableCustomers(session.orgId),
    db
      .select({ userId: users.id, userName: users.name, source: callSources.source, lastSeenAt: callSources.lastSeenAt })
      .from(users)
      .leftJoin(callSources, and(eq(callSources.userId, users.id), eq(callSources.orgId, session.orgId)))
      .where(and(eq(users.orgId, session.orgId), eq(users.role, 'collector'))),
  ]);
  const coverage = coverageStatement(sourceRows.map((r) => ({
    userId: r.userId,
    userName: r.userName,
    source: (r.source ?? 'NONE') as CaptureSource,
    lastSeenAt: r.lastSeenAt,
  })));

  return (
    <div className="space-y-6 pb-16">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">Conversations</h1>
        <p className="text-meta text-text-muted">
          Only what could not be filed automatically. The rest is on the customer.
        </p>
      </header>

      <section aria-label="Queue" className="pt-1">
        <p className="max-w-prose text-body-sm text-text-muted">{coverage.sentence}</p>
        {coverage.stale.length > 0 && (
          <p role="alert" className="mt-2 max-w-prose rounded-control bg-warm/10 px-3 py-2 text-meta text-warm">
            No recordings from {coverage.stale.join(', ')} in over 3 days — check the folder sync.
          </p>
        )}
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="flex items-baseline gap-3">
            <FigureText
              figure={countWithZero(counts.unresolved)}
              size="hero"
              tone={counts.unresolved ? 'default' : 'quiet'}
            />
            <div>
              <p className="text-card-title text-text">Waiting for you</p>
              <p className="text-meta text-text-muted">
                Each one you file also teaches the number, so it will not come back
              </p>
            </div>
          </div>
          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Stat label="On file" value={counts.total} />
            <Stat label="Being transcribed" value={counts.needsTranscription} />
            <Stat label="Failed" value={counts.failed} />
          </dl>
        </div>
        <div aria-hidden className="-mx-4 mt-4 border-b border-border-strong sm:-mx-6" />
      </section>

      <LogConversation customers={customers} />

      {rows.length === 0 ? (
        <div className="rounded-card border border-border bg-surface px-6 py-12">
          <p className="flex items-center gap-2 text-card-title text-text">
            <MessageSquare size={16} strokeWidth={1.75} className="text-text-muted" aria-hidden />
            Nothing waiting
          </p>
          <p className="mt-1 max-w-prose text-body-sm text-text-muted">
            {counts.total === 0
              ? 'No conversations have been recorded yet. Log one above, or connect call recordings so they arrive on their own.'
              : 'Every conversation on file has been matched to a customer. They are on the customer records.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-card border border-border bg-surface px-5 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-card-title text-text">
                  {row.peerValue ?? 'Unknown number'}
                  <span className="ml-2 text-meta text-text-muted">
                    {row.channel.toLowerCase()}
                    {row.direction && row.direction !== 'UNKNOWN' ? ` · ${row.direction.toLowerCase()}` : ''}
                    {row.durationSeconds ? ` · ${Math.round(row.durationSeconds / 60)} min` : ''}
                  </span>
                </p>
                <span className="text-meta text-text-muted" title={absoluteTime(row.occurredAt.toISOString())}>
                  {relativeTime(row.occurredAt.toISOString())}
                </span>
              </div>

              <p className="mt-1 max-w-prose text-body-sm text-text-secondary">{row.explanation}</p>

              {row.summary && (
                <p className="mt-2 max-w-prose text-body-sm text-text-secondary">{row.summary}</p>
              )}
              {!row.summary && row.transcript && (
                <p className="mt-2 max-w-prose text-body-sm text-text-muted line-clamp-3">{row.transcript}</p>
              )}
              {row.processingStatus === 'FAILED' && (
                <p className="mt-2 rounded-control bg-danger/10 px-3 py-2 text-meta text-danger">
                  Could not be transcribed: {row.processingError ?? 'no reason recorded'}
                </p>
              )}

              <ResolveConversation
                id={row.id}
                candidates={row.candidates}
                customers={customers}
                hasAudio={row.hasAudio}
                needsTranscription={row.processingStatus === 'PENDING' || row.processingStatus === 'FAILED'}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd>
        <FigureText figure={countWithZero(value)} size="md" tone="quiet" />
      </dd>
    </div>
  );
}
