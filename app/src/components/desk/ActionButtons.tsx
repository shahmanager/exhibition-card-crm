'use client';

/**
 * Action buttons for the lead detail: Call, WhatsApp, Email, Save Contact, Draft follow-up.
 *
 * IMPORTANT: Nothing sends automatically. "Draft follow-up" calls the server endpoint
 * which returns text only — the manager copies it or taps the prefilled link. This is
 * by spec: `POST /api/leads/[id]/draft-followup` → generates text only. Sends nothing.
 *
 * Buttons are only rendered when the required data is present (e.g. phone for Call).
 * The VCF download happens entirely in the browser — no network call.
 */

import { useState } from 'react';
import { Phone, MessageCircle, Mail, UserPlus, Wand2, Copy, Check } from 'lucide-react';
import type { Lead } from '@/types';
import { Button } from '@/components/ui/button';
import { telHref, waHref, mailtoHref, generateVcf, downloadVcf, displayName } from '@/lib/format';
import { cn } from '@/lib/utils';

function ActionButton({
  href,
  onClick,
  icon: Icon,
  label,
  variant = 'secondary',
}: {
  href?: string;
  onClick?: () => void;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const cls = cn(
    'inline-flex items-center gap-2 rounded-control px-4 h-10 text-body font-medium',
    'transition-all duration-tap ease-out active:scale-[0.97]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1',
    variant === 'primary' && 'bg-accent text-accent-fg hover:bg-accent/90',
    variant === 'secondary' && 'bg-surface-2 text-text hover:bg-surface-2/70',
    variant === 'ghost' && 'text-text-muted hover:bg-surface-2 hover:text-text',
  );

  if (href) {
    return (
      <a href={href} className={cls} target="_blank" rel="noopener noreferrer">
        <Icon size={16} strokeWidth={1.5} />
        {label}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={cls}>
      <Icon size={16} strokeWidth={1.5} />
      {label}
    </button>
  );
}

export function ActionButtons({ lead }: { lead: Lead }) {
  const [draftText, setDraftText] = useState<{ whatsapp: string; email: { subject: string; body: string } } | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const phones = lead.extraction?.phones ?? [];
  const emails = lead.extraction?.emails ?? [];
  const primaryPhone = phones[0];
  const primaryEmail = emails[0];
  const name = displayName(lead.extraction?.fullName);

  // VCF download — browser-only, no network
  function handleSaveContact() {
    const vcf = generateVcf({
      fullName: lead.extraction?.fullName ?? null,
      jobTitle: lead.extraction?.jobTitle ?? null,
      companyName: lead.extraction?.companyName ?? null,
      phones,
      emails,
      website: lead.extraction?.website ?? null,
      addressFull: lead.extraction?.addressFull ?? null,
    });
    const filename = (lead.extraction?.fullName ?? 'contact').replace(/\s+/g, '_');
    downloadVcf(vcf, filename);
  }

  // Draft follow-up — server returns editable text only; nothing sends automatically.
  async function handleDraftFollowup() {
    setDrafting(true);
    setDraftError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/draft-followup`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(err.message ?? `HTTP ${res.status}`);
      }
      const data = await res.json();
      setDraftText(data);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Draft failed');
    } finally {
      setDrafting(false);
    }
  }

  async function handleCopyDraft(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      {/* Primary action buttons */}
      <div className="flex flex-wrap gap-2">
        {/* Call */}
        {primaryPhone && (
          <ActionButton
            href={telHref(primaryPhone)}
            icon={Phone}
            label="Call"
            variant="secondary"
          />
        )}

        {/* WhatsApp */}
        {primaryPhone && (
          <ActionButton
            href={waHref(primaryPhone, `Hi ${name}, `)}
            icon={MessageCircle}
            label="WhatsApp"
            variant="secondary"
          />
        )}

        {/* Email */}
        {primaryEmail && (
          <ActionButton
            href={mailtoHref(primaryEmail)}
            icon={Mail}
            label="Email"
            variant="secondary"
          />
        )}

        {/* Save Contact */}
        {(phones.length > 0 || emails.length > 0) && (
          <ActionButton
            onClick={handleSaveContact}
            icon={UserPlus}
            label="Save Contact"
            variant="secondary"
          />
        )}

        {/* Draft follow-up */}
        <ActionButton
          onClick={handleDraftFollowup}
          icon={Wand2}
          label={drafting ? 'Drafting…' : 'Draft follow-up'}
          variant="ghost"
        />
      </div>

      {/* Draft error */}
      {draftError && (
        <p className="text-label text-danger">{draftError}</p>
      )}

      {/* Draft output — editable box with copy */}
      {draftText && (
        <div className="space-y-3 rounded-card bg-surface-2 px-5 py-4">
          <p className="text-label uppercase text-text-muted">Draft follow-up</p>

          {/* WhatsApp message */}
          <div className="space-y-1.5">
            <p className="text-label text-text-muted">WhatsApp</p>
            <div className="relative">
              <textarea
                defaultValue={draftText.whatsapp}
                rows={4}
                className="w-full bg-surface border border-border rounded-control px-4 py-3 text-body text-text resize-y focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                aria-label="Draft WhatsApp message"
              />
            </div>
            <div className="flex gap-2">
              <ActionButton
                href={primaryPhone ? waHref(primaryPhone, draftText.whatsapp) : undefined}
                icon={MessageCircle}
                label="Open in WhatsApp"
                variant="secondary"
              />
              <button
                type="button"
                onClick={() => handleCopyDraft(draftText.whatsapp)}
                className="inline-flex items-center gap-1.5 px-3 h-10 rounded-control text-label text-text-muted hover:text-text bg-surface hover:bg-surface-2 transition-all duration-tap"
                aria-label="Copy WhatsApp draft"
              >
                {copied ? <Check size={14} strokeWidth={2} className="text-success" /> : <Copy size={14} strokeWidth={1.5} />}
                Copy
              </button>
            </div>
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <p className="text-label text-text-muted">Email</p>
            <input
              type="text"
              defaultValue={draftText.email.subject}
              className="w-full bg-surface border border-border rounded-control px-4 h-10 text-body text-text focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
              aria-label="Email subject"
            />
            <textarea
              defaultValue={draftText.email.body}
              rows={5}
              className="w-full bg-surface border border-border rounded-control px-4 py-3 text-body text-text resize-y focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
              aria-label="Email body"
            />
            {primaryEmail && (
              <ActionButton
                href={mailtoHref(primaryEmail, draftText.email.subject, draftText.email.body)}
                icon={Mail}
                label="Open in email client"
                variant="secondary"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
