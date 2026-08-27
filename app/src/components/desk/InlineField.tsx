'use client';

/**
 * Inline field editor — tap once to edit, save on blur or Enter.
 *
 * Every extraction field in the lead detail is editable inline in one tap, because
 * extraction *will* be wrong sometimes (SPEC — lead detail). The editor replaces the
 * display value with an input of the same visual weight — the manager barely notices
 * they are in edit mode.
 *
 * Null-safe: `value` is null when the field was not extracted.
 */

import { useState, useRef, useEffect } from 'react';
import { Check, X, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';

export function InlineField({
  label,
  value,
  onSave,
  placeholder = 'Not extracted',
  multiline,
  disabled,
}: {
  label: string;
  value: string | null;
  onSave?: (next: string) => Promise<void>;
  placeholder?: string;
  multiline?: boolean;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  // Sync draft when value changes externally (e.g. after a save round-trip)
  useEffect(() => {
    if (!editing) setDraft(value ?? '');
  }, [value, editing]);

  function startEdit() {
    if (disabled || !onSave) return;
    setDraft(value ?? '');
    setEditing(true);
    setError(null);
  }

  async function commitEdit() {
    if (!onSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function cancelEdit() {
    setDraft(value ?? '');
    setEditing(false);
    setError(null);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !multiline) {
      e.preventDefault();
      commitEdit();
    }
    if (e.key === 'Escape') cancelEdit();
  }

  useEffect(() => {
    if (editing) {
      // Small delay so the element is mounted before focusing
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [editing]);

  const sharedInputClass = cn(
    'w-full bg-transparent border-0 border-b-2 border-accent rounded-none',
    'text-body text-text px-0 py-1',
    'focus:outline-none focus:border-accent',
    'resize-none',
  );

  return (
    <div className="space-y-0.5 group">
      {/* Field label */}
      <label className="block text-meta text-text-muted">{label}</label>

      {editing ? (
        <div className="flex items-start gap-2">
          {multiline ? (
            <textarea
              ref={inputRef as React.RefObject<HTMLTextAreaElement>}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={3}
              disabled={saving}
              className={sharedInputClass}
              aria-label={label}
            />
          ) : (
            <input
              ref={inputRef as React.RefObject<HTMLInputElement>}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={saving}
              className={sharedInputClass}
              aria-label={label}
            />
          )}

          <div className="flex gap-1 shrink-0 mt-0.5">
            <button
              type="button"
              onClick={commitEdit}
              disabled={saving}
              aria-label="Save"
              className="text-success hover:text-success/80 transition-colors duration-pop ease-out disabled:opacity-40"
            >
              <Check size={16} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              aria-label="Cancel"
              className="text-text-muted hover:text-text transition-colors duration-pop ease-out"
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            'flex items-center gap-2 py-1',
            onSave && !disabled ? 'cursor-text' : '',
          )}
          onClick={startEdit}
          role={onSave && !disabled ? 'button' : undefined}
          tabIndex={onSave && !disabled ? 0 : undefined}
          onKeyDown={(e) => e.key === 'Enter' && startEdit()}
          aria-label={onSave ? `Edit ${label}` : label}
        >
          <span
            className={cn(
              'text-body flex-1',
              value ? 'text-text' : 'text-text-muted italic',
            )}
          >
            {value ?? placeholder}
          </span>
          {onSave && !disabled && (
            <Pencil
              size={14}
              strokeWidth={1.5}
              className="text-text-muted opacity-0 group-hover:opacity-100 transition-opacity duration-pop ease-out shrink-0"
              aria-hidden
            />
          )}
        </div>
      )}

      {/* Inline save error */}
      {error && (
        <p className="text-meta text-danger">{error}</p>
      )}
    </div>
  );
}
