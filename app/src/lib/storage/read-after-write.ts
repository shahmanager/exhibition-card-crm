const DEFAULT_RETRY_DELAYS_MS = [0, 250, 750, 2_000, 5_000];

const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Bounds the small consistency window of KV without silently finalising an empty lead. */
export async function readAfterWrite<T>(
  read: () => Promise<T | null>,
  retryDelaysMs: readonly number[] = DEFAULT_RETRY_DELAYS_MS,
  sleep: (milliseconds: number) => Promise<void> = wait,
): Promise<T | null> {
  let lastError: unknown;
  for (const [index, delay] of retryDelaysMs.entries()) {
    if (index > 0 && delay > 0) await sleep(delay);
    try {
      const value = await read();
      if (value !== null) return value;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return null;
}
