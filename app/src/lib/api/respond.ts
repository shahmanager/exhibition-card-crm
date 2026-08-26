/**
 * The uniform API response envelope.
 *
 * Owns: the mapping from "what went wrong" to an HTTP status and an `ApiError` the UI
 * can switch on. Every route handler returns through here.
 *
 * Why this file exists: the UI must be able to tell apart *unreachable*,
 * *unauthenticated*, *forbidden*, *not found* and *invalid input*, because it shows a
 * different thing for each. A handler that returns a bare 500 with "Something went
 * wrong" forces the UI to guess, and guessing is how a login screen ends up saying
 * "session expired" when the password was simply wrong — the exact bug this project
 * has already paid for (docs/AGENT_RULES.md rule 4).
 *
 * Collect Mode simplifies these messages for the worker. It does that at the point of
 * display, never here, and never in the log.
 */

import { NextResponse } from 'next/server';
import type { ApiError } from '@/types';

const STATUS: Record<ApiError['code'], number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  CONFLICT: 409,
  UPSTREAM_FAILURE: 502,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(code: ApiError['code'], message: string, details?: unknown) {
  const body: ApiError = { code, message, details };
  return NextResponse.json(body, { status: STATUS[code] });
}

/** Thrown by guards and handlers; caught by `handle` below. */
export class ApiFailure extends Error {
  constructor(
    readonly code: ApiError['code'],
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiFailure';
  }
}

/**
 * Wraps a route handler so a thrown `ApiFailure` becomes its intended status, and an
 * unexpected throw becomes a 500 — with the real error logged server-side.
 *
 * The client gets a generic message on a 500 on purpose: an unexpected exception can
 * carry a connection string or a row of someone's data in its text. Everything else
 * returns the actual reason, because the actual reason is what makes the UI correct.
 */
export function handle(fn: (req: Request, ctx: any) => Promise<Response>) {
  return async (req: Request, ctx: any): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof ApiFailure) {
        return fail(err.code, err.message, err.details);
      }
      console.error('[api] unhandled', {
        method: req.method,
        url: req.url,
        error: err instanceof Error ? err.stack : String(err),
      });
      return fail('INTERNAL', 'Something went wrong on our side.');
    }
  };
}
