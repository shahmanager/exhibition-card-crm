/**
 * Settings — setup, connections and the workspace record.
 *
 * Replaces a "coming soon" card that told the client to use the API directly. That card
 * was the honest statement of a real gap; this page closes it.
 *
 * Two sections, in the order the client needs them:
 *
 *   1. Setup — what is still missing before the platform is worth anything to them,
 *      computed from their own rows rather than stored, so it cannot go stale.
 *   2. Connections — every system they could hook up, what each one switches on, and
 *      what stays dark until they do. The status is resolved, not read: a connector the
 *      client asked for weeks ago whose credential was never provisioned reports
 *      "Requested", never "Connected" (see lib/connections/status.ts).
 *
 * Server-rendered with no polling. Connection state changes when a person does
 * something, and `router.refresh()` in the controls covers that.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  CircleDashed,
  Clock,
  Hammer,
  PauseCircle,
} from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getWorkspaceSetup } from '@/lib/onboarding/queries';
import type { ResolvedStatus } from '@/lib/connections/status';
import { FigureText } from '@/components/ui/figure';
import { countWithZero } from '@/lib/number';
import { relativeTime } from '@/lib/format';
import { ConnectionControls } from '@/components/desk/ConnectionControls';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Settings — CardDesk',
  description: 'Set up your workspace and connect your systems.',
};

const STATUS_META: Record<
  ResolvedStatus,
  { label: string; tone: string; Icon: typeof Check }
> = {
  CONNECTED: { label: 'Working', tone: 'text-success', Icon: Check },
  ERROR: { label: 'Failing', tone: 'text-hot', Icon: AlertTriangle },
  NEEDS_CREDENTIAL: { label: 'Requested', tone: 'text-warm', Icon: Clock },
  NOT_BUILT: { label: 'On the build list', tone: 'text-warm', Icon: Hammer },
  PAUSED: { label: 'Paused', tone: 'text-text-muted', Icon: PauseCircle },
  NOT_CONNECTED: { label: 'Not connected', tone: 'text-text-muted', Icon: CircleDashed },
};

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.user.role !== 'manager') redirect('/capture');

  const setup = await getWorkspaceSetup(session.orgId);
  const { readiness, connections, counts, profile } = setup;

  return (
    <div className="space-y-8 pb-16">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">Settings</h1>
        <p className="text-meta text-text-muted">
          {setup.orgName}
          {profile?.city ? ` · ${profile.city}` : ''}
          {profile?.plan ? ` · ${profile.plan.toLowerCase()}` : ''}
        </p>
      </header>

      {/* ── Setup ─────────────────────────────────────────────────────────── */}
      <section aria-labelledby="setup-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="flex items-baseline gap-3">
            <FigureText
              figure={countWithZero(readiness.steps.length - readiness.doneCount)}
              size="hero"
              tone={readiness.ready ? 'quiet' : 'default'}
            />
            <div>
              <h2 id="setup-heading" className="text-card-title text-text">
                {readiness.ready ? 'Optional steps left' : 'Steps left'}
              </h2>
              <p className="text-meta text-text-muted">
                {readiness.doneCount} of {readiness.steps.length} done
              </p>
            </div>
          </div>

          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Stat label="People" value={counts.users} />
            <Stat label="Customers" value={counts.parties} />
            <Stat label="Products" value={counts.products} />
            <Stat label="Orders" value={counts.orders} />
            <Stat label="Leads" value={counts.leads} />
          </dl>
        </div>

        <div aria-hidden className="-mx-4 mt-4 border-b border-border-strong sm:-mx-6" />

        <p className="mt-4 max-w-prose text-lede text-text-secondary">{readiness.usableToday}</p>

        <ul className="mt-4 space-y-2">
          {readiness.steps.map((step) => (
            <li
              key={step.id}
              className={cn(
                'rounded-card border bg-surface px-4 py-3',
                step.done ? 'border-border' : 'border-border-strong',
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="flex items-baseline gap-2 text-card-title text-text">
                  {step.done ? (
                    <Check size={14} strokeWidth={2} className="shrink-0 text-success" aria-hidden />
                  ) : (
                    <CircleDashed size={14} strokeWidth={1.75} className="shrink-0 text-text-muted" aria-hidden />
                  )}
                  {step.title}
                </p>
                {!step.done && (
                  <Link
                    href={step.href}
                    className="focus-ring rounded-control text-body-sm text-accent underline-offset-2 hover:underline"
                  >
                    {step.action}
                  </Link>
                )}
              </div>
              <p className="mt-1 max-w-prose pl-6 text-body-sm text-text-muted">{step.why}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Connections ───────────────────────────────────────────────────── */}
      <section aria-labelledby="connections-heading">
        <h2 id="connections-heading" className="text-card-title text-text">
          Your systems
        </h2>
        <p className="mt-1 max-w-prose text-body-sm text-text-muted">
          Connect these whenever your team is ready. Each one says what it switches on and
          what stays dark until it is connected — nothing here is switched on quietly.
        </p>

        <ul className="mt-4 space-y-3">
          {connections.map(({ connector, status, nextStep, lastSyncAt, lastError, displayName }) => {
            const meta = STATUS_META[status];
            return (
              <li key={connector.kind} className="rounded-card border border-border bg-surface px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="text-card-title text-text">
                    {connector.name}
                    {displayName && (
                      <span className="ml-2 text-meta text-text-muted">{displayName}</span>
                    )}
                  </p>
                  <span className={cn('inline-flex items-center gap-1.5 text-body-sm', meta.tone)}>
                    <meta.Icon size={13} strokeWidth={1.75} aria-hidden />
                    {meta.label}
                  </span>
                </div>

                <p className="mt-1 max-w-prose text-body-sm text-text-secondary">{connector.summary}</p>
                <p className="mt-2 max-w-prose text-body-sm text-text-muted">{nextStep}</p>

                {status !== 'CONNECTED' && (
                  <p className="mt-2 max-w-prose text-meta text-text-muted">
                    <span className="text-text-secondary">Until then:</span> {connector.withoutIt}
                  </p>
                )}

                {lastSyncAt && (
                  <p className="mt-2 text-meta text-text-muted">
                    Last synced {relativeTime(lastSyncAt.toISOString())}
                  </p>
                )}
                {lastError && (
                  <p className="mt-2 rounded-control bg-danger/10 px-3 py-2 text-meta text-danger">
                    {lastError}
                  </p>
                )}

                <details className="mt-3">
                  <summary className="focus-ring cursor-pointer rounded-control text-body-sm text-text-secondary">
                    What we need from you, and what it switches on
                  </summary>
                  <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-meta text-text-muted">We need</p>
                      <ul className="mt-1 space-y-1">
                        {connector.needs.map((need) => (
                          <li key={need} className="text-body-sm text-text-secondary">
                            {need}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-meta text-text-muted">You get</p>
                      <ul className="mt-1 space-y-1">
                        {connector.unlocks.map((unlock) => (
                          <li key={unlock} className="text-body-sm text-text-secondary">
                            {unlock}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>

                <ConnectionControls kind={connector.kind} name={connector.name} status={status} />
              </li>
            );
          })}
        </ul>
      </section>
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
