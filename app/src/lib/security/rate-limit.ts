import { getCloudflareContext } from '@opennextjs/cloudflare';

export type RateLimiterName =
  | 'AUTH_RATE_LIMITER'
  | 'CAPTURE_RATE_LIMITER'
  | 'MEDIA_WRITE_RATE_LIMITER'
  | 'AI_RATE_LIMITER';

type RateLimitBinding = {
  limit(input: { key: string }): Promise<{ success: boolean }>;
};

/**
 * Use Cloudflare's edge counter when deployed, but fail open if the binding is absent
 * or temporarily unavailable. The existing in-process auth lockout remains as a
 * fallback, and an infrastructure control must never take down live exhibition login.
 */
export async function platformRateLimitAllows(name: RateLimiterName, key: string): Promise<boolean> {
  try {
    const env = getCloudflareContext().env as unknown as Partial<Record<RateLimiterName, RateLimitBinding>>;
    const limiter = env[name];
    if (!limiter) return true;
    return (await limiter.limit({ key })).success;
  } catch (error) {
    console.warn(`[rate-limit] ${name} unavailable; using application fallback`,
      error instanceof Error ? error.message : 'unknown error');
    return true;
  }
}

