/**
 * BOP360 bridge configuration. Server-only: these names must never gain a
 * NEXT_PUBLIC_ prefix, and the session ID must never reach the browser. The
 * collector session is scoped to one BOP360 exhibition by the BOP manager who
 * issued it; CardDesk stores it, never mints authority from it.
 *
 * BOP360_EXHIBITION_ID names the BOP360 exhibition this deployment feeds.
 * It is checked against the session's own exhibition server-side, so a wrong
 * value fails closed with a retryable sync error instead of landing in the
 * wrong exhibition.
 */
export interface Bop360BridgeConfig {
  apiBaseUrl: string;
  exhibitionId: string;
  collectorSessionId: string;
  timeoutMs: number;
}

export type Bop360BridgeState =
  | { enabled: true; config: Bop360BridgeConfig }
  | { enabled: false; reason: string };

const DEFAULT_TIMEOUT_MS = 15_000;

export function bop360BridgeConfig(env: Record<string, string | undefined> = process.env): Bop360BridgeState {
  const apiBaseUrl = env.BOP360_API_BASE_URL?.trim().replace(/\/$/, '');
  const exhibitionId = env.BOP360_EXHIBITION_ID?.trim();
  const collectorSessionId = env.BOP360_COLLECTOR_SESSION_ID?.trim();
  if (!apiBaseUrl || !exhibitionId || !collectorSessionId) {
    return { enabled: false, reason: 'BOP360 bridge is not configured.' };
  }
  const timeoutMs = Number(env.BOP360_FORWARD_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return {
    enabled: true,
    config: {
      apiBaseUrl,
      exhibitionId,
      collectorSessionId,
      timeoutMs: Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    },
  };
}
