/**
 * A CSV reader, written rather than installed.
 *
 * The dependency list is frozen (AGENTS.md), and this is one of the few problems where
 * that is easy to justify: the whole of RFC 4180 is about eighty lines, and the parts a
 * library adds beyond it — streaming, type inference, header magic — are precisely the
 * parts that would guess at our data.
 *
 * What it handles, because real exports from Tally and Excel contain all of it:
 *   - quoted fields containing commas, newlines and doubled quotes
 *   - a UTF-8 BOM, which Excel writes and which otherwise poisons the first header name
 *   - CRLF, LF and lone CR line endings in the same file
 *   - a trailing newline, which must not produce a phantom empty row
 *   - ragged rows, which are reported rather than padded
 *
 * What it deliberately does NOT do: infer types. Every cell comes back as a string, and
 * the decision to read "1,18,000.00" as money or "03/04/2026" as a date belongs in
 * `parse.ts`, where a wrong guess can be refused with an explanation instead of silently
 * becoming a number.
 */

export interface CsvTable {
  /** Header names, trimmed, in file order. */
  headers: string[];
  /** One entry per data row. Keys are the header names. */
  rows: CsvRow[];
}

export interface CsvRow {
  /** 1-based line number in the original file, for error messages a human can act on. */
  line: number;
  cells: Record<string, string>;
  /** Set when the row has a different number of cells than the header. */
  problem: string | null;
}

export class CsvError extends Error {}

/** Cells split from one line. Exported for tests; `parseCsv` is the real entry point. */
export function splitCsv(text: string): string[][] {
  // Strip the BOM before anything else. Excel writes it, and a header of "﻿Name"
  // matches nothing, which surfaces as "the Name column is missing" from a file that
  // visibly has one.
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < input.length) {
    const ch = input[i];

    if (quoted) {
      if (ch === '"') {
        // A doubled quote inside a quoted field is one literal quote. Anything else
        // after the closing quote ends the field.
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && field === '') {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      endField();
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      endRow();
      // Consume CRLF as one terminator, never as an empty row between them.
      i += ch === '\r' && input[i + 1] === '\n' ? 2 : 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  if (quoted) {
    throw new CsvError('The file ends inside a quoted value. A quote is unclosed.');
  }
  // A file ending in a newline has already closed its last row; only flush if there is
  // something pending, otherwise every well-formed file gains a phantom empty row.
  if (field !== '' || row.length > 0) endRow();

  return rows;
}

/**
 * Read a CSV into headers and keyed rows.
 *
 * Failure modes:
 *   - empty file, or a header line only    → CsvError naming which
 *   - a duplicated header                  → CsvError; silently keeping the last one
 *                                            would drop a column the user can see
 *   - a row with the wrong number of cells → kept, with `problem` set, so the import
 *                                            can report row 47 rather than failing the
 *                                            whole file
 *
 * Fully blank lines are skipped: exports routinely end with several, and they are not
 * an error the user can do anything about.
 */
export function parseCsv(text: string, { maxRows = 20_000 } = {}): CsvTable {
  const raw = splitCsv(text);
  if (raw.length === 0) throw new CsvError('That file is empty.');

  const headers = raw[0].map((h) => h.trim());
  if (headers.length === 0 || headers.every((h) => h === '')) {
    throw new CsvError('The first line must be a header row naming the columns.');
  }

  const seen = new Set<string>();
  for (const header of headers) {
    const key = header.toLowerCase();
    if (header && seen.has(key)) {
      throw new CsvError(`The column "${header}" appears twice. Rename or remove one.`);
    }
    seen.add(key);
  }

  const rows: CsvRow[] = [];
  for (let r = 1; r < raw.length; r += 1) {
    const cells = raw[r];
    if (cells.length === 1 && cells[0].trim() === '') continue;

    if (rows.length >= maxRows) {
      throw new CsvError(
        `That file has more than ${maxRows.toLocaleString('en-IN')} rows. Split it and import in parts.`,
      );
    }

    const record: Record<string, string> = {};
    headers.forEach((header, c) => {
      if (header) record[header] = (cells[c] ?? '').trim();
    });

    rows.push({
      line: r + 1,
      cells: record,
      problem:
        cells.length === headers.length
          ? null
          : `Expected ${headers.length} values, found ${cells.length}.`,
    });
  }

  if (rows.length === 0) throw new CsvError('That file has a header row but no data.');
  return { headers, rows };
}
