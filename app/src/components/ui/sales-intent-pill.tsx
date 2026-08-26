import type { SalesIntent } from '@/types';
import { cn } from '@/lib/utils';

const LABELS: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'Confirmed order',
  SOFT_ORDER: 'Soft order',
  HOT_ENQUIRY: 'Hot enquiry',
  ENQUIRY: 'Product enquiry',
  GENERAL_INTEREST: 'General interest',
  NO_CLEAR_INTENT: 'No clear intent',
};

const STYLES: Record<SalesIntent, string> = {
  CONFIRMED_ORDER: 'border-success/30 bg-success/10 text-success',
  SOFT_ORDER: 'border-accent/30 bg-accent/10 text-accent',
  HOT_ENQUIRY: 'border-hot/30 bg-hot/10 text-hot',
  ENQUIRY: 'border-warm/30 bg-warm/10 text-warm',
  GENERAL_INTEREST: 'border-border bg-surface-2 text-text-muted',
  NO_CLEAR_INTENT: 'border-border bg-surface-2 text-text-muted',
};

export function SalesIntentPill({ value }: { value: SalesIntent | null | undefined }) {
  if (!value || !LABELS[value]) return null;
  return (
    <span className={cn('inline-flex rounded-lg border px-2 py-0.5 text-label uppercase', STYLES[value])}>
      {LABELS[value]}
    </span>
  );
}
