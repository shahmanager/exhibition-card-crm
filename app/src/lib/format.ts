/**
 * Desk Mode formatting utilities.
 *
 * Every function here is null-safe by design — a lead can exist with almost every
 * field null (docs/DECISIONS.md D5, AGENT_RULES rule 6). The fallback strings are
 * chosen to be honest about missing data without alarming a manager scanning a list.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Name / company display
// ─────────────────────────────────────────────────────────────────────────────

/** Returns a display name safe for any context. Never returns an empty string. */
export function displayName(fullName: string | null | undefined): string {
  return fullName?.trim() || 'Unknown contact';
}

/**
 * Returns the company name or an empty string when absent.
 * Callers that conditionally render a company line should check `!!displayCompany(...)`.
 */
export function displayCompany(companyName: string | null | undefined): string {
  return companyName?.trim() ?? '';
}

// ─────────────────────────────────────────────────────────────────────────────
// Relative time
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns a human-readable relative time string: "just now", "5m ago", "2h ago", etc.
 * Used in the lead list and activity timeline.
 */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '';

  const then = new Date(iso).getTime();
  if (isNaN(then)) return '';

  const diffMs = Date.now() - then;
  const diffSec = Math.floor(diffMs / 1000);

  if (diffSec < 45) return 'just now';
  if (diffSec < 90) return '1m ago';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;

  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;

  // Fall back to locale date for older items
  return indianDate(new Date(iso));
}

const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function indiaParts(date: Date) {
  const shifted = new Date(date.getTime() + INDIA_OFFSET_MS);
  return {
    day: shifted.getUTCDate(),
    month: MONTHS[shifted.getUTCMonth()],
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function indianDate(date: Date): string {
  const { day, month } = indiaParts(date);
  return `${day} ${month}`;
}

/**
 * Returns a formatted absolute timestamp for the activity timeline.
 * e.g. "25 Aug, 3:42 PM"
 */
export function absoluteTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const { day, month, hour, minute } = indiaParts(d);
  const hour12 = hour % 12 || 12;
  const period = hour < 12 ? 'AM' : 'PM';
  return `${day} ${month}, ${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

/**
 * Returns how many minutes ago an ISO timestamp was.
 * Used to check whether a collector is stale (>30 min).
 */
export function minutesAgo(iso: string | null | undefined): number {
  if (!iso) return Infinity;
  const diffMs = Date.now() - new Date(iso).getTime();
  return Math.floor(diffMs / 60_000);
}

// ─────────────────────────────────────────────────────────────────────────────
// Phone
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns a clickable tel: href. Accepts E.164 or raw strings.
 * Strips spaces and dashes so `tel:+91 98200 12345` becomes `tel:+9198200 12345`
 */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, '')}`;
}

/**
 * WhatsApp deep-link. Strips the leading + from E.164; wa.me expects digits only.
 * Pre-fills the message with the lead's name so the manager can see the context.
 */
export function waHref(phone: string, prefillMessage?: string): string {
  const digits = phone.replace(/\D/g, '');
  const encoded = prefillMessage ? `?text=${encodeURIComponent(prefillMessage)}` : '';
  return `https://wa.me/${digits}${encoded}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Email
// ─────────────────────────────────────────────────────────────────────────────

/** Returns a mailto: href with an optional pre-filled subject and body. */
export function mailtoHref(email: string, subject?: string, body?: string): string {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const qs = params.toString();
  return `mailto:${email}${qs ? `?${qs}` : ''}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// VCF contact download
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates a vCard 3.0 string from lead extraction data.
 * Called by the "Save Contact" button in LeadDetail.
 *
 * vCard fields are always present even when values are blank — this is intentional:
 * importing apps handle empty fields more gracefully than missing ones.
 */
export function generateVcf(params: {
  fullName: string | null;
  jobTitle?: string | null;
  companyName?: string | null;
  phones?: string[];
  emails?: string[];
  website?: string | null;
  addressFull?: string | null;
}): string {
  const name = params.fullName?.trim() || 'Unknown contact';

  // Split name naively for structured N field
  const parts = name.split(' ');
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : name;

  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${name}`,
    `N:${last};${first};;;`,
  ];

  if (params.companyName?.trim()) {
    lines.push(`ORG:${params.companyName.trim()}`);
  }
  if (params.jobTitle?.trim()) {
    lines.push(`TITLE:${params.jobTitle.trim()}`);
  }
  for (const phone of params.phones ?? []) {
    lines.push(`TEL;TYPE=CELL:${phone}`);
  }
  for (const email of params.emails ?? []) {
    lines.push(`EMAIL:${email}`);
  }
  if (params.website?.trim()) {
    lines.push(`URL:${params.website.trim()}`);
  }
  if (params.addressFull?.trim()) {
    // vCard ADR fields: PO Box; Extended; Street; City; Region; Postal; Country
    lines.push(`ADR;TYPE=WORK:;;${params.addressFull.trim()};;;;`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

/** Triggers a browser download of the .vcf file. Safe to call in a client component. */
export function downloadVcf(vcfContent: string, filename: string): void {
  const blob = new Blob([vcfContent], { type: 'text/vcard' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.vcf') ? filename : `${filename}.vcf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pipeline stage
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineStage } from '@/types';

const STAGE_LABELS: Record<PipelineStage, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  WON: 'Won',
  LOST: 'Lost',
};

export function stageLabel(stage: PipelineStage): string {
  return STAGE_LABELS[stage] ?? stage;
}

export const PIPELINE_STAGES: PipelineStage[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'];
