import type { SalesIntent } from '@/types';
import { cn } from '@/lib/utils';

/**
 * Commercial intent, as a chip. Single-record surfaces only — the lead table renders the
 * same value as plain text, coloured only for order-class intent.
 *
 * Order classes are the one intent worth a semantic colour: a confirmed order is money
 * on the table and everything else is a conversation. Enquiry and interest classes stay
 * neutral so the two order chips are the only green on the screen.
 *
 * Sentence case and no border. The previous version was uppercase inside a 1px ring,
 * which made six different intents look like six equally urgent alarms.
 */

const LABELS: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'Confirmed order',
  SOFT_ORDER: 'Soft order',
  HOT_ENQUIRY: 'Hot enquiry',
  ENQUIRY: 'Product enquiry',
  GENERAL_INTEREST: 'General interest',
  NO_CLEAR_INTENT: 'No clear intent',
};

const TONES: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'bg-success/12 text-success',
  SOFT_ORDER: 'bg-success/12 text-success',
  HOT_ENQUIRY: 'bg-hot/12 text-hot',
  ENQUIRY: 'bg-surface-2 text-text-secondary',
  GENERAL_INTEREST: 'bg-surface-2 text-text-muted',
  NO_CLEAR_INTENT: 'bg-surface-2 text-text-muted',
};

export function SalesIntentPill({ value }: { value: SalesIntent | null | undefined }) {
  if (!value || !LABELS[value]) return null;
  return (
    <span className={cn('inline-flex items-center rounded-control px-2 py-0.5 text-meta font-medium', TONES[value])}>
      {LABELS[value]}
    </span>
  );
}
