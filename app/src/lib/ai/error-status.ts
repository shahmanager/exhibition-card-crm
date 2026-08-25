const API_CODE_STATUS: Record<string, number> = {
  INVALID_ARGUMENT: 400,
  NOT_FOUND: 404,
  RESOURCE_EXHAUSTED: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
  DEADLINE_EXCEEDED: 504,
};

function numericStatus(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d{3}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(number) && number >= 100 && number <= 599 ? number : null;
}

/** Google SDK errors expose statusCode; prose is deliberately never parsed. */
export function httpStatusFromError(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as { statusCode?: unknown; status?: unknown; code?: unknown; error?: unknown };
  const direct = numericStatus(candidate.statusCode) ?? numericStatus(candidate.status);
  if (direct !== null) return direct;
  if (typeof candidate.code === 'string' && API_CODE_STATUS[candidate.code]) return API_CODE_STATUS[candidate.code];
  return candidate.error && candidate.error !== error ? httpStatusFromError(candidate.error) : null;
}
