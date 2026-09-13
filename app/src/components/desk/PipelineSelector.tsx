'use client';

/**
 * Pipeline stage selector.
 *
 * NEW → CONTACTED → QUALIFIED → WON / LOST.
 * Used in the lead detail (full size) and the dense table (compact mode).
 *
 * Each stage uses a subtly distinct colour so a manager scanning a list can orient
 * instantly. Only the SPEC_DESIGN tokens are used — the accent for active, muted text
 * for inactive — no extra colours introduced.
 */

import { useState } from 'react';
import type { PipelineStage } from '@/types';
import { stageLabel, PIPELINE_STAGES } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

/** Stage colour classes — uses only the approved tokens from globals.css. */
function stageColour(stage: PipelineStage, selected: boolean): string {
  if (!selected) return 'text-text-muted hover:text-text';
  switch (stage) {
    case 'WON':
      return 'text-success';
    case 'LOST':
      return 'text-danger';
    case 'NEW':
      return 'text-text-muted';
    default:
      return 'text-accent';
  }
}

export function PipelineSelector({
  value,
  onChange,
  disabled,
  compact,
}: {
  value: PipelineStage;
  onChange: (stage: PipelineStage) => void;
  disabled?: boolean;
  /** Compact mode for table cells — smaller text, no label */
  compact?: boolean;
}) {
  return (
    <div className="relative inline-block">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as PipelineStage)}
        disabled={disabled}
        aria-label="Pipeline stage"
        className={cn(
          'focus-ring cursor-pointer appearance-none rounded-control border border-border bg-surface pr-7',
          'transition-colors duration-pop ease-out hover:border-border-strong',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // `focus-ring` rather than a `focus:ring-*` box-shadow: the shared outline is
          // the product's one focus treatment, and unlike a ring it is not clipped by an
          // ancestor's overflow — which is what hid this control's focus state inside
          // the table's `overflow-x-auto` wrapper.
          compact ? 'h-7 px-2 py-1 text-meta' : 'h-11 px-3 text-body',
          stageColour(value, true),
        )}
      >
        {PIPELINE_STAGES.map((stage) => (
          <option key={stage} value={stage}>
            {stageLabel(stage)}
          </option>
        ))}
      </select>
      <ChevronDown
        size={12}
        strokeWidth={2}
        className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-text-muted"
        aria-hidden
      />
    </div>
  );
}

/**
 * Full segmented pipeline selector for the lead detail page.
 * Shows all stages as clickable buttons — easier to hit in one tap than a dropdown.
 */
export function PipelineSteps({
  value,
  onChange,
  disabled,
}: {
  value: PipelineStage;
  onChange: (stage: PipelineStage) => void;
  disabled?: boolean;
}) {
  const [saving, setSaving] = useState(false);

  async function handleClick(stage: PipelineStage) {
    if (stage === value || disabled || saving) return;
    setSaving(true);
    try {
      await Promise.resolve(onChange(stage));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="group" aria-label="Pipeline stage" className="flex flex-wrap gap-2">
      {PIPELINE_STAGES.map((stage) => {
        const active = stage === value;
        const isWon = stage === 'WON';
        const isLost = stage === 'LOST';
        return (
          <button
            key={stage}
            type="button"
            onClick={() => handleClick(stage)}
            disabled={disabled || saving}
            aria-pressed={active}
            className={cn(
              'focus-ring rounded-control px-4 py-2 text-body-sm transition-colors duration-pop ease-out',
              'disabled:opacity-50',
              active
                ? isWon
                  ? 'bg-success text-white'
                  : isLost
                  ? 'bg-danger text-white'
                  : 'bg-accent text-accent-fg'
                : 'bg-surface-2 text-text-muted hover:text-text hover:bg-surface-2/70',
            )}
          >
            {stageLabel(stage)}
          </button>
        );
      })}
    </div>
  );
}
