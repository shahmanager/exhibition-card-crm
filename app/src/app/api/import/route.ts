/**
 * POST /api/import — preview or commit a spreadsheet of customers or orders.
 *
 * Two-phase on purpose. `commit: false` reads the file, resolves it against what the org
 * already has, and returns a plan; `commit: true` writes it. The client sees what will
 * happen before it happens, which for a four-thousand-row book of invoices is the
 * difference between a reviewable operation and an act of faith.
 *
 * A commit writes a BOUNDED SLICE, not the whole file. `from` and `limit` say which. The
 * browser walks the file a chunk at a time and shows progress; the server never holds a
 * request open long enough to hit a runtime limit, on any runtime.
 *
 * Note what is NOT sliced: the plan. Every request re-plans the entire file, because the
 * decisions that make the import correct are file-level — which order the dates are read
 * in, and which rows duplicate each other. Planning chunk three in isolation could read
 * its dates differently from chunk one and silently split one file across two calendars.
 * Planning is pure CPU over already-parsed text and is cheap; applying is what costs.
 *
 * Manager only, org-scoped from the session. There is no import that crosses orgs and no
 * parameter that could make one.
 *
 * Failure modes:
 *   - not a manager                        → 401/403 from the guard
 *   - the file is unreadable as CSV        → 400 with the specific reason (unclosed
 *                                            quote, duplicated column, no data)
 *   - a required column is missing         → 400 naming the header spellings accepted
 *   - dates disagree about their own order → 400, nothing imported (see plan.ts)
 *   - an individual row is unreadable      → NOT an error: the row is reported and the
 *                                            rest of the file imports
 *
 * The row-level behaviour is the important one. A client's real export will contain a
 * handful of bad rows, and failing the whole upload over six of four thousand is how an
 * import feature goes unused.
 */

import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { requireManager } from '@/lib/api/guard';
import { CsvError, parseCsv } from '@/lib/import/csv';
import {
  ImportPlanError,
  planCustomers,
  planOrders,
  type ImportKind,
} from '@/lib/import/plan';
import { applyCustomers, applyOrders, loadExistingBook } from '@/lib/import/apply';

/** Roughly 8 MB of CSV. Beyond this a Worker's memory, not our patience, is the limit. */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Rows written per request.
 *
 * Sized from measurement, not taste: 200 orders took 27 seconds against local miniflare,
 * so 100 is roughly a ten-second request in the worst environment we have measured. It is
 * a ceiling the client cannot raise, because the point of the ceiling is to keep any one
 * request inside the runtime's budget whatever the file looks like.
 */
const MAX_CHUNK = 100;

export const POST = handle(async (request) => {
  const session = await requireManager();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  const kind = body?.kind;
  if (kind !== 'CUSTOMERS' && kind !== 'ORDERS') {
    throw new ApiFailure('INVALID_INPUT', 'Say whether this file is CUSTOMERS or ORDERS.');
  }
  const csv = typeof body?.csv === 'string' ? body.csv : '';
  if (!csv.trim()) throw new ApiFailure('INVALID_INPUT', 'No file contents were received.');
  if (csv.length > MAX_BYTES) {
    throw new ApiFailure('INVALID_INPUT', 'That file is too large. Split it and import in parts.');
  }
  const commit = body?.commit === true;
  const from = Number.isInteger(body?.from) && (body!.from as number) >= 0 ? (body!.from as number) : 0;
  const limit = Number.isInteger(body?.limit) && (body!.limit as number) > 0
    ? Math.min(body!.limit as number, MAX_CHUNK)
    : MAX_CHUNK;

  const table = (() => {
    try {
      return parseCsv(csv);
    } catch (err) {
      // A CsvError is the user's problem and says exactly what is wrong with their file.
      // Anything else is ours and goes through the 500 path with a stack in the log.
      if (err instanceof CsvError) throw new ApiFailure('INVALID_INPUT', err.message);
      throw err;
    }
  })();

  const book = await loadExistingBook(session.orgId);

  try {
    if (kind === 'CUSTOMERS') {
      const plan = planCustomers(table, book);
      if (!commit) return ok(preview(plan, kind));
      const slice = plan.rows.slice(from, from + limit);
      // Existing customers are passed through too: applyCustomers fills their blank
      // fields from the file without overwriting anything a person typed.
      const applied = await applyCustomers(session.orgId, slice);
      console.info('[import] customers', {
        orgId: session.orgId, from, wrote: slice.length, ...applied, failures: applied.failures.length,
      });
      return ok({ ...preview(plan, kind), applied, ...progress(from, slice.length, plan.rows.length) });
    }

    const plan = planOrders(table, book);
    if (!commit) return ok(preview(plan, kind));
    const slice = plan.rows.slice(from, from + limit);
    const applied = await applyOrders(session.orgId, slice);
    console.info('[import] orders', {
      orgId: session.orgId, from, wrote: slice.length, ...applied, failures: applied.failures.length,
    });
    return ok({ ...preview(plan, kind), applied, ...progress(from, slice.length, plan.rows.length) });
  } catch (err) {
    if (err instanceof ImportPlanError) throw new ApiFailure('INVALID_INPUT', err.message);
    throw err;
  }
});

/**
 * The plan, trimmed for the wire.
 *
 * Problems are capped at fifty. A file where four thousand rows are all wrong needs the
 * first few and the count, not four thousand strings — and shipping them all is how a
 * response outgrows a Worker's limit at exactly the moment the client most needs an
 * answer. The cap is stated in the payload rather than applied silently (AGENTS.md: no
 * silent truncation).
 */
/**
 * Where the caller has got to.
 *
 * `nextFrom` is null when the file is finished, which is the only signal the browser
 * needs — it does not have to do the arithmetic, and a client that miscounts would either
 * stop early (a silently partial import) or loop forever.
 */
function progress(from: number, wrote: number, totalRows: number) {
  const done = from + wrote;
  return { from, wrote, totalRows, nextFrom: done < totalRows ? done : null };
}

function preview(
  plan: { counts: unknown; problems: { line: number; reason: string }[]; warnings: string[]; dateOrder: string; dateOrderAssumed: boolean },
  kind: ImportKind,
) {
  const SHOWN = 50;
  return {
    kind,
    counts: plan.counts,
    warnings: plan.warnings.slice(0, SHOWN),
    warningsTotal: plan.warnings.length,
    problems: plan.problems.slice(0, SHOWN),
    problemsTotal: plan.problems.length,
    problemsShown: Math.min(plan.problems.length, SHOWN),
    dateOrder: plan.dateOrder,
    dateOrderAssumed: plan.dateOrderAssumed,
  };
}
