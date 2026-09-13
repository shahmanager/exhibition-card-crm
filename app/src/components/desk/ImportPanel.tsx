'use client';

/**
 * The import interaction: choose what the file is, pick it, review the plan, confirm.
 *
 * Two decisions worth recording.
 *
 * The file is read in the browser with `File.text()` and posted as a string, rather than
 * uploaded as multipart. It keeps the API a plain JSON endpoint that the future Tally
 * relay can post to unchanged, and at the sizes involved — a few megabytes of CSV — the
 * difference is not measurable. It would be the wrong call for a photo; it is the right
 * one for a spreadsheet.
 *
 * The confirm button is disabled until a preview has been seen. Not merely discouraged:
 * there is no path through this component that writes to the database without the plan
 * having been rendered first.
 */

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, FileSpreadsheet, Info } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Kind = 'CUSTOMERS' | 'ORDERS';

interface ColumnHelp {
  hint: string;
  required: boolean;
  example: string;
}

interface Preview {
  kind: Kind;
  counts: { read: number; create: number; alreadyKnown: number; rejected: number };
  warnings: string[];
  warningsTotal: number;
  problems: { line: number; reason: string }[];
  problemsTotal: number;
  problemsShown: number;
  dateOrder: string;
  dateOrderAssumed: boolean;
  applied?: { created: number; updated: number; skipped: number; failures: { line: number; reason: string }[] };
  nextFrom?: number | null;
  totalRows?: number;
}

export function ImportPanel({
  customerColumns,
  orderColumns,
}: {
  customerColumns: ColumnHelp[];
  orderColumns: ColumnHelp[];
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const [kind, setKind] = useState<Kind>('CUSTOMERS');
  const [fileName, setFileName] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const columns = kind === 'CUSTOMERS' ? customerColumns : orderColumns;
  const done = Boolean(preview?.applied);

  function reset() {
    setPreview(null);
    setError(null);
    setProgress(null);
  }

  async function choose(file: File | undefined) {
    reset();
    if (!file) return;
    setFileName(file.name);
    try {
      const text = await file.text();
      setCsv(text);
      await send(text, false);
    } catch {
      setError('That file could not be read. If it is open in Excel, close it and try again.');
    }
  }

  /**
   * Preview is one request. A commit is as many as the file needs.
   *
   * The loop lives here rather than on the server because a single request cannot write
   * four thousand rows inside any runtime's budget. Each round trip writes a bounded
   * chunk and reports where it got to; the totals below accumulate across them, so a
   * client watching the screen sees one import rather than forty.
   *
   * A failed chunk stops the loop and keeps what is already written. That is safe
   * precisely because the operation is idempotent: re-running the same file finishes it
   * and cannot double anything. Saying so on screen matters — otherwise a partial import
   * looks like data loss.
   */
  async function send(contents: string, commit: boolean) {
    setBusy(true);
    setError(null);

    const totals = { created: 0, updated: 0, skipped: 0, failures: [] as { line: number; reason: string }[] };
    let from = 0;

    try {
      for (;;) {
        const res = await fetch('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, csv: contents, commit, from }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          // The server's own message names the column, the line or the conflict. A
          // generic "import failed" would throw away the only thing that makes this
          // fixable.
          setError(
            from > 0
              ? `${data?.message ?? `The import failed (${res.status}).`} ${totals.created} rows were already saved — importing the same file again will finish it without duplicating anything.`
              : (data?.message ?? `The import failed (${res.status}).`),
          );
          if (from === 0) setPreview(null);
          return;
        }

        const page = data as Preview;
        if (!commit) {
          setPreview(page);
          return;
        }

        totals.created += page.applied?.created ?? 0;
        totals.updated += page.applied?.updated ?? 0;
        totals.skipped += page.applied?.skipped ?? 0;
        totals.failures.push(...(page.applied?.failures ?? []));

        const total = page.totalRows ?? 0;
        const done = (page.nextFrom ?? total) || total;
        setProgress({ done, total });
        setPreview({ ...page, applied: { ...totals } });

        if (page.nextFrom === null || page.nextFrom === undefined) break;
        from = page.nextFrom;
      }
      if (commit) router.refresh();
    } catch {
      setError(
        from > 0
          ? `Lost the connection partway through. ${totals.created} rows were saved — importing the same file again will finish it without duplicating anything.`
          : 'Cannot reach the server. Check your internet connection.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-label="What kind of file" className="rounded-card border border-border bg-surface px-5 py-4">
        <p className="text-card-title text-text">What is in this file?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['CUSTOMERS', 'ORDERS'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setKind(option);
                reset();
              }}
              aria-pressed={kind === option}
              className={cn(
                'focus-ring rounded-control border px-4 py-2 text-body-sm transition-colors duration-pop ease-out',
                kind === option
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface-2 text-text-secondary hover:text-text',
              )}
            >
              {option === 'CUSTOMERS' ? 'A customer list' : 'Invoices or orders'}
            </button>
          ))}
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {columns.map((column) => (
            <div key={column.example} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-b-0">
              <dt className="text-body-sm text-text-secondary">
                {column.hint}
                {column.required && <span className="ml-1.5 text-meta text-warm">required</span>}
              </dt>
              <dd className="tabular text-meta text-text-muted">{column.example}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 max-w-prose text-meta text-text-muted">
          Column names are matched loosely — <span className="tabular">Party Name</span>,{' '}
          <span className="tabular">customer_name</span> and{' '}
          <span className="tabular">Ledger Name</span> all work. Nothing needs renaming.
        </p>
      </section>

      <section aria-label="Choose a file" className="rounded-card border border-border bg-surface px-5 py-4">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv,text/plain"
          className="sr-only"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => fileInput.current?.click()} disabled={busy}>
            <FileSpreadsheet size={16} strokeWidth={1.75} />
            {busy ? 'Reading…' : 'Choose a CSV file'}
          </Button>
          {fileName && <span className="truncate text-body-sm text-text-secondary">{fileName}</span>}
        </div>
        <p className="mt-2 text-meta text-text-muted">
          Save as CSV from Excel or Tally. Nothing is written until you confirm.
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded-card border border-danger/30 bg-danger/10 px-5 py-4 text-body text-danger">
          {error}
        </p>
      )}

      {preview && (
        <section aria-label="What will happen" className="rounded-card border border-border-strong bg-surface px-5 py-4">
          <p className="text-card-title text-text">
            {done ? 'Imported' : 'Before anything is written'}
          </p>

          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
            <Figure label="Rows read" value={preview.counts.read} />
            <Figure label={done ? 'Created' : 'Will be created'} value={preview.applied?.created ?? preview.counts.create} />
            <Figure label={done ? 'Updated' : 'Already known'} value={preview.applied?.updated ?? preview.counts.alreadyKnown} />
            {done && <Figure label="Unchanged" value={preview.applied?.skipped ?? 0} />}
            <Figure label="Rejected" value={preview.counts.rejected} tone={preview.counts.rejected ? 'warn' : 'quiet'} />
          </dl>

          {preview.kind === 'ORDERS' && (
            <p className="mt-3 text-body-sm text-text-secondary">
              Dates read as{' '}
              <span className="font-medium text-text">
                {preview.dateOrder === 'DMY' ? 'day-month-year' : preview.dateOrder === 'MDY' ? 'month-day-year' : 'unknown'}
              </span>
              {preview.dateOrderAssumed ? ' — assumed, because nothing in the file settles it.' : '.'}
            </p>
          )}

          {preview.warnings.length > 0 && (
            <ul className="mt-3 space-y-1">
              {preview.warnings.map((warning) => (
                <li key={warning} className="flex items-start gap-2 text-body-sm text-text-secondary">
                  <Info size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warm" aria-hidden />
                  {warning}
                </li>
              ))}
              {preview.warningsTotal > preview.warnings.length && (
                <li className="text-meta text-text-muted">
                  and {preview.warningsTotal - preview.warnings.length} more.
                </li>
              )}
            </ul>
          )}

          {preview.problems.length > 0 && (
            <div className="mt-4">
              <p className="flex items-center gap-2 text-body-sm text-text">
                <AlertTriangle size={14} strokeWidth={1.75} className="text-hot" aria-hidden />
                {preview.problemsTotal} row{preview.problemsTotal === 1 ? '' : 's'} cannot be read
                {preview.problemsTotal > preview.problemsShown &&
                  ` — showing the first ${preview.problemsShown}`}
              </p>
              <ul className="mt-2 max-h-64 overflow-y-auto rounded-control bg-surface-2 px-3 py-2">
                {preview.problems.map((problem) => (
                  <li key={problem.line} className="py-0.5 text-body-sm text-text-secondary">
                    <span className="tabular text-text-muted">Line {problem.line}</span> — {problem.reason}
                  </li>
                ))}
              </ul>
              <p className="mt-2 max-w-prose text-meta text-text-muted">
                These rows are skipped. Everything else still imports — fix them in the
                spreadsheet and import the same file again, which will not duplicate what
                is already in.
              </p>
            </div>
          )}

          {preview.applied?.failures.length ? (
            <p className="mt-3 text-body-sm text-danger">
              {preview.applied.failures.length} row(s) could not be saved. The first is line{' '}
              {preview.applied.failures[0].line}: {preview.applied.failures[0].reason}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {!done && (
              <>
              <Button
                type="button"
                disabled={busy || !csv || preview.counts.create + preview.counts.alreadyKnown === 0}
                onClick={() => csv && void send(csv, true)}
              >
                {busy
                  ? progress
                    ? `Importing… ${progress.done} of ${progress.total}`
                    : 'Importing…'
                  : `Import ${preview.counts.create + preview.counts.alreadyKnown} row(s)`}
              </Button>
              {busy && progress && progress.total > 0 && (
                <div
                  className="h-1.5 w-40 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuenow={progress.done}
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-label="Import progress"
                >
                  <div
                    className="h-full bg-accent transition-[width] duration-pop ease-out"
                    style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                  />
                </div>
              )}
              </>
            )}
            {done && (
              <a
                href={preview.kind === 'CUSTOMERS' ? '/customers' : '/customers'}
                className="focus-ring rounded-control text-body-sm text-accent underline-offset-2 hover:underline"
              >
                See your customers
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: number; tone?: 'warn' | 'quiet' }) {
  return (
    <div>
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd
        className={cn(
          'figure-md tabular',
          tone === 'warn' ? 'text-hot' : tone === 'quiet' ? 'text-text-muted' : 'text-text',
        )}
      >
        {value.toLocaleString('en-IN')}
      </dd>
    </div>
  );
}
