'use client';

/**
 * Lead detail — full interactive view.
 *
 * Every extraction field is editable inline in one tap (InlineField).
 * Handles all four data states:
 *   - PENDING  → skeleton overlay + "Reading card…"
 *   - FAILED   → card photo + note + error + Retry button
 *   - DONE     → full detail with all fields
 *   - null fields (forever, if extraction failed partially) → inline placeholders
 *
 * Photo is zoomable (native <dialog> lightbox — no extra library).
 * The original note, English translation, and AI structured read are visually
 * distinguished (font style, label colour) so the manager knows what they wrote vs
 * what the AI said.
 *
 * Nothing sends automatically. "Draft follow-up" is handled in ActionButtons.
 */

import { useState, useCallback } from 'react';
import { ZoomIn, RefreshCw, AlertCircle, ArrowLeft, PackageSearch, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Bop360SyncStatus, CardExtraction, Lead, PipelineStage } from '@/types';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TemperaturePill } from '@/components/ui/temperature-pill';
import { InlineField } from '@/components/desk/InlineField';
import { PipelineSteps } from '@/components/desk/PipelineSelector';
import { ActivityTimeline } from '@/components/desk/ActivityTimeline';
import { ActionButtons } from '@/components/desk/ActionButtons';
import { displayName, absoluteTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SalesIntentPill } from '@/components/ui/sales-intent-pill';
import { ErpnextApproval } from '@/components/desk/ErpnextApproval';

type LeadDetailData = Lead & { updatedAt: string; fullName: string | null; companyName: string | null; primaryPhone: string | null; primaryEmail: string | null };
function erpnextDetails(lead: Lead): LeadDetailData | null {
  const value = lead as unknown as Record<string, unknown>;
  if (typeof value.updatedAt !== 'string' || Number.isNaN(Date.parse(value.updatedAt))) return null;
  for (const key of ['fullName', 'companyName', 'primaryPhone', 'primaryEmail']) if (value[key] !== null && typeof value[key] !== 'string') return null;
  return { ...lead, updatedAt: value.updatedAt, fullName: value.fullName as string | null, companyName: value.companyName as string | null, primaryPhone: value.primaryPhone as string | null, primaryEmail: value.primaryEmail as string | null };
}

/** Handles PATCH /api/leads/[id] for a single field. */
async function patchLead(id: string, patch: Record<string, unknown>): Promise<Lead> {
  const res = await fetch(`/api/leads/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message ?? `HTTP ${res.status}`);
  }
  return res.json();
}

function InsightList({ label, items }: { label: string; items: string[] | undefined }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-label uppercase text-text-muted">{label}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-body text-text">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}

function Bop360SyncState({ status, reason }: { status: Bop360SyncStatus | null; reason: string | null }) {
  if (status === 'LINKED') return <span className="text-success">Linked to BOP360 CRM</span>;
  if (status === 'SENT') return <span className="text-text-muted">Sent — CRM link pending</span>;
  if (status === 'FAILED') return <span className="text-danger">Sync failed: {reason ?? 'unknown error'}</span>;
  return <span className="text-text-muted">Not connected</span>;
}

export function LeadDetail({ initialLead }: { initialLead: Lead }) {
  const router = useRouter();
  const [lead, setLead] = useState<Lead>(initialLead);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const erpDetails = erpnextDetails(lead);

  // Typed patch helpers
  const patchExtraction = useCallback(
    async <Field extends keyof CardExtraction,>(field: Field, value: CardExtraction[Field]) => {
      if (!lead.extraction) return;
      const extraction = { ...lead.extraction, [field]: value };
      setLead(await patchLead(lead.id, { extraction }));
    },
    [lead.id, lead.extraction],
  );

  async function handleStageChange(stage: PipelineStage) {
    setLead(await patchLead(lead.id, { stage }));
  }

  async function handleRetry() {
    setRetrying(true);
    setRetryError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/retry`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
        throw new Error(err.message);
      }
      setLead((prev) => ({ ...prev, processingStatus: 'PROCESSING', processingError: null }));
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  }

  async function handleBop360Retry() {
    setSyncRetrying(true);
    setSyncError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/bop360-retry`, { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
      setLead((prev) => ({
        ...prev,
        bop360Sync: {
          status: body.status,
          bop360CaptureId: body.captureId ?? prev.bop360Sync?.bop360CaptureId ?? null,
          attempts: (prev.bop360Sync?.attempts ?? 0) + 1,
          lastError: null,
        },
      }));
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'BOP360 sync failed');
    } finally {
      setSyncRetrying(false);
    }
  }

  async function handleAddNote(body: string) {
    const res = await fetch(`/api/leads/${lead.id}/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
      throw new Error(err.message);
    }
    const activity = await res.json();
    setLead((prev) => ({
      ...prev,
      activities: [...prev.activities, activity],
    }));
  }

  async function handleDelete() {
    const confirmed = window.confirm(`Delete ${name} and their card photo, voice note, transcript, and CRM history? This cannot be undone.`);
    if (!confirmed) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/leads/${lead.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: `HTTP ${response.status}` }));
        throw new Error(error.message ?? `HTTP ${response.status}`);
      }
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Delete failed.');
      setDeleting(false);
    }
  }

  const isPending =
    lead.processingStatus === 'PENDING' || lead.processingStatus === 'PROCESSING';
  const isFailed = lead.processingStatus === 'FAILED';
  const cardImageAsset = lead.assets.find((a) => a.kind === 'CARD_IMAGE');
  const cardImageUrl = (cardImageAsset as (typeof cardImageAsset & { signedUrl?: string }) | undefined)?.signedUrl;
  const voiceNoteAsset = lead.assets.find((a) => a.kind === 'VOICE_NOTE');
  const voiceNoteUrl = (voiceNoteAsset as (typeof voiceNoteAsset & { signedUrl?: string }) | undefined)?.signedUrl;
  const writtenNotes = lead.extraction?.writtenNotes ?? [];
  const productsWanted = [...new Set([
    lead.insight?.interestedIn,
    ...(lead.insight?.requirements ?? []),
  ].filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.trim()))];

  const name = displayName(lead.extraction?.fullName);

  return (
    <div className="space-y-6 pb-16">
      {/* ── Back nav ── */}
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-body text-text-muted hover:text-text transition-colors duration-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-control"
        >
          <ArrowLeft size={16} strokeWidth={1.5} />
          Back to Dashboard
        </Link>
      </div>

      {/* ── Header ── */}
      <div className="flex items-start gap-4 flex-wrap">
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-title text-text">{name}</h1>
            <TemperaturePill value={lead.insight?.temperature ?? null} />
            {/* needsReview is a LeadSummary field only; not on the full Lead type */}
          </div>

          {lead.extraction?.companyName && (
            <p className="text-card-title text-text-muted">{lead.extraction.companyName}</p>
          )}

          <p className="text-label text-text-muted">
            Captured by {lead.capturedByName} · {absoluteTime(lead.capturedAt)}
          </p>

          {/* Score */}
          {lead.insight?.leadScore !== undefined && (
            <p className="text-label text-text-muted">
              Lead score:{' '}
              <span className="text-text font-medium tabular">{lead.insight.leadScore}</span>
              {lead.insight.scoreReason && (
                <span className="ml-1 text-text-muted">— {lead.insight.scoreReason}</span>
              )}
            </p>
          )}
        </div>

        {/* Card photo */}
        {cardImageUrl && (
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              aria-label="View card photo"
              className="relative block w-24 h-16 md:w-32 md:h-20 rounded-card overflow-hidden border border-border group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cardImageUrl}
                alt="Visiting card"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-tap flex items-center justify-center">
                <ZoomIn size={18} strokeWidth={1.5} className="text-white" />
              </div>
            </button>
          </div>
        )}
      </div>

      {/* ── Photo lightbox ── */}
      {photoOpen && cardImageUrl && (
        <dialog
          open
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 w-full h-full max-w-none max-h-none m-0 p-8 border-0"
          onClick={() => setPhotoOpen(false)}
          aria-label="Card photo lightbox"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cardImageUrl}
            alt="Visiting card (full size)"
            className="max-w-full max-h-full rounded-card object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </dialog>
      )}

      {/* ── PENDING state ── */}
      {isPending && (
        <div className="rounded-card bg-surface shadow-card px-6 py-5 space-y-3" aria-busy="true">
          <p className="text-body text-text-muted italic">Reading card…</p>
          <div className="space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-64" />
            <Skeleton className="h-4 w-36" />
          </div>
        </div>
      )}

      {/* ── FAILED state ── */}
      {isFailed && (
        <div className="rounded-card bg-surface shadow-card border border-danger/20 px-6 py-5 space-y-3">
          <div className="flex items-center gap-2 text-danger">
            <AlertCircle size={18} strokeWidth={1.5} />
            <p className="text-card-title">Couldn&apos;t read this card</p>
          </div>
          {lead.noteTranscript && (
            <p className="text-body text-text-muted">{lead.noteTranscript}</p>
          )}
          {/* Full error text — manager is allowed to see it. */}
          {lead.processingError && (
            <details>
              <summary className="text-label text-text-muted cursor-pointer select-none">
                Error detail
              </summary>
              <pre className="mt-2 text-label text-danger bg-danger/5 rounded-control p-3 whitespace-pre-wrap break-all">
                {lead.processingError}
              </pre>
            </details>
          )}
          {retryError && <p className="text-label text-danger">{retryError}</p>}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRetry}
            disabled={retrying}
          >
            <RefreshCw size={14} strokeWidth={1.5} className={retrying ? 'animate-spin' : ''} />
            {retrying ? 'Retrying…' : 'Retry extraction'}
          </Button>
        </div>
      )}

      {/* The salesperson's primary scan target: order/enquiry class and exact need. */}
      {!isPending && (lead.insight || writtenNotes.length > 0) && (
        <section
          aria-labelledby="sales-requirement-heading"
          className="rounded-card border-2 border-accent/25 bg-accent/5 px-6 py-5 shadow-card"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-control bg-accent/10 p-2 text-accent" aria-hidden>
              <PackageSearch size={22} strokeWidth={1.5} />
            </div>
            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="sales-requirement-heading" className="text-card-title text-text">Sales requirement</h2>
                <SalesIntentPill value={lead.insight?.intentType} />
              </div>

              {productsWanted.length > 0 && (
                <div>
                  <p className="text-label uppercase text-accent">Products / needs</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-card-title text-text">
                    {productsWanted.map((product) => <li key={product}>{product}</li>)}
                  </ul>
                </div>
              )}

              {lead.insight?.quantities?.length ? (
                <InsightList label="Quantity / specification" items={lead.insight.quantities} />
              ) : null}

              {lead.insight?.nextAction && (
                <div className="rounded-control bg-surface px-4 py-3">
                  <p className="text-label uppercase text-text-muted">Next sales action</p>
                  <p className="mt-0.5 text-body font-medium text-text">{lead.insight.nextAction}</p>
                </div>
              )}

              {lead.insight?.intentEvidence?.length ? (
                <InsightList label="Why this intent was assigned" items={lead.insight.intentEvidence} />
              ) : null}

              {writtenNotes.length > 0 && (
                <div className="rounded-control border border-warm/25 bg-warm/5 px-4 py-3">
                  <p className="text-label uppercase text-warm">Written on photo</p>
                  <ul className="mt-1 space-y-1 text-body font-medium text-text">
                    {writtenNotes.map((note) => <li key={note}>{note}</li>)}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Two-column layout on desktop ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">
        {/* Left column */}
        <div className="space-y-6">
          {/* ── Pipeline stage ── */}
          <section className="rounded-card bg-surface shadow-card px-6 py-5 space-y-3">
            <h2 className="text-card-title text-text">Pipeline stage</h2>
            <PipelineSteps
              value={lead.stage}
              onChange={handleStageChange}
            />
          </section>

          {/* ── Extraction fields ── */}
          {!isPending && (
            <section className="rounded-card bg-surface shadow-card px-6 py-5 space-y-4">
              <h2 className="text-card-title text-text">Card details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                <InlineField
                  label="Full name"
                  value={lead.extraction?.fullName ?? null}
                  onSave={(v) => patchExtraction('fullName', v)}
                />
                <InlineField
                  label="Job title"
                  value={lead.extraction?.jobTitle ?? null}
                  onSave={(v) => patchExtraction('jobTitle', v)}
                />
                <InlineField
                  label="Company"
                  value={lead.extraction?.companyName ?? null}
                  onSave={(v) => patchExtraction('companyName', v)}
                />
                <InlineField
                  label="Website / domain"
                  value={lead.extraction?.website ?? null}
                  onSave={(v) => patchExtraction('website', v || null)}
                />
                <InlineField
                  label="Phone(s)"
                  value={lead.extraction?.phones?.join(', ') ?? null}
                  placeholder="No phone found"
                  onSave={(v) =>
                    patchExtraction('phones', v.split(',').map((s) => s.trim()).filter(Boolean))
                  }
                />
                <InlineField
                  label="Email(s)"
                  value={lead.extraction?.emails?.join(', ') ?? null}
                  placeholder="No email found"
                  onSave={(v) =>
                    patchExtraction('emails', v.split(',').map((s) => s.trim()).filter(Boolean))
                  }
                />
                <InlineField
                  label="City"
                  value={lead.extraction?.city ?? null}
                  onSave={(v) => patchExtraction('city', v)}
                />
                <InlineField
                  label="State"
                  value={lead.extraction?.state ?? null}
                  onSave={(v) => patchExtraction('state', v)}
                />
                <InlineField
                  label="GSTIN"
                  value={lead.extraction?.gstin ?? null}
                  onSave={(v) => patchExtraction('gstin', v)}
                />
                <InlineField
                  label="Primary address"
                  value={lead.extraction?.addressFull ?? null}
                  onSave={(v) => patchExtraction('addressFull', v || null)}
                  multiline
                />
                <InlineField
                  label="All addresses"
                  value={lead.extraction?.addresses?.join('\n') || lead.extraction?.addressFull || null}
                  onSave={(v) => patchExtraction('addresses', v.split('\n').map((line) => line.trim()).filter(Boolean))}
                  multiline
                />
                <InlineField
                  label="Other relevant details"
                  value={lead.extraction?.otherRelevantDetails?.join('\n') || null}
                  onSave={(v) => patchExtraction('otherRelevantDetails', v.split('\n').map((line) => line.trim()).filter(Boolean))}
                  multiline
                />
              </div>

              {/* Raw card text — always below, distinct style */}
              {lead.extraction?.rawText && (
                <div className="border-t border-border pt-4 space-y-1.5">
                  <p className="text-label uppercase text-text-muted">Raw card text (audit trail)</p>
                  <p className="text-body text-text-muted font-mono text-[13px] whitespace-pre-wrap">
                    {lead.extraction.rawText}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* ── Conversation intelligence — AI brief first, transcript as audit trail ── */}
          {(lead.noteTranscript || lead.noteTranscriptEn || lead.insight) && !isPending && (
            <section className="rounded-card bg-surface shadow-card px-6 py-5 space-y-4">
              <h2 className="text-card-title text-text">Conversation intelligence</h2>

              {lead.insight && (
                <div className="space-y-4 rounded-control bg-accent/5 p-4">
                  <p className="text-label uppercase text-accent">AI meeting brief</p>

                  {lead.insight.summary && (
                    <p className="text-card-title text-text">{lead.insight.summary}</p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {lead.insight.interestedIn && (
                      <div>
                        <p className="text-label uppercase text-text-muted">Interested in</p>
                        <p className="text-body text-text">{lead.insight.interestedIn}</p>
                      </div>
                    )}
                    {lead.insight.painPoint && (
                      <div>
                        <p className="text-label uppercase text-text-muted">Pain point</p>
                        <p className="text-body text-text">{lead.insight.painPoint}</p>
                      </div>
                    )}
                    {lead.insight.budgetSignal && (
                      <div>
                        <p className="text-label uppercase text-text-muted">Budget signal</p>
                        <p className="text-body text-text">{lead.insight.budgetSignal}</p>
                      </div>
                    )}
                    {lead.insight.timeline && (
                      <div>
                        <p className="text-label uppercase text-text-muted">Timeline</p>
                        <p className="text-body text-text">{lead.insight.timeline}</p>
                      </div>
                    )}
                    {lead.insight.nextAction && (
                      <div>
                        <p className="text-label uppercase text-text-muted">Next action</p>
                        <p className="text-body text-text">{lead.insight.nextAction}</p>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <InsightList label="Requirements and specifications" items={lead.insight.requirements} />
                    <InsightList label="Quantities and dimensions" items={lead.insight.quantities} />
                    <InsightList label="Commercial signals" items={lead.insight.commercialSignals} />
                    <InsightList label="Constraints and objections" items={lead.insight.constraints} />
                    <InsightList label="Commitments" items={lead.insight.commitments} />
                    <InsightList label="Questions for follow-up" items={lead.insight.followUpQuestions} />
                  </div>

                  {lead.insight.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {lead.insight.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-label text-text-muted bg-surface-2 rounded-lg px-2 py-0.5"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <details className="rounded-control border border-border px-4 py-3">
                <summary className="cursor-pointer text-body text-text-muted">Verbatim transcription, translation, and recording</summary>
                <div className="mt-4 space-y-4">
                  {voiceNoteUrl && (
                    <div className="space-y-1.5">
                      <p className="text-label uppercase text-text-muted">Recorded voice note</p>
                      <audio className="w-full" controls preload="metadata" src={voiceNoteUrl}>
                        Your browser cannot play this voice note.
                      </audio>
                    </div>
                  )}
                  {lead.noteTranscript && (
                    <div className="space-y-1.5">
                      <p className="text-label uppercase text-text-muted">Original transcription</p>
                      <p className="whitespace-pre-wrap rounded-control bg-surface-2 px-4 py-3 text-body text-text">
                        {lead.noteTranscript}
                      </p>
                      {lead.noteLanguage && lead.noteLanguage !== 'en' && (
                        <p className="text-label text-text-muted">Language: {lead.noteLanguage}</p>
                      )}
                    </div>
                  )}
                  {lead.noteTranscriptEn && lead.noteTranscriptEn !== lead.noteTranscript && (
                    <div className="space-y-1.5">
                      <p className="text-label uppercase text-text-muted">English translation</p>
                      <p className="whitespace-pre-wrap rounded-control bg-surface-2/50 px-4 py-3 text-body text-text-muted">
                        {lead.noteTranscriptEn}
                      </p>
                    </div>
                  )}
                </div>
              </details>
            </section>
          )}

          {/* ── Action buttons ── */}
          <section className="rounded-card bg-surface shadow-card px-6 py-5 space-y-3">
            <h2 className="text-card-title text-text">Actions</h2>
            <ActionButtons lead={lead} />
            {lead.processingStatus === 'DONE' && erpDetails && (
              <ErpnextApproval key={lead.id + erpDetails.updatedAt} leadId={lead.id} revision={Date.parse(erpDetails.updatedAt)}
                fullName={erpDetails.fullName} companyName={erpDetails.companyName}
                phone={erpDetails.primaryPhone} email={erpDetails.primaryEmail}
                defaultInterest={lead.insight?.interestedIn ?? null} />
            )}
          </section>

          {/* ── Activity timeline ── */}
          <section className="rounded-card bg-surface shadow-card px-6 py-5">
            <ActivityTimeline
              activities={lead.activities}
              onAddNote={handleAddNote}
            />
          </section>
        </div>

        {/* Right column — sidebar info on desktop */}
        <div className="space-y-4">
          {/* Duplicate warning */}
          {lead.duplicateOfLeadId && (
            <div className="rounded-card bg-warm/8 border border-warm/20 px-5 py-4 space-y-1.5">
              <p className="text-card-title text-warm">Possible duplicate</p>
              <p className="text-body text-text-muted">
                This lead may share a phone or email with another contact.
              </p>
              <Link
                href={`/leads/${lead.duplicateOfLeadId}`}
                className="text-label text-accent underline"
              >
                View original lead
              </Link>
            </div>
          )}

          {/* Meta info */}
          <div className="rounded-card bg-surface shadow-card px-5 py-4 space-y-3">
            <h3 className="text-card-title text-text">Details</h3>
            <dl className="space-y-2">
              <div>
                <dt className="text-label uppercase text-text-muted">Captured by</dt>
                <dd className="text-body text-text">{lead.capturedByName}</dd>
              </div>
              <div>
                <dt className="text-label uppercase text-text-muted">Captured at</dt>
                <dd className="text-body text-text">{absoluteTime(lead.capturedAt)}</dd>
              </div>
              <div>
                <dt className="text-label uppercase text-text-muted">Processing</dt>
                <dd
                  className={cn(
                    'text-body',
                    lead.processingStatus === 'DONE'
                      ? 'text-success'
                      : lead.processingStatus === 'FAILED'
                      ? 'text-danger'
                      : 'text-text-muted',
                  )}
                >
                  {lead.processingStatus}
                  {lead.processedAt && (
                    <span className="ml-1 text-text-muted">
                      · {absoluteTime(lead.processedAt)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-label uppercase text-text-muted">Stage</dt>
                <dd className="text-body text-text">{lead.stage}</dd>
              </div>
              {lead.processingStatus === 'DONE' && (
                <div>
                  <dt className="text-label uppercase text-text-muted">BOP360 sync</dt>
                  <dd className="text-body text-text">
                    <Bop360SyncState
                      status={lead.bop360Sync?.status ?? null}
                      reason={lead.bop360Sync?.lastError ?? null}
                    />
                    {lead.bop360Sync?.status === 'FAILED' && (
                      <span className="mt-1.5 flex flex-col items-start gap-1">
                        {syncError && <span className="text-label text-danger">{syncError}</span>}
                        <Button variant="secondary" size="sm" onClick={handleBop360Retry} disabled={syncRetrying}>
                          <RefreshCw size={14} strokeWidth={1.5} className={syncRetrying ? 'animate-spin' : ''} />
                          {syncRetrying ? 'Retrying…' : 'Retry BOP360 sync'}
                        </Button>
                      </span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="rounded-card border border-danger/20 bg-surface px-5 py-4 space-y-3">
            <h3 className="text-card-title text-danger">Delete lead</h3>
            <p className="text-body text-text-muted">Removes this CardDesk record and its media and history. Previously approved ERPNext copies remain queued or linked.</p>
            {deleteError && <p className="text-label text-danger">{deleteError}</p>}
            <Button variant="secondary" size="sm" onClick={handleDelete} disabled={deleting}>
              <Trash2 size={14} strokeWidth={1.5} />
              {deleting ? 'Deleting…' : 'Delete lead'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
