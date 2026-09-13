'use client';

/**
 * Today — the Desk Mode landing screen.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Why this screen is prose first
 *
 * The previous landing screen was a table of 200 rows. A table answers "show me
 * everything"; nobody opens a CRM at 9am wanting everything. They want to know what
 * happened and what is slipping, and a table makes them derive that themselves by
 * scanning. So Today opens with four computed sentences, then groups the work by the
 * REASON it needs doing, and keeps the full table one click away at /leads.
 *
 * Every number in the paragraph is counted by `buildDayBrief` from the same array the
 * groups below are built from — the sentence and the group are two renderings of one
 * computation, so they cannot disagree. Each claim is a button that scrolls to and
 * focuses the rows behind it: the evidence rule, applied to prose.
 *
 * This is what "AI-native" means here. Not a chat box and not a sparkle: a machine
 * doing the one thing a machine is good at — reading 200 records and telling you the
 * four things that matter — with its working shown.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';

import type { LeadSummary } from '@/types';
import {
  buildDayBrief,
  monogram,
  monogramTone,
  type BriefGroupId,
  type BriefSegment,
} from '@/lib/leads/brief';
import { isCapped } from '@/lib/leads/views';
import { FigureText } from '@/components/ui/figure';
import { countWithZero } from '@/lib/number';
import { displayCompany, displayName, relativeTime } from '@/lib/format';
import { DeskAlert } from '@/components/desk/DeskAlert';
import { useLeadFeed } from '@/components/desk/use-lead-feed';
import { cn } from '@/lib/utils';

const TONE_FILL: Record<ReturnType<typeof monogramTone>, string> = {
  accent: 'bg-accent text-accent-fg',
  hot: 'bg-hot text-white',
  warm: 'bg-warm text-white',
  cold: 'bg-cold text-white',
};

const FACT_TONE: Record<Extract<BriefSegment, { kind: 'fact' }>['tone'], string> = {
  neutral: 'text-text decoration-border-strong',
  good: 'text-success decoration-success/40',
  urgent: 'text-hot decoration-hot/40',
};

/** IST, spelled out. The client and its exhibitions run on Indian time. */
function indiaDateLine(now: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(now);
}

export function TodayBrief({
  initialLeads,
  eventName,
}: {
  initialLeads: LeadSummary[];
  eventName: string | null;
}) {
  const feed = useLeadFeed({ initialLeads });
  const groupRefs = useRef<Partial<Record<BriefGroupId, HTMLElement | null>>>({});

  /**
   * `now` is captured once per render pass rather than read inside the pure brief
   * builder, so the paragraph and the groups are computed against the same instant.
   * Reading the clock twice could put a lead on the four-hour boundary into the
   * sentence but not the group it links to.
   */
  const brief = useMemo(
    () => buildDayBrief(feed.leads, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feed.leads],
  );

  const dateLine = useMemo(() => indiaDateLine(new Date()), []);

  function jumpTo(groupId: BriefGroupId | null) {
    if (!groupId) return;
    const el = groupRefs.current[groupId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Focus, not just scroll: a keyboard user who activates a claim must land on the
    // rows, not be left with focus at the top of the page.
    el.focus({ preventScroll: true });
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-figure text-display text-text">Today</h1>
        <p className="text-meta text-text-muted">
          {dateLine}
          {eventName ? ` · ${eventName}` : ''}
        </p>
      </header>

      {feed.error && (
        <DeskAlert
          message={feed.error}
          onRetry={() => void feed.refresh(false)}
          onDismiss={feed.dismissError}
        />
      )}

      {/* ── The brief ── */}
      <section aria-label="Day brief" className="border-b border-border-strong pb-6">
        <p className="max-w-prose text-lede text-text-secondary">
          {brief.sentences.map((sentence, si) => (
            <span key={si}>
              {sentence.map((seg, gi) =>
                seg.kind === 'text' ? (
                  <span key={gi}>{seg.text}</span>
                ) : seg.groupId ? (
                  <button
                    key={gi}
                    type="button"
                    onClick={() => jumpTo(seg.groupId)}
                    className={cn(
                      'focus-ring font-medium underline decoration-1 underline-offset-4',
                      'transition-colors duration-pop hover:decoration-current',
                      FACT_TONE[seg.tone],
                    )}
                  >
                    {seg.text}
                  </button>
                ) : (
                  <span key={gi} className={cn('font-medium', FACT_TONE[seg.tone])}>
                    {seg.text}
                  </span>
                ),
              )}{' '}
            </span>
          ))}
        </p>
        <p className="mt-3 text-meta text-text-muted">
          Every number above is counted, not estimated. Select any figure to see the rows behind it.
          {isCapped(feed.leads) && ' Counts cover the newest 200 leads.'}
        </p>
      </section>

      {/* ── The work, grouped by why it needs doing ── */}
      {brief.allClear ? (
        <AllClear captured={brief.counts.capturedToday} />
      ) : (
        <div className="space-y-5">
          {brief.groups.map((group) => (
            <section
              key={group.id}
              tabIndex={-1}
              ref={(el) => {
                groupRefs.current[group.id] = el;
              }}
              aria-labelledby={`group-${group.id}`}
              className="focus-ring scroll-mt-20 overflow-hidden rounded-card border border-border bg-surface"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-4 py-3">
                <h2 id={`group-${group.id}`} className="text-card-title text-text">
                  {group.title}
                </h2>
                <FigureText figure={countWithZero(group.leads.length)} size="md" tone="quiet" />
                <p className="ml-auto text-meta text-text-muted">{group.reason}</p>
              </div>
              <ul>
                {group.leads.map((lead) => (
                  <BriefRow key={lead.id} lead={lead} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Link
        href="/leads"
        className="focus-ring inline-flex items-center gap-1.5 text-body-sm text-accent underline-offset-4 hover:underline"
      >
        See all {feed.leads.length} leads
        <ChevronRight size={15} strokeWidth={1.75} aria-hidden />
      </Link>
    </div>
  );
}

function BriefRow({ lead }: { lead: LeadSummary }) {
  const [open, setOpen] = useState(false);
  const name = displayName(lead.fullName);
  const company = displayCompany(lead.companyName);
  const tone = monogramTone(lead);

  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex items-start gap-3 px-4 py-3 transition-colors duration-pop hover:bg-row-hover">
        <span
          aria-hidden
          className={cn(
            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control',
            'text-meta font-medium tracking-tight',
            TONE_FILL[tone],
          )}
        >
          {monogram(lead)}
        </span>

        <div className="min-w-0 flex-1">
          <Link
            href={`/leads/${lead.id}`}
            className="focus-ring text-body-sm font-medium text-text underline-offset-2 hover:text-accent hover:underline"
          >
            {name}
          </Link>
          <p className="truncate text-meta text-text-muted">{company || 'No company read'}</p>
          {lead.productsWanted.length > 0 && (
            <p className="mt-1 text-body-sm text-text-secondary">{lead.productsWanted.join(' · ')}</p>
          )}
          {lead.needsReview && (
            <p className="mt-1 text-meta text-warm">Needs review — check what the model read</p>
          )}
        </div>

        <div className="hidden w-64 shrink-0 text-right sm:block">
          {lead.nextAction ? (
            <p className="text-body-sm text-text-secondary">{lead.nextAction}</p>
          ) : (
            <p className="text-body-sm text-text-muted">No next step recorded</p>
          )}
          <p className="mt-0.5 text-meta text-text-muted">
            {lead.capturedByName} · {relativeTime(lead.capturedAt)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="focus-ring shrink-0 rounded-control px-2 py-1 text-meta text-text-muted hover:bg-surface-2 hover:text-text sm:hidden"
        >
          {open ? 'Less' : 'More'}
        </button>
      </div>

      {/* The next step is the whole point of the row, so on a phone it is disclosed
          rather than dropped. Truncating the one sentence that says what to do would
          make the group decorative. */}
      {open && (
        <div className="border-t border-border bg-surface-2/50 px-4 py-3 sm:hidden">
          <p className="flex items-start gap-1.5 text-body-sm text-text-secondary">
            <ArrowRight size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-text-muted" aria-hidden />
            {lead.nextAction ?? 'No next step recorded'}
          </p>
          <p className="mt-1 text-meta text-text-muted">
            {lead.capturedByName} · {relativeTime(lead.capturedAt)}
          </p>
        </div>
      )}
    </li>
  );
}

function AllClear({ captured }: { captured: number }) {
  return (
    <div className="flex items-start gap-3 rounded-card border border-border bg-surface px-5 py-8">
      <Check size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-success" aria-hidden />
      <div>
        <p className="text-card-title text-text">Nothing is waiting on you</p>
        <p className="mt-1 max-w-prose text-body-sm text-text-muted">
          {captured > 0
            ? 'Every captured lead has an owner and a next step. New captures appear here within seconds.'
            : 'Open Add visiting card on a phone at the stand. Photos and voice notes appear here within seconds of capture.'}
        </p>
      </div>
    </div>
  );
}
